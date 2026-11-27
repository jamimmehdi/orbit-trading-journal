import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../data/store';
import type { Account } from '../types';
import { acctNo, money } from '../lib/format';
import { StatusBadge, phaseLabel, phaseShort } from './ui';

const matches = (a: Account, q: string) =>
  !q || [a.id, a.login, a.nickname, a.challenge].join(' ').toLowerCase().includes(q.toLowerCase());

const Tick = ({ state }: { state: 'all' | 'some' | 'none' }) => (state === 'all' ? <>{'✓'}</> : state === 'some' ? <>{'–'}</> : null);

function PickRow({ a, on, wasAdded, onToggle, indent }: { a: Account; on: boolean; wasAdded: boolean; onToggle: () => void; indent?: boolean }) {
  return (
    <div className={`pick-row row ${on ? 'sel' : ''}`} onClick={onToggle} style={{ gap: 14, flexWrap: 'wrap', paddingLeft: indent ? 44 : undefined }}>
      <button type="button" role="checkbox" aria-checked={on} aria-label={`Add account ${acctNo(a)} to Orbit`} className={`box ${on ? 'on' : ''}`} onClick={e => { e.stopPropagation(); onToggle(); }} style={{ cursor: 'pointer', width: 26, height: 26 }}>{on ? '✓' : ''}</button>
      <div style={{ flex: '1 1 260px', minWidth: 0 }}>
        <div className="pick-name">{a.nickname}</div>
        <div className="lbl" style={{ marginTop: 4 }}>{a.challenge || 'Account'} - Account {acctNo(a)}{a.phases > 1 || a.status === 'funded' ? ` - ${phaseLabel(a)}` : ''} - {money(a.balance)}</div>
      </div>
      <StatusBadge account={a} />
      <span className={`badge ${wasAdded ? 'b-passed' : ''}`} style={wasAdded ? undefined : { color: 'var(--mut)', borderColor: 'rgba(255,255,255,.15)' }}>{wasAdded ? 'In Orbit' : 'Not added'}</span>
    </div>
  );
}

/**
 * Choose which accounts are shown in Orbit. Everything the extension finds is stored in your database;
 * only the accounts you tick here appear in the app. Accounts that belong to the same challenge journey
 * (Phase 1 -> Phase 2) are grouped: add the whole journey with one tick, or pick single accounts.
 */
export function AccountPicker({ firstRun = false, onDone }: { firstRun?: boolean; onDone?: () => void }) {
  const { allAccounts, setEnabled, skipOnboarding } = useStore();
  const [q, setQ] = useState('');
  const initial = useMemo(() => new Set(allAccounts.filter(a => a.enabled).map(a => a.id)), [allAccounts]);
  // nothing is ticked by default: you choose what to add
  const [sel, setSel] = useState<Set<string>>(() => new Set(initial));
  const [busy, setBusy] = useState(false);

  // when new accounts are detected while this is open, leave the user's current choices alone
  useEffect(() => { if (!firstRun) setSel(initial); }, [initial, firstRun]);

  // journeys: two or more accounts that share a group id
  const groups = useMemo(() => {
    const m = new Map<string, Account[]>();
    for (const a of allAccounts) if (a.groupId) m.set(a.groupId, [...(m.get(a.groupId) ?? []), a]);
    return [...m.entries()].filter(([, v]) => v.length > 1).map(([id, v]) => ({ id, members: [...v].sort((x, y) => x.phase - y.phase) }));
  }, [allAccounts]);
  const grouped = useMemo(() => new Set(groups.flatMap(g => g.members.map(a => a.id))), [groups]);

  const shownGroups = groups.filter(g => g.members.some(a => matches(a, q)));
  const shownSingles = allAccounts.filter(a => !grouped.has(a.id) && matches(a, q));
  const shown = [...shownGroups.flatMap(g => g.members), ...shownSingles];

  const toAdd = [...sel].filter(id => !initial.has(id));
  const toRemove = [...initial].filter(id => !sel.has(id));
  const changed = firstRun ? sel.size > 0 : toAdd.length + toRemove.length > 0;

  const toggle = (id: string) => setSel(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleGroup = (ids: string[]) => setSel(prev => { const n = new Set(prev); const all = ids.every(i => n.has(i)); ids.forEach(i => (all ? n.delete(i) : n.add(i))); return n; });
  const setMany = (on: boolean) => setSel(prev => { const n = new Set(prev); shown.forEach(a => (on ? n.add(a.id) : n.delete(a.id))); return n; });

  const save = async () => {
    setBusy(true);
    await setEnabled(toAdd, true);
    await setEnabled(toRemove, false);
    setBusy(false);
    onDone?.();
  };

  return (
    <section className="g p22 col" style={{ gap: 16 }}>
      <div>
        <div className="disp h2">{firstRun ? 'Choose the accounts to add to Orbit' : 'Accounts in Orbit'}</div>
        <div className="lbl" style={{ marginTop: 6, lineHeight: 1.55, fontSize: 13 }}>
          {firstRun
            ? 'The extension found these accounts on your platform. Pick the ones you want in your journal. You can change this any time in Settings.'
            : 'Tick the accounts you want to see in Orbit. Everything the extension finds stays stored in your database, so un-ticking an account only hides it, and ticking it again brings its history straight back.'}
          {groups.length > 0 && ' Accounts that belong to the same challenge are grouped, so you can add a whole journey at once or just one phase.'}
        </div>
      </div>

      <div className="wrap" style={{ gap: 10, alignItems: 'center' }}>
        <input className="search" type="search" aria-label="Search accounts" placeholder="Search by account number, login, name or challenge" value={q} onChange={e => setQ(e.target.value)} style={{ flex: '1 1 280px', height: 40 }} />
        <button type="button" className="btn sm" onClick={() => setMany(true)}>Select all</button>
        <button type="button" className="btn sm" onClick={() => setMany(false)}>Unselect all</button>
      </div>

      <div className="col" role="group" aria-label="Accounts">
        {shown.length === 0 && <div className="empty">{allAccounts.length === 0 ? 'No accounts found yet. Open your platform with the extension on and they will appear here.' : 'No account matches your search.'}</div>}

        {shownGroups.map(g => {
          const ids = g.members.map(a => a.id);
          const count = ids.filter(i => sel.has(i)).length;
          const state = count === ids.length ? 'all' : count > 0 ? 'some' : 'none';
          return (
            <div key={g.id} className="pick-group" role="group" aria-label={`${g.members[0].challenge} journey`}>
              <div className={`pick-row row ${state === 'none' ? '' : 'sel'}`} onClick={() => toggleGroup(ids)} style={{ gap: 14, flexWrap: 'wrap' }}>
                <button type="button" role="checkbox" aria-checked={state === 'all' ? true : state === 'some' ? 'mixed' : false} aria-label={`Add all ${ids.length} accounts of this ${g.members[0].challenge} journey`}
                  className={`box ${state === 'none' ? '' : 'on'}`} onClick={e => { e.stopPropagation(); toggleGroup(ids); }} style={{ cursor: 'pointer', width: 26, height: 26 }}><Tick state={state} /></button>
                <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                  <div className="pick-name">{g.members[0].challenge} journey</div>
                  <div className="lbl" style={{ marginTop: 4 }}>{ids.length} linked accounts - {g.members.map(phaseShort).join(' → ')}</div>
                  <div className="lbl num" style={{ marginTop: 2 }}>{g.members.map(a => acctNo(a)).join(' → ')}</div>
                </div>
                <span className="badge b-active">Linked</span>
                <span className="lbl">{count} of {ids.length} added</span>
              </div>
              {g.members.map(a => <PickRow key={a.id} a={a} on={sel.has(a.id)} wasAdded={initial.has(a.id)} onToggle={() => toggle(a.id)} indent />)}
            </div>
          );
        })}

        {shownSingles.map(a => <PickRow key={a.id} a={a} on={sel.has(a.id)} wasAdded={initial.has(a.id)} onToggle={() => toggle(a.id)} />)}
      </div>

      <div className="wrap between" style={{ gap: 12, alignItems: 'center' }}>
        <div className="lbl">
          {firstRun ? `${sel.size} selected` : changed ? `${toAdd.length ? `Add ${toAdd.length}` : ''}${toAdd.length && toRemove.length ? ', ' : ''}${toRemove.length ? `hide ${toRemove.length}` : ''}` : `${initial.size} of ${allAccounts.length} accounts in Orbit`}
        </div>
        <div className="row" style={{ gap: 10 }}>
          {firstRun && <button type="button" className="btn" onClick={skipOnboarding}>Skip for now</button>}
          <button type="button" className="btn pri" disabled={!changed || busy} onClick={() => void save()}>{firstRun ? `Add ${sel.size} account${sel.size === 1 ? '' : 's'} to Orbit` : 'Save changes'}</button>
        </div>
      </div>
    </section>
  );
}
