import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../data/store';
import { needsReconnect, tokenHealth } from '../lib/tokenHealth';

const wait = (s: number) => (s < 60 ? `${s}s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);

/** Slim status row: when the next auto-sync runs, when this account last synced, and a button to sync now. */
export function SyncBar() {
  const { mode, activeAccount, autoSync, nextSyncAt, syncing, syncAccounts } = useStore();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (mode !== 'cloud' || !activeAccount) return null;

  const left = nextSyncAt ? Math.max(0, Math.ceil((nextSyncAt - now) / 1000)) : null;
  const status = syncing ? 'Syncing trades...'
    : !autoSync ? 'Auto-sync is off'
    : left === null ? 'Auto-sync paused for this account'
    : left === 0 ? 'Checking for new trades...'
    : `Live: next check in ${wait(left)}`;

  const health = tokenHealth(activeAccount);
  const warn = needsReconnect(health);

  return (
    <>
      {warn && (
        <div className="err" role="alert" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <span>
            {health.state === 'soon'
              ? `The API token for this account expires in ${health.days} day${health.days === 1 ? '' : 's'}. Reconnect before then so syncing does not stop.`
              : 'The API token for this account no longer works, so new trades are not syncing. Create a new read-only token and reconnect.'}
          </span>
          <Link to="/settings" className="btn sm pri">Reconnect</Link>
        </div>
      )}
      <div className="g row between" style={{ padding: '10px 16px', borderRadius: 14, gap: 12, flexWrap: 'wrap' }} role="status" aria-live="off">
        <div className="row lbl" style={{ gap: 10 }}>
          <span className="dot" style={{ opacity: syncing ? 1 : .6 }} />
          <span className="num" style={{ color: 'var(--text)' }}>{status}</span>
          {activeAccount.lastSync && <span>- last synced {activeAccount.lastSync}</span>}
        </div>
        <button type="button" className="btn sm" disabled={syncing} onClick={() => void syncAccounts([activeAccount.id])}>Sync now</button>
      </div>
    </>
  );
}
