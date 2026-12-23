import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Account, JournalDay, RuleSet, Trade, TradePatch } from '../types';
import { sampleAccounts, sampleTrades } from './sample';
import { supabase, isCloud } from '../lib/supabase';
import { dayToRow, patchToRow, rowToAccount, rowToDay, rowToTrade } from './mapping';
import { applyRules } from '../lib/rules';

interface Store {
  mode: 'demo' | 'cloud';
  loading: boolean;
  error: string | null;
  accounts: Account[];            // added to Orbit and not archived: the only ones shown in the app
  archivedAccounts: Account[];    // added but archived
  allAccounts: Account[];         // everything the database knows, added or not (Settings picker)
  activeAccount: Account | null;  // the account every view is locked to (remembered on this device)
  setActiveAccountId: (id: string | null) => void;
  trades: Trade[];                // trades of the active account
  allTrades: Trade[];             // trades of all added accounts (Accounts page counts)
  days: JournalDay[];             // journal entries of the active account
  allDays: JournalDay[];          // journal entries of every account (backup)
  nextSyncAt: number | null;      // when the next auto-sync runs (ms), null when auto-sync is off or paused
  autoSync: boolean;           // re-check the viewed account every few minutes while Orbit is open
  setAutoSync: (on: boolean) => void;
  syncing: boolean;
  syncNote: string | null;       // result of the last connect / sync, shown in Settings
  connectAccount: (input: ConnectInput) => Promise<string | null>;  // returns an error message, or null on success
  syncAccounts: (ids?: string[]) => Promise<void>;
  updateAccount: (id: string, patch: AccountPatch) => Promise<void>;
  updateTrade: (id: string, accountId: string, patch: TradePatch) => Promise<void>;
  setArchived: (id: string, archived: boolean) => Promise<void>;
  setEnabled: (ids: string[], enabled: boolean) => Promise<void>;
  removeAccount: (id: string) => Promise<void>;
  saveDay: (day: JournalDay) => Promise<void>;
  signOut: () => Promise<void>;
}

export interface ConnectInput {
  token: string;
  nickname: string;
  challenge: string;
  phase: number;
  phases: number;
  initialBalance: number | null;
  linkTo: string | null;          // id of an account whose challenge journey this one continues
  rules?: RuleSet | null;         // drawdown rules to save on the new account
}
export type AccountPatch = Partial<Pick<Account, 'status' | 'phase' | 'phases' | 'initialBalance' | 'groupId'>> & RuleSet;

const COLUMNS: Record<string, string> = {
  initialBalance: 'initial_balance', groupId: 'group_id', ruleTargetPct: 'rule_target_pct', ruleDailyPct: 'rule_daily_pct', ruleMaxPct: 'rule_max_pct',
  ruleMaxType: 'rule_max_type', ruleDailyBasis: 'rule_daily_basis', ruleResetTime: 'rule_reset_time', ruleResetTz: 'rule_reset_tz',
  ruleCautionPct: 'rule_caution_pct', ruleDangerPct: 'rule_danger_pct', ruleFloatPct: 'rule_float_pct', dayStartValue: 'day_start_value', dayStartAt: 'day_start_at'
};
const toRow = (patch: AccountPatch) => Object.fromEntries(Object.entries(patch).map(([k, v]) => [COLUMNS[k] ?? k, v]));
// in the app a cleared rule is "undefined"; in the database it is null
const local = (patch: AccountPatch) => Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v ?? undefined])) as Partial<Account>;
const SQL_HINT = 'Could not save the drawdown rules. Run the latest supabase/setup.sql in the Supabase SQL Editor, then try again.';

interface SyncResult { accountId: string; trades: number; error?: string }

// the edge function answers errors as JSON; supabase-js hides that behind a generic message
async function callSync(body: Record<string, unknown>): Promise<{ results: SyncResult[]; error?: string }> {
  const { data, error: e } = await supabase!.functions.invoke('mt-sync', { body });
  if (e) {
    let msg = e.message;
    const ctx = (e as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') { try { const j = await ctx.json(); if (j?.error) msg = j.error; } catch { /* keep generic */ } }
    if (/not found|404/i.test(msg)) msg = 'The mt-sync function is not deployed yet. See the README, step "Deploy the sync function".';
    return { results: [], error: msg };
  }
  return { results: (data?.results ?? []) as SyncResult[] };
}

const Ctx = createContext<Store | null>(null);
export const useStore = (): Store => {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside StoreProvider');
  return s;
};

const DEMO_KEY = 'orbit_demo_v1';
const ACTIVE_KEY = 'orbit_active_account';
const AUTO_KEY = 'orbit_auto_sync';
// Match-Trader allows 20 requests per minute per endpoint. A live check makes one call to each of the two endpoints it uses,
// and the next countdown only starts after the previous check finished, so every 10 seconds is about 5 checks a minute.
const AUTO_EVERY_MS = 10_000;
interface DemoState {
  patches: Record<string, TradePatch>;
  archived: string[];
  removed: string[];
  disabled: string[];                 // accounts not added to Orbit
  days: JournalDay[];
  rules?: Record<string, AccountPatch>;
}
const demoDefaults = (): DemoState => ({ patches: {}, archived: [], removed: [], disabled: ['900005'], days: [] });

function loadDemo(): DemoState {
  try {
    const raw = localStorage.getItem(DEMO_KEY);
    if (raw) return { ...demoDefaults(), ...(JSON.parse(raw) as Partial<DemoState>) };
  } catch { /* storage can be blocked */ }
  return demoDefaults();
}
function saveDemo(s: DemoState) {
  try { localStorage.setItem(DEMO_KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

const tradeKey = (accountId: string, id: string) => `${accountId}:${id}`;

export function StoreProvider({ children }: { children: ReactNode }) {
  const mode: 'demo' | 'cloud' = isCloud ? 'cloud' : 'demo';
  const [demo, setDemo] = useState<DemoState>(loadDemo);
  const [cloudAccounts, setCloudAccounts] = useState<Account[]>([]);
  const [cloudTrades, setCloudTrades] = useState<Trade[]>([]);
  const [cloudDays, setCloudDays] = useState<JournalDay[]>([]);
  const tradesRef = useRef<Trade[]>([]);
  tradesRef.current = cloudTrades;
  const [loading, setLoading] = useState(isCloud);
  const [error, setError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(() => { try { return localStorage.getItem(ACTIVE_KEY); } catch { return null; } });
  const [autoSync, setAutoSyncState] = useState(() => { try { return localStorage.getItem(AUTO_KEY) !== '0'; } catch { return true; } });
  const setAutoSync = useCallback((on: boolean) => { setAutoSyncState(on); try { localStorage.setItem(AUTO_KEY, on ? '1' : '0'); } catch { /* ignore */ } }, []);
  const autoBusy = useRef(false);
  const nextRef = useRef(0);
  const [nextSyncAt, setNextSyncAt] = useState<number | null>(null);
  const arm = useCallback(() => { nextRef.current = Date.now() + AUTO_EVERY_MS; setNextSyncAt(nextRef.current); }, []);
  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState<string | null>(null);

  // ---- cloud loading ----
  const loadCloud = useCallback(async (silent = false) => {
    if (!supabase) return;
    if (!silent) setLoading(true);   // silent reloads (auto-sync) must not flash the loading screen
    setError(null);
    try {
      const [a, d] = await Promise.all([
        supabase.from('accounts').select('*'),
        supabase.from('journal_days').select('*')
      ]);
      if (a.error) throw a.error;
      if (d.error) throw d.error;
      // page through trades (Supabase returns at most 1000 rows per request)
      const rows: unknown[] = [];
      for (let from = 0; ; from += 1000) {
        const t = await supabase.from('trades').select('*').order('close_time', { ascending: false }).range(from, from + 999);
        if (t.error) throw t.error;
        rows.push(...(t.data ?? []));
        if ((t.data?.length ?? 0) < 1000) break;
      }
      setCloudAccounts((a.data ?? []).map(rowToAccount));
      setCloudTrades(rows.map(rowToTrade));
      setCloudDays((d.data ?? []).map(rowToDay));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your data');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => { if (isCloud) void loadCloud(); }, [loadCloud]);

  // ---- derived data ----
  // the daily limit rolls over at the firm's reset time, so recompute once a minute even when nothing else changes
  const [minute, setMinute] = useState(0);
  useEffect(() => { const id = setInterval(() => setMinute(m => m + 1), 60_000); return () => clearInterval(id); }, []);

  const allAccounts = useMemo(() => {
    if (mode === 'cloud') return cloudAccounts.map(a => applyRules(a, cloudTrades));
    return sampleAccounts.filter(a => !demo.removed.includes(a.id)).map(a => {
      const merged: Account = { ...a, ...local(demo.rules?.[a.id] ?? {}), archived: demo.archived.includes(a.id), enabled: !demo.disabled.includes(a.id) };
      return applyRules(merged, sampleTrades);
    });
  }, [mode, cloudAccounts, cloudTrades, demo, minute]);

  const added = useMemo(() => allAccounts.filter(a => a.enabled), [allAccounts]);
  const accounts = useMemo(() => added.filter(a => !a.archived), [added]);
  const archivedAccounts = useMemo(() => added.filter(a => a.archived), [added]);

  const addedIds = useMemo(() => new Set(added.map(a => a.id)), [added]);
  const allTrades = useMemo(() => {
    const base = mode === 'cloud' ? cloudTrades : sampleTrades.map(t => ({ ...t, ...(demo.patches[tradeKey(t.accountId, t.id)] ?? {}) }));
    return base.filter(t => addedIds.has(t.accountId)).sort((a, b) => new Date(b.closeTime).getTime() - new Date(a.closeTime).getTime());
  }, [mode, cloudTrades, demo, addedIds]);

  // every view (Overview, Trade log, Analytics, Journal) is locked to the active account
  const activeAccount = useMemo(() => accounts.find(a => a.id === activeId) ?? null, [accounts, activeId]);
  const setActiveAccountId = useCallback((id: string | null) => {
    setActiveId(id);
    try { if (id) localStorage.setItem(ACTIVE_KEY, id); else localStorage.removeItem(ACTIVE_KEY); } catch { /* ignore */ }
  }, []);
  const trades = useMemo(() => (activeAccount ? allTrades.filter(t => t.accountId === activeAccount.id) : []), [allTrades, activeAccount]);
  const allDays = mode === 'cloud' ? cloudDays : demo.days;
  const days = useMemo(() => (activeAccount ? allDays.filter(d => d.accountId === activeAccount.id) : []), [allDays, activeAccount]);


  // ---- actions ----
  const updateTrade = useCallback(async (id: string, accountId: string, patch: TradePatch) => {
    if (mode === 'demo') {
      setDemo(prev => {
        const k = tradeKey(accountId, id);
        const next = { ...prev, patches: { ...prev.patches, [k]: { ...(prev.patches[k] ?? {}), ...patch } } };
        saveDemo(next);
        return next;
      });
      return;
    }
    setCloudTrades(prev => prev.map(t => (t.id === id && t.accountId === accountId ? { ...t, ...patch } : t)));
    const { error: e } = await supabase!.from('trades').update(patchToRow(patch)).eq('id', id).eq('account_id', accountId);
    if (e) setError(e.message);
  }, [mode]);

  const setArchived = useCallback(async (id: string, archived: boolean) => {
    if (mode === 'demo') {
      setDemo(prev => {
        const set = new Set(prev.archived);
        if (archived) set.add(id); else set.delete(id);
        const next = { ...prev, archived: [...set] };
        saveDemo(next);
        return next;
      });
      return;
    }
    setCloudAccounts(prev => prev.map(a => (a.id === id ? { ...a, archived } : a)));
    const { error: e } = await supabase!.from('accounts').update({ archived }).eq('id', id);
    if (e) setError(e.message);
  }, [mode]);

  const setEnabled = useCallback(async (ids: string[], enabled: boolean) => {
    if (ids.length === 0) return;
    if (mode === 'demo') {
      setDemo(prev => {
        const set = new Set(prev.disabled);
        ids.forEach(i => (enabled ? set.delete(i) : set.add(i)));
        const next = { ...prev, disabled: [...set] };
        saveDemo(next);
        return next;
      });
      return;
    }
    setCloudAccounts(prev => prev.map(a => (ids.includes(a.id) ? { ...a, enabled } : a)));
    const { error: e } = await supabase!.from('accounts').update({ enabled }).in('id', ids);
    if (e) setError(e.message);
  }, [mode]);

  const removeAccount = useCallback(async (id: string) => {
    if (mode === 'demo') {
      setDemo(prev => { const next = { ...prev, removed: [...prev.removed, id] }; saveDemo(next); return next; });
      return;
    }
    setCloudAccounts(prev => prev.filter(a => a.id !== id));
    setCloudTrades(prev => prev.filter(t => t.accountId !== id));
    const { error: e } = await supabase!.from('accounts').delete().eq('id', id); // trades go with it (cascade)
    if (e) setError(e.message);
  }, [mode]);

  const saveDay = useCallback(async (input: JournalDay) => {
    if (!activeAccount) return;
    const day: JournalDay = { ...input, accountId: activeAccount.id };
    const same = (d: JournalDay) => d.date === day.date && d.accountId === day.accountId;
    if (mode === 'demo') {
      setDemo(prev => {
        const next = { ...prev, days: [...prev.days.filter(d => !same(d)), day] };
        saveDemo(next);
        return next;
      });
      return;
    }
    setCloudDays(prev => [...prev.filter(d => !same(d)), day]);
    const { data } = await supabase!.auth.getUser();
    const { error: e } = await supabase!.from('journal_days').upsert({ ...dayToRow(day), user_id: data.user?.id }, { onConflict: 'user_id,account_id,date' });
    if (e) setError(e.message);
  }, [mode, activeAccount]);

  const summarize = (results: SyncResult[]) => {
    const bad = results.filter(r => r.error);
    const total = results.reduce((n, r) => n + r.trades, 0);
    const ok = results.length - bad.length;
    return `${ok} account${ok === 1 ? '' : 's'} synced, ${total} trades read${bad.length ? `. ${bad.map(b => `${b.accountId}: ${b.error}`).join('; ')}` : ''}`;
  };

  const connectAccount = useCallback(async (input: ConnectInput): Promise<string | null> => {
    if (mode === 'demo') return 'Demo mode cannot connect real accounts. Add your Supabase keys first.';
    setSyncing(true);
    setSyncNote(null);
    try {
      const link = input.linkTo ? allAccounts.find(a => a.id === input.linkTo) : undefined;
      const groupId = link ? (link.groupId ?? link.id) : null;
      const r = await callSync({ action: 'connect', token: input.token, nickname: input.nickname, challenge: input.challenge, phase: input.phase, phases: input.phases, initialBalance: input.initialBalance, groupId });
      if (r.error) return r.error;
      if (link && !link.groupId) await supabase!.from('accounts').update({ group_id: link.id }).eq('id', link.id); // start the journey on the older account too
      await loadCloud();
      setSyncNote(summarize(r.results));
      const id = r.results[0]?.accountId;
      if (input.rules && id) {
        const { error: e } = await supabase!.from('accounts').update(toRow(input.rules)).eq('id', id);
        if (e) return `The account is connected. ${SQL_HINT}`;
        await loadCloud(true);
      }
      return r.results[0]?.error ?? null;
    } finally {
      setSyncing(false);
    }
  }, [mode, allAccounts, loadCloud]);

  const syncAccounts = useCallback(async (ids?: string[]) => {
    if (mode === 'demo') { setSyncNote('Demo mode has nothing to sync.'); return; }
    setSyncing(true);
    autoBusy.current = true;   // keep the live check out of the way while a full sync runs
    setSyncNote(null);
    try {
      const r = await callSync({ action: 'sync', accountIds: ids });
      if (r.error) { setError(r.error); return; }
      await loadCloud(true);
      setSyncNote(summarize(r.results));
    } finally {
      autoBusy.current = false;
      setSyncing(false);
      if (autoSync) arm();   // a manual sync restarts the countdown
    }
  }, [mode, loadCloud, autoSync, arm]);

  const updateAccount = useCallback(async (id: string, patch: AccountPatch) => {
    if (mode === 'demo') {
      setDemo(prev => { const next = { ...prev, rules: { ...prev.rules, [id]: { ...prev.rules?.[id], ...patch } } }; saveDemo(next); return next; });
      return;
    }
    setCloudAccounts(prev => prev.map(a => (a.id === id ? { ...a, ...local(patch) } : a)));
    const { error: e } = await supabase!.from('accounts').update(toRow(patch)).eq('id', id);
    if (e) { setError(/column/i.test(e.message) ? SQL_HINT : e.message); await loadCloud(true); }
  }, [mode, loadCloud]);

  // auto-sync: while Orbit is open, re-check the viewed account every 5 minutes and when the tab comes back into view.
  // One account at a time keeps well inside Match-Trader's 20 requests per minute.
  // Light refresh after a live check: fetch only trades at or after the newest one we already have, add the ones we
  // don't know yet (never overwrite a trade already on screen, so edits in progress are safe), and refresh the account row.
  const refreshAccount = useCallback(async (id: string) => {
    if (!supabase) return;
    const known = tradesRef.current.filter(t => t.accountId === id).reduce((m, t) => (t.closeTime > m ? t.closeTime : m), '');
    let q = supabase.from('trades').select('*').eq('account_id', id).order('close_time', { ascending: false }).limit(200);
    if (known) q = q.gte('close_time', known);
    const [t, a] = await Promise.all([q, supabase.from('accounts').select('*').eq('id', id).maybeSingle()]);
    if (!t.error && t.data?.length) {
      const fresh = t.data.map(rowToTrade);
      setCloudTrades(prev => { const have = new Set(prev.filter(x => x.accountId === id).map(x => x.id)); const add = fresh.filter(x => !have.has(x.id)); return add.length ? [...prev, ...add] : prev; });
    }
    if (!a.error && a.data) { const acc = rowToAccount(a.data); setCloudAccounts(prev => prev.map(x => (x.id === id ? { ...x, balance: acc.balance, equity: acc.equity, peakEquity: acc.peakEquity, lastSync: acc.lastSync, lastSyncAt: acc.lastSyncAt } : x))); }
  }, []);

  // A 1-second clock checks whether the next sync is due, so the countdown shown in the UI and the real sync share one source.
  // A hidden tab waits and syncs as soon as it is visible again.
  const activeAccId = activeAccount?.id;
  const activeStatus = activeAccount?.status;
  useEffect(() => {
    if (mode !== 'cloud' || !autoSync || !activeAccId || activeStatus === 'failed') { setNextSyncAt(null); return; }
    arm();
    const run = async () => {
      autoBusy.current = true;
      try {
        const r = await callSync({ action: 'sync', accountIds: [activeAccId], quick: true });
        const problem = r.error ?? r.results.find(x => x.error)?.error;
        if (problem) { setSyncNote(`Auto-sync problem: ${problem}`); return; }
        setSyncNote(null);
        await refreshAccount(activeAccId);
      } finally {
        autoBusy.current = false;
        arm();
      }
    };
    const clock = setInterval(() => { if (!autoBusy.current && !document.hidden && Date.now() >= nextRef.current) void run(); }, 500);
    return () => clearInterval(clock);
  }, [mode, autoSync, activeAccId, activeStatus, refreshAccount, arm]);

  const signOut = useCallback(async () => { if (supabase) await supabase.auth.signOut(); }, []);

  const value: Store = {
    mode, loading, error, accounts, archivedAccounts, allAccounts, activeAccount, setActiveAccountId, trades, allTrades, days, allDays,
    nextSyncAt, autoSync, setAutoSync, syncing, syncNote, connectAccount, syncAccounts, updateAccount, updateTrade, setArchived, setEnabled, removeAccount, saveDay, signOut
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
