import { useState, type FormEvent } from 'react';
import { useStore } from '../data/store';
import type { Account, AccountStatus } from '../types';
import { acctNo, money } from '../lib/format';
import { needsReconnect, tokenHealth } from '../lib/tokenHealth';
import { REPO_URL } from '../lib/app';
import { PageHeader, StatusBadge } from '../components/ui';

const STATUSES: AccountStatus[] = ['active', 'passed', 'failed', 'funded'];

function ConnectForm() {
  const { mode, allAccounts, connectAccount, syncing } = useStore();
  const [token, setToken] = useState('');
  const [nickname, setNickname] = useState('');
  const [challenge, setChallenge] = useState('');
  const [phase, setPhase] = useState('1');
  const [phases, setPhases] = useState('1');
  const [initial, setInitial] = useState('');
  const [linkTo, setLinkTo] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    const msg = await connectAccount({
      token: token.trim(), nickname: nickname.trim(), challenge: challenge.trim(),
      phase: Math.max(1, Number(phase) || 1), phases: Math.max(1, Number(phases) || 1),
      initialBalance: initial.trim() === '' ? null : Number(initial), linkTo: linkTo || null
    });
    if (msg) { setErr(msg); return; }
    setToken(''); setNickname(''); setChallenge(''); setPhase('1'); setPhases('1'); setInitial(''); setLinkTo('');
  };

  return (
    <form className="g p22 col" style={{ gap: 16 }} onSubmit={e => void submit(e)}>
      <div>
        <div className="disp h2">Connect an account</div>
        <div className="lbl" style={{ marginTop: 6, lineHeight: 1.55, fontSize: 13 }}>
          In Match-Trader open <b>API Access</b>, create a token for this trading account with <b>read-only</b> rights, and paste it here. Orbit sends it to your own Supabase function, which stores it encrypted and reads your closed trades. The token never stays in this page or in GitHub.
        </div>
      </div>
      {mode === 'demo' && <div className="banner" role="note">Demo mode: add your Supabase keys to connect a real account.</div>}
      <div className="fld"><label className="lbl" htmlFor="tok">API token</label>
        <input id="tok" type="password" autoComplete="off" spellCheck={false} value={token} onChange={e => setToken(e.target.value)} placeholder="Paste the token from API Access" required /></div>
      <div className="wrap" style={{ gap: 14 }}>
        <div className="fld" style={{ flex: '1 1 220px' }}><label className="lbl" htmlFor="nm">Name (optional)</label><input id="nm" value={nickname} onChange={e => setNickname(e.target.value)} placeholder="Account 12345" /></div>
        <div className="fld" style={{ flex: '1 1 220px' }}><label className="lbl" htmlFor="ch">Challenge (optional)</label><input id="ch" value={challenge} onChange={e => setChallenge(e.target.value)} placeholder="Two Step Pro" /></div>
      </div>
      <div className="wrap" style={{ gap: 14 }}>
        <div className="fld" style={{ flex: '1 1 110px' }}><label className="lbl" htmlFor="ph">Phase</label><input id="ph" inputMode="numeric" value={phase} onChange={e => setPhase(e.target.value)} /></div>
        <div className="fld" style={{ flex: '1 1 110px' }}><label className="lbl" htmlFor="phs">Phases before funded</label><input id="phs" inputMode="numeric" value={phases} onChange={e => setPhases(e.target.value)} /></div>
        <div className="fld" style={{ flex: '1 1 160px' }}><label className="lbl" htmlFor="ib">Starting balance (optional)</label><input id="ib" inputMode="decimal" value={initial} onChange={e => setInitial(e.target.value)} placeholder="Uses today's balance" /></div>
        <div className="fld" style={{ flex: '2 1 240px' }}><label className="lbl" htmlFor="lk">Continues from</label>
          <select id="lk" value={linkTo} onChange={e => setLinkTo(e.target.value)}>
            <option value="">Nothing, a separate challenge</option>
            {allAccounts.map(a => <option key={a.id} value={a.id}>{a.nickname} ({acctNo(a)})</option>)}
          </select></div>
      </div>
      {err && <div className="err" role="alert">{err}</div>}
      <div><button type="submit" className="btn pri" disabled={syncing || !token.trim() || mode === 'demo'}>{syncing ? 'Connecting and reading trades...' : 'Connect and import trades'}</button></div>
    </form>
  );
}

const pctValue = (v?: number) => (v ? String(v) : '');
const parsePct = (s: string): number | null => { const n = Number(s.trim().replace('%', '')); return s.trim() === '' || !Number.isFinite(n) || n <= 0 ? null : n; };

function TokenLine({ a }: { a: Account }) {
  const { connectAccount, syncing } = useStore();
  const h = tokenHealth(a);
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const tone = h.state === 'ok' ? 'b-passed' : h.state === 'unknown' ? '' : h.state === 'soon' ? 'b-active' : 'b-failed';

  const reconnect = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    const msg = await connectAccount({ token: token.trim(), nickname: '', challenge: '', phase: a.phase, phases: a.phases, initialBalance: null, linkTo: null });
    if (msg) { setErr(msg); return; }
    setToken(''); setOpen(false);
  };

  return (
    <div className="col" style={{ gap: 8 }}>
      <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        <span className={`badge ${tone}`}>{h.text}</span>
        {a.tokenExpiresAt && <span className="lbl" style={{ fontSize: 12 }}>expires {new Date(a.tokenExpiresAt).toLocaleDateString()}</span>}
        <button type="button" className={`btn sm ${needsReconnect(h) ? 'pri' : ''}`} onClick={() => setOpen(!open)}>{open ? 'Cancel' : 'Reconnect with a new token'}</button>
      </div>
      {open && (
        <form className="row" style={{ gap: 10, flexWrap: 'wrap' }} onSubmit={e => void reconnect(e)}>
          <input aria-label={`New API token for account ${acctNo(a)}`} type="password" autoComplete="off" spellCheck={false} placeholder="Paste a new read-only token for this account" value={token} onChange={e => setToken(e.target.value)} style={{ flex: '1 1 280px' }} required />
          <button type="submit" className="btn sm pri" disabled={syncing || !token.trim()}>{syncing ? 'Checking...' : 'Save token'}</button>
        </form>
      )}
      {err && <div className="err" role="alert">{err}</div>}
    </div>
  );
}

function Row({ a }: { a: Account }) {
  const { updateAccount, syncAccounts, removeAccount, syncing, mode } = useStore();
  const [confirm, setConfirm] = useState(false);
  const num = (v: string, fallback: number) => Math.max(1, Math.round(Number(v)) || fallback);
  const demo = mode === 'demo';
  const rule = (key: 'ruleTargetPct' | 'ruleDailyPct' | 'ruleMaxPct', label: string, hint: string, value?: number) => (
    <div className="fld" style={{ flex: '1 1 150px' }}>
      <label className="lbl" htmlFor={`${key}-${a.id}`}>{label}</label>
      <input id={`${key}-${a.id}`} inputMode="decimal" placeholder={hint} defaultValue={pctValue(value)} disabled={demo}
        onBlur={e => { const v = parsePct(e.target.value); if (v !== (value ?? null)) void updateAccount(a.id, { [key]: v } as never); }} />
    </div>
  );
  return (
    <div className="pick-row col" style={{ gap: 12 }}>
      <div className="row" style={{ gap: 14, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 240px', minWidth: 0 }}>
          <div className="pick-name">{a.nickname}</div>
          <div className="lbl" style={{ marginTop: 4 }}>{a.challenge || 'Account'} - Account {acctNo(a)} - {money(a.balance)}{a.lastSync ? ` - synced ${a.lastSync}` : ''}</div>
        </div>
        <StatusBadge account={a} />
        <label className="lbl row" style={{ gap: 6 }}>Status
          <select aria-label={`Status of account ${acctNo(a)}`} value={a.status} disabled={demo} onChange={e => void updateAccount(a.id, { status: e.target.value as AccountStatus })}>
            {STATUSES.map(s => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
          </select></label>
        <label className="lbl row" style={{ gap: 6 }}>Phase
          <input aria-label={`Phase of account ${acctNo(a)}`} style={{ width: 56 }} inputMode="numeric" defaultValue={a.phase} disabled={demo}
            onBlur={e => { const v = num(e.target.value, a.phase); if (v !== a.phase) void updateAccount(a.id, { phase: v }); }} /></label>
        <button type="button" className="btn sm" disabled={syncing || demo} onClick={() => void syncAccounts([a.id])}>Sync</button>
        {confirm ? (
          <span className="row" style={{ gap: 8 }}>
            <button type="button" className="btn sm solid-dng" onClick={() => void removeAccount(a.id)}>Delete account, trades and token</button>
            <button type="button" className="btn sm" onClick={() => setConfirm(false)}>Cancel</button>
          </span>
        ) : <button type="button" className="btn sm" onClick={() => setConfirm(true)}>Remove</button>}
      </div>

      {!demo && <TokenLine a={a} />}

      <details>
        <summary className="lbl" style={{ cursor: 'pointer' }}>Challenge rules (profit target, daily loss, max loss)</summary>
        <div className="col" style={{ gap: 10, marginTop: 10 }}>
          <div className="lbl" style={{ fontSize: 12, lineHeight: 1.5 }}>Enter the rules of this challenge as a percent of the starting balance, for example 8, 5 and 10. Orbit then shows how much room is left on Overview and Accounts. Leave a box empty if a rule does not apply.</div>
          <div className="wrap" style={{ gap: 14 }}>
            {rule('ruleTargetPct', 'Profit target %', 'e.g. 8', a.ruleTargetPct)}
            {rule('ruleDailyPct', 'Max daily loss %', 'e.g. 5', a.ruleDailyPct)}
            {rule('ruleMaxPct', 'Max total loss %', 'e.g. 10', a.ruleMaxPct)}
            <div className="fld" style={{ flex: '1 1 170px' }}>
              <label className="lbl" htmlFor={`ib-${a.id}`}>Starting balance</label>
              <input id={`ib-${a.id}`} inputMode="decimal" defaultValue={a.initialBalance || ''} disabled={demo}
                onBlur={e => { const v = Number(e.target.value); if (Number.isFinite(v) && v > 0 && v !== a.initialBalance) void updateAccount(a.id, { initialBalance: v }); }} />
            </div>
          </div>
        </div>
      </details>
    </div>
  );
}

function Backup() {
  const { mode, allAccounts, allTrades, allDays } = useStore();
  const download = () => {
    // everything you own in Orbit. API tokens are never part of a backup: they stay encrypted on the server.
    const data = { app: 'orbit', version: 1, exportedAt: new Date().toISOString(), accounts: allAccounts, trades: allTrades, journalDays: allDays };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = `orbit-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <section className="g p22 col" style={{ gap: 12 }}>
      <div className="disp h2">Backup</div>
      <div className="lbl" style={{ lineHeight: 1.55, fontSize: 13 }}>Your data is yours. Download all accounts, trades, notes and journal entries as one JSON file. It never contains your API tokens. The Trade log page also exports trades as CSV.</div>
      <div><button type="button" className="btn" onClick={download} disabled={mode === 'demo' || allAccounts.length === 0}>Download backup (JSON)</button></div>
    </section>
  );
}

export default function Settings() {
  const { mode, signOut, allAccounts, syncAccounts, syncing, syncNote, autoSync, setAutoSync } = useStore();
  return (
    <>
      <PageHeader eyebrow="Accounts and sync" title="Settings" />
      <ConnectForm />
      <section className="g p22 col" style={{ gap: 14 }}>
        <div className="wrap between" style={{ gap: 12, alignItems: 'center' }}>
          <div>
            <div className="disp h2">Your accounts</div>
            <div className="lbl" style={{ marginTop: 6, lineHeight: 1.55, fontSize: 13 }}>Trades and balance come from the Match-Trader API. The Trader API has no phase or pass/fail data, so set Status and Phase here. Removing an account deletes its trades and its stored token from your database. To fully cut access, also revoke the token in Match-Trader's API Access page.</div>
          </div>
          <button type="button" className="btn pri" disabled={syncing || mode === 'demo' || allAccounts.length === 0} onClick={() => void syncAccounts()}>{syncing ? 'Syncing...' : 'Sync all'}</button>
        </div>
        <button type="button" className="chk" role="checkbox" aria-checked={autoSync} onClick={() => setAutoSync(!autoSync)} disabled={mode === 'demo'}>
          <span className={`box ${autoSync ? 'on' : ''}`}>{autoSync ? '✓' : ''}</span>
          <span>Live sync: check the account you are viewing for new trades every few seconds while Orbit is open</span>
        </button>
        {syncNote && <div className="banner" role="status">{syncNote}</div>}
        <div className="col" role="group" aria-label="Accounts">
          {allAccounts.length === 0 ? <div className="empty">No account connected yet. Paste a token above.</div> : allAccounts.map(a => <Row key={a.id} a={a} />)}
        </div>
      </section>
      <Backup />
      <section className="g p22 col" style={{ gap: 12 }}>
        <div className="disp h2">Your journal</div>
        <div className="kv"><span>Mode</span><span>{mode === 'cloud' ? 'Cloud (Supabase)' : 'Demo (sample data, saved in this browser only)'}</span></div>
        <div className="kv" style={{ borderBottom: 0 }}><span>Time zone</span><span>India (Asia/Kolkata)</span></div>
        {mode === 'cloud' && <div><button type="button" className="btn" onClick={() => void signOut()}>Sign out</button></div>}
      </section>
      <section className="g p22 col" style={{ gap: 8 }}>
        <div className="disp h2">About</div>
        <div className="lbl" style={{ lineHeight: 1.6, fontSize: 13 }}>
          Orbit is free, open-source software that you run yourself, with your data in your own Supabase project. It is not affiliated with or endorsed by Match-Trader or any prop firm, and nothing here is financial advice. Figures such as rule room are estimates, so rely on your firm's own dashboard for official numbers. <a href={REPO_URL} target="_blank" rel="noreferrer">Source and setup guide</a>.
        </div>
      </section>
    </>
  );
}
