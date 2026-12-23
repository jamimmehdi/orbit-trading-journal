// Supabase Edge Function: mt-sync
// Pulls trade history from the Match-Trader Trader API and stores it in your tables.
// Why a function: the Trader API sends no CORS headers, so a web page cannot call it directly,
// and the API token must never sit in the browser. The token lives in public.account_tokens
// (RLS on, no policies), readable only by this function.
//
// Deploy: Supabase dashboard -> Edge Functions -> Deploy a new function -> "Via Editor",
// name it exactly `mt-sync`, paste this file, turn "Verify JWT" OFF (the code verifies the user itself), Deploy.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const API = 'https://trader-api.match-trader.com';
const PAGE = 500;
const BUDGET_MS = 110_000; // stay under the function wall-clock limit

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

// ---- token encryption (AES-256-GCM). The key comes from the TOKEN_ENCRYPTION_KEY secret, which only this function can read,
// so a copy of the database alone is not enough to use a stored token.
const te = new TextEncoder();
let aesKey: Promise<CryptoKey> | null = null;
function key(): Promise<CryptoKey> {
  if (!aesKey) {
    const secret = Deno.env.get('TOKEN_ENCRYPTION_KEY');
    if (!secret || secret.length < 16) throw new Error('Server setup incomplete: add the TOKEN_ENCRYPTION_KEY secret to this function (see the README)');
    aesKey = crypto.subtle.digest('SHA-256', te.encode(secret)).then(h => crypto.subtle.importKey('raw', h, 'AES-GCM', false, ['encrypt', 'decrypt']));
  }
  return aesKey;
}
const toB64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const fromB64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function seal(plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), te.encode(plain)));
  const all = new Uint8Array(12 + ct.length);
  all.set(iv); all.set(ct, 12);
  return 'v1:' + toB64(all);
}
async function unseal(stored: string): Promise<string> {
  if (!stored.startsWith('v1:')) return stored; // a token saved before encryption existed
  const all = fromB64(stored.slice(3));
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, await key(), all.slice(12)));
}

// the token is a JWT; its `exp` claim says when it stops working
function tokenExpiry(token: string): string | null {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload.exp ? new Date(Number(payload.exp) * 1000).toISOString() : null;
  } catch { return null; }
}

class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

// deno-lint-ignore no-explicit-any
type Json = any;

async function call(token: string, path: string, params: Record<string, string | number | string[]>, deadline: number): Promise<Json> {
  const url = new URL(API + path);
  for (const [k, v] of Object.entries(params)) for (const one of [v].flat()) url.searchParams.append(k, String(one));
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
    if (res.status === 429) {
      const wait = Math.min(Number(res.headers.get('Retry-After') ?? 10), 30) * 1000;
      if (Date.now() + wait > deadline) throw new ApiError(429, 'Rate limited, try again in a minute');
      await sleep(wait);
      continue;
    }
    if (!res.ok) {
      let detail = '';
      try { const j = await res.json(); detail = j.detail || j.title || ''; } catch { /* not json */ }
      if (res.status === 401) throw new ApiError(401, 'Token is invalid, expired or revoked');
      if (res.status === 403) throw new ApiError(403, 'Token has no permission for this data (enable account and history rights)');
      throw new ApiError(res.status, detail || `Match-Trader answered HTTP ${res.status}`);
    }
    return await res.json();
  }
  throw new ApiError(429, 'Rate limited, try again in a minute');
}

// closed positions: 500 newest per call and no paging, so split any window that comes back full
async function fetchRange(token: string, from: number, to: number, deadline: number, out: Json[]): Promise<void> {
  const r = await call(token, '/v1/closed-positions', { from, to, limit: PAGE }, deadline);
  const list: Json[] = r.closedPositions ?? [];
  if (list.length >= PAGE && to - from > 60_000) {
    const mid = Math.floor((from + to) / 2);
    await fetchRange(token, from, mid, deadline, out);
    await fetchRange(token, mid + 1, to, deadline, out);
    return;
  }
  out.push(...list);
}

function reason(r: unknown): string {
  const s = String(r ?? '').toUpperCase();
  if (s.includes('TAKE_PROFIT') || s.endsWith('_TP')) return 'TAKE_PROFIT';
  if (s.includes('STOP_LOSS') || s.includes('STOP_OUT') || s.endsWith('_SL')) return 'STOP_LOSS';
  if (s.includes('USER') || s.includes('MANUAL')) return 'MANUAL';
  return 'OTHER';
}

const iso = (ms: unknown) => (ms ? new Date(Number(ms)).toISOString() : null);
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

interface SyncOut { accountId: string; trades: number; error?: string }

// quick = the live check the open app runs every few seconds: only look back 6 hours past the last sync, not 2 days
async function syncOne(admin: Json, userId: string, accountId: string, stored: string, deadline: number, quick = false): Promise<SyncOut> {
  try {
    const token = await unseal(stored);
    const { data: acc } = await admin.from('accounts').select('last_sync').eq('user_id', userId).eq('id', accountId).maybeSingle();
    const DAY = 86_400_000;
    const now = Date.now();
    let start: number;
    if (acc?.last_sync) {
      start = new Date(acc.last_sync).getTime() - (quick ? DAY / 4 : 2 * DAY); // overlap so late-closing parts are never missed
    } else {
      const prof = await call(token, '/v1/account', {}, deadline);
      start = Number(prof.createTime) || now - 365 * DAY;
    }

    const summary = await call(token, '/v1/account-summary', {}, deadline);

    const raw: Json[] = [];
    for (let a = start; a < now; a += 90 * DAY) {
      await fetchRange(token, a, Math.min(a + 90 * DAY - 1, now), deadline, raw);
    }

    const rows = raw.map(p => ({
      user_id: userId,
      id: `${accountId}-${p.uid ?? p.id}`,
      account_id: accountId,
      symbol: String(p.symbol ?? ''),
      side: p.side === 'SELL' ? 'SELL' : 'BUY',
      volume: num(p.volume),
      open_time: iso(p.openTime),
      close_time: iso(p.closeTime),
      open_price: num(p.openPrice),
      close_price: num(p.closePrice),
      sl: num(p.slPrice),
      tp: num(p.tpPrice),
      commission: num(p.commission) ?? 0,
      swap: num(p.swap) ?? 0,
      profit: num(p.profit) ?? 0,
      net: num(p.netProfit) ?? ((num(p.profit) ?? 0) + (num(p.commission) ?? 0) + (num(p.swap) ?? 0)),
      reason: reason(p.closeReason)
    }));

    // journal fields (notes, tags, ...) are not in these rows, so an upsert never overwrites them
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await admin.from('trades').upsert(rows.slice(i, i + 500), { onConflict: 'user_id,id' });
      if (error) throw new Error(error.message);
    }

    await admin.from('accounts').update({ balance: num(summary.balance) ?? 0, last_sync: new Date(now).toISOString(), token_status: 'ok' })
      .eq('user_id', userId).eq('id', accountId);

    // equity includes open trades; the drawdown guard uses it. Saved separately so that a database without the new
    // columns (setup.sql not re-run yet) still syncs.
    const equity = num(summary.equity);
    if (equity !== null && Number.isFinite(equity)) {
      const { data: p } = await admin.from('accounts').select('peak_equity').eq('user_id', userId).eq('id', accountId).maybeSingle();
      await admin.from('accounts').update({ equity, peak_equity: Math.max(equity, Number(p?.peak_equity) || 0) })
        .eq('user_id', userId).eq('id', accountId);
    }
    return { accountId, trades: rows.length };
  } catch (e) {
    // an expired or revoked token: flag the account so the app can ask for a new one
    if (e instanceof ApiError && e.status === 401) {
      await admin.from('accounts').update({ token_status: 'invalid' }).eq('user_id', userId).eq('id', accountId);
    }
    return { accountId, trades: 0, error: e instanceof Error ? e.message : 'Sync failed' };
  }
}

// read-only market data for the in-app terminal. Only these three GET paths can be reached from the browser.
async function market(token: string, body: Json): Promise<Json> {
  const soon = Date.now() + 5_000;   // don't sit on a rate limit; the terminal asks again shortly
  const list = (v: unknown) => (Array.isArray(v) ? v.map(String).slice(0, 150) : []);
  if (body.op === 'symbols') return await call(token, '/v1/symbols', {}, soon);
  if (body.op === 'quotes') {
    const symbols = list(body.symbols);
    return symbols.length ? await call(token, '/v1/quotes', { symbol: symbols }, soon) : { quotes: [] };
  }
  if (body.op === 'candles') {
    const p: Record<string, string | number> = { symbol: String(body.symbol ?? ''), interval: String(body.interval ?? ''), limit: Math.min(750, Math.max(1, Number(body.limit) || 500)) };
    if (Number(body.from) > 0) p.from = Math.floor(Number(body.from));
    if (Number(body.to) > 0) p.to = Math.floor(Number(body.to));
    return await call(token, '/v1/candles', p, soon);
  }
  throw new ApiError(400, 'Unknown market request');
}

// ---- orders. Each one is a single request with no automatic retry: a repeated order costs real money.
const REFUSALS: Record<string, string> = {
  'trading/not-enough-margin': 'Not enough margin for this order',
  'trading/session-closed': 'The market for this symbol is closed',
  'trading/not-allowed-to-trade': 'This account is not allowed to trade right now',
  'trading-validation-failed': 'The platform rejected the volume or price',
  'trading-operation-failed': 'The platform could not carry out the order',
  'position-not-found': 'That position is already closed',
  'pending-order-not-found': 'That order is no longer pending (cancelled or already filled)',
  'symbol-not-found': 'The platform does not know this symbol'
};
const must = (ok: boolean, text: string) => { if (!ok) throw new ApiError(400, text); };
const positive = (v: unknown, name: string) => { const n = Number(v); must(Number.isFinite(n) && n > 0, `${name} is missing or invalid`); return n; };
const level = (v: unknown, name: string) => (v === null ? null : positive(v, name));

async function trade(token: string, body: Json): Promise<Json> {
  const id = () => { const s = String(body.id ?? ''); must(/^[\w-]{1,80}$/.test(s), 'Missing order id'); return encodeURIComponent(s); };
  const side = () => { must(body.side === 'BUY' || body.side === 'SELL', 'Side must be BUY or SELL'); return body.side as string; };
  const stops = () => ({ ...(body.sl !== undefined ? { slPrice: level(body.sl, 'Stop loss') } : {}), ...(body.tp !== undefined ? { tpPrice: level(body.tp, 'Take profit') } : {}) });
  const order = () => ({ symbol: String(body.symbol ?? ''), side: side(), volume: positive(body.volume, 'Volume'), ...stops() });
  let method = 'POST', path = '', payload: Json, once = false;   // once: the platform de-duplicates by key
  if (body.op === 'open') { path = '/v1/positions'; payload = order(); once = true; }
  else if (body.op === 'close') { path = `/v1/positions/${id()}/close`; once = true; }
  else if (body.op === 'modify') { method = 'PATCH'; path = `/v1/positions/${id()}`; payload = stops(); }
  else if (body.op === 'pending') { must(body.type === 'LIMIT' || body.type === 'STOP', 'Type must be LIMIT or STOP'); path = '/v1/pending-orders'; payload = { ...order(), type: body.type, activationPrice: positive(body.price, 'Price') }; once = true; }
  else if (body.op === 'modifyPending') { method = 'PATCH'; path = `/v1/pending-orders/${id()}`; payload = { ...stops(), ...(body.price !== undefined ? { activationPrice: positive(body.price, 'Price') } : {}) }; }
  else if (body.op === 'cancel') { method = 'DELETE'; path = `/v1/pending-orders/${id()}`; }
  else throw new ApiError(400, 'Unknown order request');

  const headers: Record<string, string> = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
  if (payload) headers['Content-Type'] = 'application/json';
  if (once) { must(/^[0-9a-f-]{36}$/i.test(String(body.key ?? '')), 'Missing order key'); headers['Idempotency-Key'] = body.key; }

  let res: Response;
  try {
    res = await fetch(API + path, { method, headers, body: payload ? JSON.stringify(payload) : undefined, signal: AbortSignal.timeout(20_000) });
  } catch {
    return { ok: false, unknown: true, error: 'No answer from the platform' };
  }
  if (res.ok) return { ok: true };
  let kind = '', title = '';
  try { const j = await res.json(); kind = String(j.type ?? '').replace('error://trader-api/', ''); title = j.title ?? ''; } catch { /* not json */ }
  if (res.status === 401) return { ok: false, error: 'Token is invalid, expired or revoked' };
  if (res.status === 403) return { ok: false, error: 'This token cannot trade. Create one with trading rights and connect it again' };
  if (res.status === 429) return { ok: false, error: 'Too many requests, wait a minute' };
  const unknown = res.status >= 500 || kind === 'idempotency-request-in-progress';
  return { ok: false, unknown, error: REFUSALS[kind] ?? (title || `Match-Trader answered HTTP ${res.status}`) };
}

// what is open on the real account right now
async function state(token: string): Promise<Json> {
  const soon = Date.now() + 5_000;
  const [p, o, s] = await Promise.all(['/v1/positions', '/v1/pending-orders', '/v1/account-summary'].map(path => call(token, path, {}, soon)));
  return { positions: p.positions ?? [], pending: o.pendingOrders ?? [], summary: s };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
    const { data: { user } } = await asUser.auth.getUser();
    if (!user) return json({ error: 'Not signed in' }, 401);
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const deadline = Date.now() + BUDGET_MS;
    const body = await req.json().catch(() => ({}));

    if (body.action === 'connect') {
      const token = String(body.token ?? '').trim();
      if (!token) return json({ error: 'Paste an API token first' }, 400);
      const sealed = await seal(token); // fails early, before anything is saved, if the encryption secret is missing
      const prof = await call(token, '/v1/account', {}, deadline);
      const summary = await call(token, '/v1/account-summary', {}, deadline);
      const id = String(prof.login);

      const { data: existing } = await admin.from('accounts').select('id').eq('user_id', user.id).eq('id', id).maybeSingle();
      const base = { balance: num(summary.balance) ?? 0, currency: prof.currency ?? 'USD', enabled: true, archived: false, token_expires_at: tokenExpiry(token), token_status: 'ok' };
      if (existing) {
        const { error } = await admin.from('accounts').update(base).eq('user_id', user.id).eq('id', id);
        if (error) return json({ error: error.message }, 500);
      } else {
        const { error } = await admin.from('accounts').insert({
          user_id: user.id, id, login: id,
          nickname: String(body.nickname || '').trim() || `Account ${id}`,
          challenge: String(body.challenge || '').trim() || (prof.accountType === 'DEMO' ? 'Demo account' : 'Trading account'),
          phase: Number(body.phase) || 1, phases: Number(body.phases) || 1,
          initial_balance: num(body.initialBalance) ?? num(summary.balance) ?? 0,
          group_id: body.groupId || null,
          started_at: iso(prof.createTime)?.slice(0, 10) ?? null,
          ...base
        });
        if (error) return json({ error: error.message }, 500);
      }
      const { error: tokErr } = await admin.from('account_tokens').upsert({ user_id: user.id, account_id: id, token: sealed }, { onConflict: 'user_id,account_id' });
      if (tokErr) return json({ error: tokErr.message }, 500);
      const r = await syncOne(admin, user.id, id, sealed, deadline);
      return json({ accountId: id, results: [r] });
    }

    if (body.action === 'sync') {
      let q = admin.from('account_tokens').select('account_id, token').eq('user_id', user.id);
      if (Array.isArray(body.accountIds) && body.accountIds.length) q = q.in('account_id', body.accountIds.map(String));
      const { data: toks, error } = await q;
      if (error) return json({ error: error.message }, 500);
      const results: SyncOut[] = [];
      for (const t of toks ?? []) {
        if (Date.now() > deadline) { results.push({ accountId: t.account_id, trades: 0, error: 'Out of time, press Sync again' }); continue; }
        results.push(await syncOne(admin, user.id, t.account_id, t.token, deadline, body.quick === true));
      }
      return json({ results });
    }

    if (body.action === 'market' || body.action === 'state' || body.action === 'trade') {
      const { data: t } = await admin.from('account_tokens').select('token').eq('user_id', user.id).eq('account_id', String(body.accountId ?? '')).maybeSingle();
      if (!t) return json({ error: 'This account has no API token connected' }, 400);
      const token = await unseal(t.token);
      return json(body.action === 'trade' ? await trade(token, body) : body.action === 'state' ? await state(token) : await market(token, body));
    }

    return json({ error: 'Unknown action' }, 400);
  } catch (e) {
    if (e instanceof ApiError) return json({ error: e.message }, e.status === 429 ? 429 : 400);
    return json({ error: e instanceof Error ? e.message : 'Unexpected error' }, 500);
  }
});
