// Service worker: signs in to YOUR Supabase project (journal login, never the broker login)
// and pushes captured accounts + trades. Only the access/refresh tokens are stored, never the password.

const REASON = { CLOSE_REASON_TAKE_PROFIT: 'TAKE_PROFIT', CLOSE_REASON_STOP_LOSS: 'STOP_LOSS', CLOSE_REASON_MANUAL: 'MANUAL' };
const num = v => (v === undefined || v === null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);
let timer = null;

async function setStatus(text, ok) {
  await chrome.storage.local.set({ syncStatus: { text, ok: !!ok, t: Date.now() } });
}

async function authRequest(cfg, body, grant) {
  const res = await fetch(`${cfg.url}/auth/v1/token?grant_type=${grant}`, {
    method: 'POST', headers: { apikey: cfg.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error_description || j.msg || j.message || `Sign-in failed (${res.status})`);
  const auth = { access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in || 3600) * 1000, uid: j.user && j.user.id };
  await chrome.storage.local.set({ auth });
  return auth;
}

async function signIn(url, key, email, password) {
  const cfg = { url: url.trim().replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, ''), key: key.trim(), email: email.trim() };
  await chrome.storage.local.set({ cfg });
  return authRequest(cfg, { email: cfg.email, password }, 'password');
}

async function getAuth(cfg) {
  const { auth } = await chrome.storage.local.get('auth');
  if (!auth) throw new Error('Not signed in');
  if (auth.exp > Date.now() + 60000) return auth;
  return authRequest(cfg, { refresh_token: auth.refresh }, 'refresh_token');
}

async function rest(cfg, auth, table, rows, prefer) {
  if (!rows.length) return;
  const conflict = table === 'accounts' || table === 'trades' ? '?on_conflict=user_id,id' : '';
  for (let i = 0; i < rows.length; i += 400) {
    const res = await fetch(`${cfg.url}/rest/v1/${table}${conflict}`, {
      method: 'POST',
      headers: { apikey: cfg.key, Authorization: `Bearer ${auth.access}`, 'Content-Type': 'application/json', Prefer: `${prefer},return=minimal` },
      body: JSON.stringify(rows.slice(i, i + 400))
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      throw new Error(`${table}: ${j.message || res.status}`);
    }
  }
}

// ---- mapping captured data to the journal tables ----
function accountRow(a, uid) {
  const dd = a.drawdownStats || {};
  const init = num(a.initialBalance);
  // the platform reports status=ACTIVE / PASSED (and status_reason, e.g. PROFIT_TARGET_REACHED)
  const raw = String((a.extra && a.extra.status) || '').toUpperCase();
  const reason = a.extra && a.extra.status_reason ? String(a.extra.status_reason).toLowerCase().replace(/_/g, ' ') : null;
  // seen so far: ACTIVE, PASSED, PAYMENT_REQUESTED (target reached, payout asked), FAILED
  const status = a.isLivePhase ? 'funded' : /^(PASSED|PAYMENT|PAID|COMPLETE)/.test(raw) ? 'passed' : /FAIL|BREACH|BLOCK|TERMINAT|CLOSED/.test(raw) ? 'failed' : 'active';
  return {
    user_id: uid, id: String(a.id), login: a.login ? String(a.login) : null, challenge: a.challenge || null,
    phase: num(a.step) || 1, phases: num(a.challengeSteps) || 1,
    status, status_detail: reason,
    balance: num(a.balance), initial_balance: init, currency: a.currency || 'USD',
    profit_target: init !== null && num(a.targetProfit) !== null ? init * (1 + Number(a.targetProfit)) : null,
    daily_drawdown_left: num(dd.daily_drawdown && dd.daily_drawdown.left),
    max_drawdown_left: num(dd.maximum_drawdown && dd.maximum_drawdown.left),
    max_drawdown_buffer: init !== null && num(a.maxDD) !== null ? init * Number(a.maxDD) : null,
    started_at: a.startDate ? String(a.startDate).slice(0, 10) : null,
    group_id: a.group ? String(a.group) : null,
    note: null, last_sync: new Date().toISOString()
  };
}

function tradeRow(t, uid) {
  return {
    user_id: uid, id: String(t.id), account_id: String(t.account), symbol: t.symbol, side: t.side === 'BUY' || t.side === 'SELL' ? t.side : null,
    volume: num(t.volume), open_time: t.openTime || null, close_time: t.closeTime || null,
    open_price: num(t.openPrice), close_price: num(t.closePrice), sl: num(t.sl) || null, tp: num(t.tp) || null,
    commission: num(t.commission) || 0, swap: num(t.swap) || 0, profit: num(t.profit) || 0, net: num(t.net ?? t.profit) || 0,
    reason: REASON[t.reason] || 'OTHER'
  };
}

async function syncNow(forceAll) {
  const { cfg, trades = {}, accounts = {}, synced: syncedStored = {} } = await chrome.storage.local.get(['cfg', 'trades', 'accounts', 'synced']);
  if (!cfg) throw new Error('Connect to Supabase first');
  const auth = await getAuth(cfg);
  const uid = auth.uid;

  // accounts the platform marks as deleted are never sent
  const accRows = Object.values(accounts).filter(a => !a.deleted).map(a => accountRow(a, uid));

  // Everything detected is stored in your database. New accounts arrive as "not added yet" (enabled = false,
  // never overwritten here); Orbit only SHOWS the accounts you added in Settings.
  await rest(cfg, auth, 'accounts', accRows, 'resolution=merge-duplicates');

  // The extension remembers which trades it already sent. If the database has NO trades at all (for example you
  // emptied it), that memory is wrong, so forget it and send everything again.
  let synced = forceAll ? {} : syncedStored;
  let resent = !!forceAll;
  if (!forceAll && Object.keys(syncedStored).length > 0) {
    const chk = await fetch(`${cfg.url}/rest/v1/trades?select=id&limit=1`, { headers: { apikey: cfg.key, Authorization: `Bearer ${auth.access}` } });
    if (chk.ok && (await chk.json()).length === 0) { synced = {}; resent = true; }
  }

  const unsynced = Object.entries(trades).filter(([k]) => !synced[k]).filter(([, t]) => t.account !== undefined && t.account !== null);
  // only trades of accounts we really know are sent. No placeholder accounts are ever invented:
  // a trade whose account has not been seen yet simply waits until "My accounts" has been opened.
  const known = new Set(accRows.map(r => r.id));
  const pending = unsynced.filter(([, t]) => known.has(String(t.account)));
  const waiting = unsynced.length - pending.length;

  await rest(cfg, auth, 'trades', pending.map(([, t]) => tradeRow(t, uid)), 'resolution=ignore-duplicates');

  const nextSynced = { ...synced };
  pending.forEach(([k]) => { nextSynced[k] = 1; });
  await chrome.storage.local.set({ synced: nextSynced });
  const parts = [`${resent ? 'Re-sent' : 'Synced'} ${pending.length} ${resent ? '' : 'new '}trade${pending.length === 1 ? '' : 's'} from ${accRows.length} account${accRows.length === 1 ? '' : 's'}`];
  if (waiting > 0) parts.push(`${waiting} trade${waiting === 1 ? '' : 's'} waiting for their account (open "My accounts" on the platform)`);
  await setStatus(parts.join(', '), true);
  return { trades: pending.length, accounts: accRows.length };
}

async function safeSync(forceAll) {
  try { return await syncNow(forceAll); } catch (e) { await setStatus(String(e.message || e), false); return null; }
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg.type === 'captured') {
    clearTimeout(timer);
    timer = setTimeout(() => { chrome.storage.local.get('cfg').then(r => { if (r.cfg) void safeSync(); }); }, 4000);
    reply({ ok: true });
  } else if (msg.type === 'signin') {
    signIn(msg.url, msg.key, msg.email, msg.password)
      .then(() => safeSync()).then(() => reply({ ok: true })).catch(async e => { await setStatus(String(e.message || e), false); reply({ ok: false, error: String(e.message || e) }); });
    return true;
  } else if (msg.type === 'sync') {
    safeSync().then(r => reply({ ok: !!r }));
    return true;
  } else if (msg.type === 'resend') {
    safeSync(true).then(r => reply({ ok: !!r }));
    return true;
  } else if (msg.type === 'signout') {
    chrome.storage.local.remove(['auth', 'cfg', 'synced']).then(() => setStatus('Disconnected', false)).then(() => reply({ ok: true }));
    return true;
  }
  return false;
});
