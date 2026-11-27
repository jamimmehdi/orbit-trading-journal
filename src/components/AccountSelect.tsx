import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../data/store';
import type { Account } from '../types';
import { acctNo, money } from '../lib/format';
import { accountMatches, groupAccounts } from '../lib/groups';
import { StatusBadge, phaseLabel } from './ui';

function Option({ a, current, onPick, indent }: { a: Account; current: boolean; onPick: () => void; indent?: boolean }) {
  return (
    <button type="button" role="option" aria-selected={current} className={`sel-item ${current ? 'cur' : ''}`} onClick={onPick} style={indent ? { paddingLeft: 30 } : undefined}>
      <span className="sel-check" aria-hidden="true">{current ? '✓' : ''}</span>
      <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
        <span className="pick-name" style={{ display: 'block', fontSize: 14 }}>{a.nickname}</span>
        <span className="lbl" style={{ display: 'block', marginTop: 2 }}>Account {acctNo(a)} - {phaseLabel(a)} - {money(a.balance)}</span>
      </span>
      <StatusBadge account={a} />
    </button>
  );
}

/**
 * The one account every view is locked to. A dropdown with search; linked accounts (Phase 1 -> Phase 2 -> Funded)
 * are shown together as a journey, everything else as single accounts.
 */
export function AccountSelect({ defaultOpen = false, wide = false, compact = false }: { defaultOpen?: boolean; wide?: boolean; compact?: boolean }) {
  const { accounts, activeAccount, setActiveAccountId } = useStore();
  const [open, setOpen] = useState(defaultOpen);
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open]);

  const { journeys, singles } = useMemo(() => groupAccounts(accounts), [accounts]);
  const shownJourneys = journeys.map(j => ({ ...j, members: j.members.filter(a => accountMatches(a, q)) })).filter(j => j.members.length > 0);
  const shownSingles = singles.filter(a => accountMatches(a, q));
  const nothing = shownJourneys.length === 0 && shownSingles.length === 0;

  const pick = (id: string) => { setActiveAccountId(id); setOpen(false); setQ(''); };

  return (
    <div ref={box} style={{ position: 'relative', width: '100%' }}>
      <button type="button" className={`sel-btn ${compact ? 'compact' : ''}`} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
          <span className="lbl sel-eyebrow" style={{ display: 'block', fontSize: 11, textTransform: 'uppercase', letterSpacing: '.1em' }}>Viewing account</span>
          <span style={{ display: 'block', fontWeight: 600, fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {activeAccount ? activeAccount.nickname : 'Pick an account'}
          </span>
          {activeAccount && <span className="lbl" style={{ display: 'block', fontSize: 11 }}>Account {acctNo(activeAccount)} - {phaseLabel(activeAccount)}</span>}
        </span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 15l5 5 5-5M7 9l5-5 5 5" /></svg>
      </button>

      {open && (
        <div className="sel-pop" style={{ width: wide ? 'min(560px, 92vw)' : 'min(440px, 92vw)' }}>
          <input autoFocus className="search" type="search" aria-label="Search accounts" placeholder="Search by account number, login, name or challenge" value={q} onChange={e => setQ(e.target.value)} style={{ height: 40, margin: '0 0 8px' }} />
          <div role="listbox" aria-label="Accounts" style={{ maxHeight: 380, overflowY: 'auto' }}>
            {nothing && <div className="empty" style={{ padding: 24 }}>{accounts.length === 0 ? 'No accounts added yet.' : 'No account matches your search.'}</div>}
            {shownJourneys.map(j => (
              <div key={j.id} className="sel-group">
                <div className="sel-head">{j.members[0].challenge} journey <span className="lbl">- {j.members.map(a => acctNo(a)).join(' → ')}</span></div>
                {j.members.map(a => <Option key={a.id} a={a} current={activeAccount?.id === a.id} onPick={() => pick(a.id)} indent />)}
              </div>
            ))}
            {shownSingles.length > 0 && shownJourneys.length > 0 && <div className="sel-head" style={{ marginTop: 6 }}>Single accounts</div>}
            {shownSingles.map(a => <Option key={a.id} a={a} current={activeAccount?.id === a.id} onPick={() => pick(a.id)} />)}
          </div>
        </div>
      )}
    </div>
  );
}
