import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../data/store';
import type { Account, AccountStatus } from '../types';
import { Bar, GRAD, PageHeader, StatusBadge, phaseShort } from '../components/ui';
import { computeStats, type Stats } from '../lib/stats';
import { accountMatches, groupAccounts, type Journey } from '../lib/groups';
import { acctNo, fmtDateTime, money } from '../lib/format';

type StepState = 'done' | 'now' | 'todo' | 'fail';
function phaseSteps(a: Account): { label: string; state: StepState }[] {
  const steps: { label: string; state: StepState }[] = [];
  for (let p = 1; p <= a.phases; p++) {
    let state: StepState = 'todo';
    if (a.status === 'failed') state = p < a.phase ? 'done' : p === a.phase ? 'fail' : 'todo';
    else if (a.status === 'passed' || a.status === 'funded') state = 'done';
    else state = p < a.phase ? 'done' : p === a.phase ? 'now' : 'todo';
    steps.push({ label: a.phases > 1 ? `Phase ${p}${p === a.phase && state !== 'done' ? ` of ${a.phases}` : ''}` : 'Phase 1 of 1', state });
  }
  steps.push({ label: 'Funded', state: a.status === 'passed' || a.status === 'funded' ? 'now' : 'todo' });
  return steps;
}

const stepColor: Record<StepState, string> = { done: '#4ade80', now: '#2dd4bf', fail: '#fb7185', todo: 'rgba(255,255,255,.18)' };

function Steps({ account }: { account: Account }) {
  const steps = phaseSteps(account);
  return (
    <div className="row" aria-label="Phase progress" style={{ position: 'relative', flexWrap: 'wrap', rowGap: 10 }}>
      {steps.map((s, i) => {
        const last = i === steps.length - 1;
        return (
          <div key={i} className="row" style={{ flex: last ? undefined : 1 }}>
            <div className="row" style={{ gap: 8 }}>
              <span style={{
                width: 26, height: 26, borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', font: '700 12px Inter,sans-serif', flex: 'none',
                border: `1.5px solid ${stepColor[s.state]}`, color: s.state === 'todo' ? '#9aa6b8' : '#fff',
                background: s.state === 'now' ? 'rgba(45,212,191,.2)' : s.state === 'done' ? 'rgba(74,222,128,.16)' : s.state === 'fail' ? 'rgba(251,113,133,.16)' : 'transparent',
                boxShadow: s.state === 'now' ? '0 0 14px rgba(45,212,191,.45)' : undefined
              }}>{s.state === 'done' ? '✓' : s.state === 'fail' ? '×' : i + 1}</span>
              <span style={{ font: '600 13px Inter,sans-serif', whiteSpace: 'nowrap', color: s.state === 'todo' ? '#9aa6b8' : '#eef2f8' }}>{s.label}</span>
            </div>
            {!last && <span style={{ flex: 1, height: 2, minWidth: 14, margin: '0 10px', background: s.state === 'done' ? '#4ade80' : 'rgba(255,255,255,.14)' }} />}
          </div>
        );
      })}
    </div>
  );
}

const glow: Record<AccountStatus, string> = { active: 'rgba(96,165,250,.3)', passed: 'rgba(74,222,128,.3)', failed: 'rgba(251,113,133,.32)', funded: 'rgba(251,191,36,.3)' };
const dotColor: Record<AccountStatus, string> = { active: '#60a5fa', passed: '#4ade80', failed: '#fb7185', funded: '#fbbf24' };
const FILTERS: { key: 'all' | AccountStatus; label: string }[] = [
  { key: 'all', label: 'All' }, { key: 'active', label: 'Active' }, { key: 'passed', label: 'Passed' }, { key: 'failed', label: 'Failed' }, { key: 'funded', label: 'Funded' }
];

/** Everything about one account. Used for single accounts and for the selected tab of a journey. */
function AccountBody({ a, s, onArchive, onRemove }: { a: Account; s: Stats; onArchive: () => void; onRemove: () => void }) {
  const { activeAccount, setActiveAccountId } = useStore();
  const pl = a.balance - a.initialBalance;
  const targetPct = a.profitTarget !== undefined ? ((a.balance - a.initialBalance) / Math.max(1, a.profitTarget - a.initialBalance)) * 100 : null;
  const ddUsed = a.maxDrawdownBuffer && a.maxDrawdownLeft !== undefined ? Math.max(0, Math.min(100, 100 - (a.maxDrawdownLeft / a.maxDrawdownBuffer) * 100)) : null;
  const viewing = activeAccount?.id === a.id;
  return (
    <div className="col" style={{ gap: 18 }}>
      <div className="row between" style={{ gap: 12, alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0 }}>
          <div className="disp" style={{ fontWeight: 700, fontSize: 18 }}>{a.nickname}</div>
          <div className="lbl" style={{ marginTop: 4 }}>{a.challenge} - Account {acctNo(a)}</div>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {viewing && <span className="badge b-passed">Viewing</span>}
          <StatusBadge account={a} />
        </div>
      </div>
      <Steps account={a} />
      <div className="wrap" style={{ gap: 26, alignItems: 'flex-end' }}>
        <div><div className="lbl">Balance</div><div className="disp num" style={{ fontSize: 32, fontWeight: 700 }}>{money(a.balance)}</div></div>
        <div><div className="lbl">Profit / loss</div><div className={`disp num ${pl > 0 ? 'pos' : pl < 0 ? 'neg' : ''}`} style={{ fontSize: 20, fontWeight: 600 }}>{money(pl, { sign: pl > 0 })} ({((pl / a.initialBalance) * 100).toFixed(1)}%)</div></div>
        <div><div className="lbl">Trades - win rate</div><div className="disp num" style={{ fontSize: 20, fontWeight: 600 }}>{s.count ? `${s.count} - ${Math.round(s.winRate)}%` : 'no trades'}</div></div>
      </div>
      <div className="col" style={{ gap: 14 }}>
        {targetPct !== null && a.profitTarget !== undefined && (
          <div><div className="row between" style={{ fontSize: 13, marginBottom: 7 }}><span>Profit target ({money(a.profitTarget, { decimals: 0 })})</span><span className="num lbl" style={{ fontSize: 13 }}>{targetPct >= 100 ? 'Reached' : `${money(a.profitTarget - a.balance)} left`}</span></div><Bar pct={targetPct} gradient={GRAD.green} /></div>
        )}
        {ddUsed !== null && a.maxDrawdownBuffer !== undefined && (
          <div><div className="row between" style={{ fontSize: 13, marginBottom: 7 }}><span>Max drawdown used</span><span className="num lbl" style={{ fontSize: 13 }}>{ddUsed >= 100 ? '100% - breached' : `${Math.round(ddUsed)}% - ${money(a.maxDrawdownLeft ?? 0)} left`}</span></div><Bar pct={ddUsed} gradient={ddUsed >= 100 ? GRAD.rose : GRAD.blue} /></div>
        )}
        {a.dailyDrawdownLeft !== undefined && <div className="row between lbl" style={{ fontSize: 13 }}><span>Daily drawdown left</span><span className="num">{money(a.dailyDrawdownLeft)}</span></div>}
      </div>
      <div className="wrap between" style={{ alignItems: 'center', gap: 10, borderTop: '1px solid rgba(255,255,255,.08)', paddingTop: 14 }}>
        <div className="lbl">{a.note || (a.startedAt ? `Started ${a.startedAt}` : '')}</div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <Link to="/" className="link" onClick={() => setActiveAccountId(a.id)}>View overview</Link>
          <Link to="/trades" className="link" style={{ marginRight: 6 }} onClick={() => setActiveAccountId(a.id)}>Trade log</Link>
          <button type="button" className="btn sm" onClick={onArchive}>Archive</button>
          <button type="button" className="btn sm dng" onClick={onRemove}>Remove</button>
        </div>
      </div>
    </div>
  );
}

/** One card for a whole journey (Phase 1 -> Phase 2 -> Funded) with a segmented switcher between its accounts. */
function JourneyTabs({ j, current, onPick }: { j: Journey; current: string; onPick: (id: string) => void }) {
  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="wrap between" style={{ gap: 10, alignItems: 'center' }}>
        <div>
          <div className="eyebrow" style={{ fontSize: 11 }}>{j.members[0].challenge} journey</div>
          <div className="lbl num" style={{ marginTop: 2 }}>{j.members.map(a => acctNo(a)).join(' → ')}</div>
        </div>
        <div className="seg" role="tablist" aria-label={`${j.members[0].challenge} journey accounts`}>
          {j.members.map(a => (
            <button key={a.id} type="button" role="tab" aria-selected={a.id === current} aria-label={`${phaseShort(a)}, ${a.status}`} className={`seg-tab ${a.id === current ? 'on' : ''}`} onClick={() => onPick(a.id)}>
              <span className="seg-dot" style={{ background: dotColor[a.status], boxShadow: `0 0 8px ${dotColor[a.status]}` }} aria-hidden="true" />
              {phaseShort(a)}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

type Entry = { kind: 'journey'; j: Journey } | { kind: 'single'; a: Account };

export default function Accounts() {
  const { accounts, archivedAccounts, allTrades, setArchived, removeAccount } = useStore();
  const [filter, setFilter] = useState<'all' | AccountStatus>('all');
  const [dialog, setDialog] = useState<Account | null>(null);
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [tabs, setTabs] = useState<Record<string, string>>({});

  const perAccount = useMemo(() => {
    const m = new Map<string, Stats>();
    for (const a of [...accounts, ...archivedAccounts]) m.set(a.id, computeStats(allTrades.filter(t => t.accountId === a.id)));
    return m;
  }, [accounts, archivedAccounts, allTrades]);

  const passes = (a: Account) => (filter === 'all' || a.status === filter) && accountMatches(a, q);
  const { journeys, singles } = useMemo(() => groupAccounts(accounts), [accounts]);
  const entries: Entry[] = [
    ...journeys.filter(j => j.members.some(passes)).map(j => ({ kind: 'journey' as const, j })),
    ...singles.filter(passes).map(a => ({ kind: 'single' as const, a }))
  ];
  const count = (k: 'all' | AccountStatus) => (k === 'all' ? accounts.length : accounts.filter(a => a.status === k).length);
  const close = () => { setDialog(null); setTyped(''); };

  return (
    <>
      <PageHeader eyebrow="Challenges and funded accounts" title="Accounts">
        <div className="wrap" style={{ gap: 8 }} role="group" aria-label="Filter by status">
          {FILTERS.map(f => <button key={f.key} type="button" className={`chip ${filter === f.key ? 'on' : ''}`} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>{f.label} {count(f.key)}</button>)}
        </div>
      </PageHeader>

      <div className="wrap" style={{ gap: 12, alignItems: 'center' }}>
        <input className="search" type="search" aria-label="Search accounts" placeholder="Search by account number, login, name or challenge" value={q} onChange={e => setQ(e.target.value)} style={{ maxWidth: 460, height: 40 }} />
        <Link to="/settings" className="link">Add or hide accounts</Link>
      </div>

      {entries.length === 0 && <div className="g"><div className="empty">{accounts.length === 0 ? 'No accounts added to Orbit yet. Add some in Settings.' : 'No account matches your search or filter.'}</div></div>}

      <section className="grid-auto" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(460px,100%),1fr))', gap: 18 }} aria-label="Accounts">
        {entries.map(e => {
          if (e.kind === 'single') {
            return (
              <article key={e.a.id} className="g p22" style={{ position: 'relative', overflow: 'hidden' }}>
                <div className="glow-corner" style={{ background: glow[e.a.status] }} aria-hidden="true" />
                <div style={{ position: 'relative' }}><AccountBody a={e.a} s={perAccount.get(e.a.id)!} onArchive={() => void setArchived(e.a.id, true)} onRemove={() => setDialog(e.a)} /></div>
              </article>
            );
          }
          const { j } = e;
          const chosen = tabs[j.id] && j.members.some(a => a.id === tabs[j.id]) ? tabs[j.id] : (j.members.filter(passes).pop() ?? j.members[j.members.length - 1]).id;
          const a = j.members.find(m => m.id === chosen)!;
          return (
            <article key={j.id} className="g p22 col" style={{ position: 'relative', overflow: 'hidden', gap: 18, borderColor: 'rgba(96,165,250,.3)' }}>
              <div className="glow-corner" style={{ background: glow[a.status] }} aria-hidden="true" />
              <div style={{ position: 'relative' }}><JourneyTabs j={j} current={chosen} onPick={id => setTabs(t => ({ ...t, [j.id]: id }))} /></div>
              <div style={{ position: 'relative', borderTop: '1px solid rgba(255,255,255,.08)', paddingTop: 18 }} role="tabpanel">
                <AccountBody a={a} s={perAccount.get(a.id)!} onArchive={() => void setArchived(a.id, true)} onRemove={() => setDialog(a)} />
              </div>
            </article>
          );
        })}
      </section>

      {archivedAccounts.length > 0 && (
        <section className="g p22 col" style={{ gap: 12 }}>
          <div className="disp h2">Archived ({archivedAccounts.length})</div>
          {archivedAccounts.map(a => (
            <div key={a.id} className="row between wrap" style={{ gap: 10 }}>
              <div><div style={{ fontWeight: 600 }}>{a.nickname}</div><div className="lbl">Account {acctNo(a)} - {a.challenge}</div></div>
              <div className="row" style={{ gap: 8 }}><StatusBadge account={a} /><button type="button" className="btn sm" onClick={() => void setArchived(a.id, false)}>Restore</button></div>
            </div>
          ))}
        </section>
      )}

      <section className="g" style={{ padding: '6px 0 8px', overflow: 'hidden' }}>
        <div className="disp h2" style={{ padding: '18px 22px 8px' }}>Sync status by account</div>
        <div className="scroll-x">
          <table style={{ minWidth: 640 }}>
            <thead><tr><th>Account</th><th>Last sync</th><th>Trades synced</th><th>Newest trade</th></tr></thead>
            <tbody>
              {accounts.map(a => {
                const own = allTrades.filter(t => t.accountId === a.id);
                return (
                  <tr key={a.id}>
                    <td style={{ fontWeight: 600 }}>{acctNo(a)} - {a.nickname}</td><td className="num">{a.lastSync ?? '-'}</td><td className="num">{own.length}</td>
                    <td className="num">{own[0] ? fmtDateTime(own[0].closeTime) : '-'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {dialog && (
        <div role="dialog" aria-modal="true" aria-labelledby="rm-title" style={{ position: 'fixed', inset: 0, background: 'rgba(3,5,10,.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, zIndex: 50 }} onClick={close}>
          <div className="g p22 col" style={{ maxWidth: 640, width: '100%', gap: 18, borderColor: 'rgba(251,113,133,.4)', background: '#0e1422' }} onClick={e => e.stopPropagation()}>
            <div id="rm-title" className="disp" style={{ fontWeight: 700, fontSize: 20 }}>Remove account {acctNo(dialog)} - {dialog.nickname}?</div>
            <div className="grid-auto" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 14 }}>
              <div style={{ border: '1px solid rgba(45,212,191,.5)', background: 'rgba(45,212,191,.07)', borderRadius: 14, padding: 16 }}>
                <div style={{ fontWeight: 600 }}>Archive (recommended)</div>
                <div className="lbl" style={{ fontSize: 13, lineHeight: 1.5, marginTop: 6 }}>Hides the account from the menu and lists. Trades, notes and screenshots are kept, and you can restore it any time.</div>
              </div>
              <div style={{ border: '1px solid rgba(251,113,133,.5)', background: 'rgba(251,113,133,.07)', borderRadius: 14, padding: 16 }}>
                <div style={{ fontWeight: 600, color: '#fda4af' }}>Remove permanently</div>
                <div className="lbl" style={{ fontSize: 13, lineHeight: 1.5, marginTop: 6 }}>Deletes the account and all {allTrades.filter(t => t.accountId === dialog.id).length} of its trades, notes and tags from your journal. This cannot be undone. Your broker account is not touched.</div>
              </div>
            </div>
            <div className="fld" style={{ maxWidth: 420 }}>
              <label className="lbl" htmlFor="cf">To remove permanently, type the account number: {acctNo(dialog)}</label>
              <input id="cf" value={typed} onChange={e => setTyped(e.target.value)} placeholder={acctNo(dialog)} autoComplete="off" />
            </div>
            <div className="wrap" style={{ gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={close}>Cancel</button>
              <button type="button" className="btn" onClick={() => { void setArchived(dialog.id, true); close(); }}>Archive instead</button>
              <button type="button" className="btn solid-dng" disabled={typed !== acctNo(dialog)} onClick={() => { void removeAccount(dialog.id); close(); }}>Remove permanently</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
