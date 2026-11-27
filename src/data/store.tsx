import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Account, JournalDay, Trade, TradePatch } from '../types';
import { sampleAccounts, sampleTrades } from './sample';
import { supabase, isCloud } from '../lib/supabase';
import { dayToRow, patchToRow, rowToAccount, rowToDay, rowToTrade } from './mapping';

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
  needsOnboarding: boolean;       // accounts detected but none added yet
  skipOnboarding: () => void;
  updateTrade: (id: string, accountId: string, patch: TradePatch) => Promise<void>;
  setArchived: (id: string, archived: boolean) => Promise<void>;
  setEnabled: (ids: string[], enabled: boolean) => Promise<void>;
  removeAccount: (id: string) => Promise<void>;
  saveDay: (day: JournalDay) => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<Store | null>(null);
export const useStore = (): Store => {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside StoreProvider');
  return s;
};

const DEMO_KEY = 'orbit_demo_v1';
const SKIP_KEY = 'orbit_onboarding_skipped';
const ACTIVE_KEY = 'orbit_active_account';
interface DemoState {
  patches: Record<string, TradePatch>;
  archived: string[];
  removed: string[];
  disabled: string[];                 // accounts not added to Orbit
  days: JournalDay[];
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
  const [loading, setLoading] = useState(isCloud);
  const [error, setError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(() => { try { return localStorage.getItem(ACTIVE_KEY); } catch { return null; } });
  const [skipped, setSkipped] = useState(() => { try { return localStorage.getItem(SKIP_KEY) === '1'; } catch { return false; } });

  // ---- cloud loading ----
  const loadCloud = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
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
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (isCloud) void loadCloud(); }, [loadCloud]);

  // ---- derived data ----
  const allAccounts = useMemo(() => {
    if (mode === 'cloud') return cloudAccounts;
    return sampleAccounts.filter(a => !demo.removed.includes(a.id)).map(a => ({
      ...a, archived: demo.archived.includes(a.id), enabled: !demo.disabled.includes(a.id)
    }));
  }, [mode, cloudAccounts, demo]);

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
  const days = useMemo(() => {
    const all = mode === 'cloud' ? cloudDays : demo.days;
    return activeAccount ? all.filter(d => d.accountId === activeAccount.id) : [];
  }, [mode, cloudDays, demo.days, activeAccount]);

  const needsOnboarding = mode === 'cloud' && !loading && !skipped && allAccounts.length > 0 && added.length === 0;
  const skipOnboarding = useCallback(() => { setSkipped(true); try { localStorage.setItem(SKIP_KEY, '1'); } catch { /* ignore */ } }, []);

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

  const signOut = useCallback(async () => { if (supabase) await supabase.auth.signOut(); }, []);

  const value: Store = {
    mode, loading, error, accounts, archivedAccounts, allAccounts, activeAccount, setActiveAccountId, trades, allTrades, days,
    needsOnboarding, skipOnboarding, updateTrade, setArchived, setEnabled, removeAccount, saveDay, signOut
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
