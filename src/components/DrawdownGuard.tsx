import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../data/store';
import { computeDrawdown, DEFAULTS, type Zone } from '../lib/drawdown';
import { money, TZ } from '../lib/format';
import type { Account, Trade } from '../types';

const TITLE: Record<Zone, string> = { safe: '● Safe zone', caution: '▲ Caution', danger: '■ Danger: close to breach', breached: '✕ Limit breached: stop trading' };
const hm = (at: number, tz: string) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at);
const ago = (iso?: string) => {
  if (!iso) return null;
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return { minutes: m, text: m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} days ago` };
};

/** The headline "how much can I still lose" card at the top of Overview. */
export function DrawdownGuard({ account, trades }: { account: Account; trades: Trade[] }) {
  const { mode, updateAccount } = useStore();
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick(n => n + 1), 30_000); return () => clearInterval(id); }, []);
  const [edit, setEdit] = useState<string | null>(null);
  const d = computeDrawdown(account, trades);

  if (!d) {
    return (
      <section className="g p22 guard row between" style={{ gap: 12, flexWrap: 'wrap' }} aria-label="Drawdown guard">
        <div><div className="disp h2">Drawdown guard is off</div><div className="lbl" style={{ marginTop: 6 }}>Add this challenge's daily and max drawdown rules to see how much room you have before a breach.</div></div>
        <Link to="/settings" className="btn pri">Set drawdown rules</Link>
      </section>
    );
  }

  const failed = account.status === 'failed';
  const limit = d.binding === 'daily' ? d.daily! : d.max!;
  const left = d.next - Date.now();
  const synced = ago(account.lastSyncAt);
  const used = d.daily ? Math.round(((d.dayStart - d.equity) / d.daily.amount) * 100) : null;
  const save = () => {
    const v = Number((edit ?? '').replace(/[, $]/g, ''));
    if (Number.isFinite(v) && v > 0) void updateAccount(account.id, { dayStartValue: v, dayStartAt: new Date().toISOString() });
    setEdit(null);
  };

  return (
    <section className={`g guard z-${d.zone}`} aria-label="Drawdown guard">
      <div className="guard-head">
        <b className="guard-zone" role="status">{failed ? '✕ Account failed' : TITLE[d.zone]}</b>
        <span>Resets in <b className="num">{Math.floor(left / 3600000)}h {String(Math.floor((left % 3600000) / 60000)).padStart(2, '0')}m</b> · {hm(d.next, account.ruleResetTz ?? DEFAULTS.resetTz)} {account.ruleResetTz === 'Asia/Kolkata' ? 'IST' : `in ${(account.ruleResetTz ?? DEFAULTS.resetTz).split('/').pop()!.replace('_', ' ')}`} = {hm(d.next, TZ)} IST</span>
      </div>

      <div className="guard-body">
        <div style={{ flex: '1 1 250px', minWidth: 0 }}>
          <div className="eyebrow">{d.binding === 'daily' ? 'You can still lose today' : 'You can still lose in total'}</div>
          <div className="guard-amount disp num">{money(d.available)}</div>
          <div className="lbl guard-note">
            {failed ? 'This account is marked as failed.' : <>of {money(limit.amount)} {d.binding === 'daily' ? 'allowed today' : 'max drawdown'}.{d.binding === 'daily' && d.max ? ` Max drawdown leaves ${money(d.max.room)}.` : ''}{d.binding === 'max' && d.daily ? ' Your max drawdown is now the closer limit.' : ''}</>}
          </div>
        </div>
        <div style={{ flex: '2 1 300px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 18, justifyContent: 'center' }}>
          <div className="gauge" role="img" aria-label={`${Math.round(d.leftPct)}% of the limit left`}>
            <div className="gauge-bar">
              <i style={{ flexBasis: `${account.ruleDangerPct ?? DEFAULTS.danger}%` }} className="gz-d" />
              <i style={{ flexBasis: `${Math.max(0, (account.ruleCautionPct ?? DEFAULTS.caution) - (account.ruleDangerPct ?? DEFAULTS.danger))}%` }} className="gz-c" />
              <i style={{ flex: 1 }} className="gz-s" />
            </div>
            <span className="gauge-mark" style={{ left: `${d.leftPct}%` }} />
            <div className="row between lbl" style={{ marginTop: 8 }}><span>Breach</span><span>{Math.round(d.leftPct)}% left</span><span>Full limit</span></div>
          </div>
          {d.max && d.daily && (
            <div>
              <div className="row between lbl" style={{ marginBottom: 6 }}><span>Max drawdown room (whole account)</span><b className="num" style={{ color: 'var(--text)' }}>{money(d.max.room)}</b></div>
              <div className="bar-track"><div className="bar-fill" style={{ width: `${d.max.leftPct}%`, background: 'var(--c1)' }} /></div>
            </div>
          )}
        </div>
      </div>

      <div className="guard-cells">
        <div><span>Breach if equity hits</span><b className="num">{money(limit.floor)}</b></div>
        <div>
          <span>Day started at{d.dayStartManual ? ' (yours)' : ''}</span>
          {edit === null ? (
            <b className="num">{money(d.dayStart)} <button type="button" className="guard-link" onClick={() => setEdit(String(Math.round(d.dayStart * 100) / 100))}>Change</button></b>
          ) : (
            <form className="row" style={{ gap: 6 }} onSubmit={e => { e.preventDefault(); save(); }}>
              <input aria-label="Day-start value from your firm's dashboard" autoFocus inputMode="decimal" value={edit} onChange={e => setEdit(e.target.value)} />
              <button type="submit" className="btn sm pri">Save</button>
            </form>
          )}
        </div>
        <div><span>Today, closed trades</span><b className={`num ${d.todayNet < 0 ? 'neg' : d.todayNet > 0 ? 'pos' : ''}`}>{money(d.todayNet, { sign: d.todayNet > 0 })}</b></div>
        {used !== null && <div><span>Daily limit used</span><b className="num">{Math.max(0, used)}%</b></div>}
        {d.floating && <div><span>Open loss / limit</span><b className={`num ${d.floating.loss >= d.floating.limit ? 'neg' : ''}`}>{d.liveEquity ? money(d.floating.loss) : '?'} / {money(d.floating.limit)}</b></div>}
      </div>

      <div className="guard-foot lbl">
        <span>
          <b>{d.liveEquity ? 'Estimate.' : 'Estimate from closed trades only.'}</b>{' '}
          {d.liveEquity ? `Equity ${money(d.equity)} as of the last sync${synced ? `, ${synced.text}` : ''}.` : 'Open positions are not counted, so your real room can be smaller.'}
          {mode === 'cloud' && synced && synced.minutes > 5 ? ' Sync before relying on it.' : ''} Check your firm's dashboard before a big trade.
        </span>
        <Link to="/settings" className="link">Edit rules</Link>
      </div>
    </section>
  );
}
