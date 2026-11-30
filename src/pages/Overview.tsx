import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../data/store';
import type { Account } from '../types';
import { computeStats, bySymbol, byDay } from '../lib/stats';
import { acctNo, dayKey, fmtDay, fmtLong, fmtTime, money, num, reasonLabel } from '../lib/format';
import { Bar, GRAD, PageHeader, Ring, SidePill, Spark, SymbolBadge, StatusBadge, EmptyState, phaseLabel } from '../components/ui';
import { EquityChart } from '../components/EquityChart';
import { MonthCalendar, type CalCell } from '../components/MonthCalendar';
import { TradeCard } from '../components/TradeCard';

// The Shell asks for an account first; remount when it changes so month and chart state never leak between accounts.
export default function Overview() {
  const { activeAccount } = useStore();
  if (!activeAccount) return null;
  return <OverviewBody key={activeAccount.id} account={activeAccount} />;
}

function OverviewBody({ account }: { account: Account }) {
  const { trades } = useStore();
  const stats = useMemo(() => computeStats(trades), [trades]);
  const symbols = useMemo(() => bySymbol(trades), [trades]);
  const maxSym = Math.max(...symbols.map(s => Math.abs(s.net)), 1);
  const latest = trades[0];
  const start = account.initialBalance;
  const days = byDay(trades).length;

  // calendar: month of the most recent trade (display time zone)
  const latestMonth = latest ? dayKey(latest.closeTime).slice(0, 7) : new Date().toISOString().slice(0, 7);
  const [ym, setYm] = useState<string | null>(null);
  const cur = ym ?? latestMonth;
  const [year, month] = [Number(cur.slice(0, 4)), Number(cur.slice(5, 7)) - 1];
  const shift = (d: number) => { const t = new Date(Date.UTC(year, month + d, 1)); setYm(`${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}`); };
  const cells = useMemo(() => {
    const out: Record<string, CalCell> = {};
    for (const g of byDay(trades)) out[g.key] = { label: `${g.net >= 0 ? '+' : '-'}${Math.abs(Math.round(g.net))}`, tone: g.net >= 0 ? 'pos' : 'neg' };
    return out;
  }, [trades]);

  const infinite = !Number.isFinite(stats.profitFactor);
  const kpis = [
    { label: 'Profit factor', value: infinite ? 'No losses' : num(stats.profitFactor), sub: 'Gross win / gross loss', cls: '', spark: stats.equity, color: '#5eead4' },
    { label: 'Expectancy', value: money(stats.expectancy, { sign: true }), sub: 'Per trade', cls: stats.expectancy >= 0 ? 'pos' : 'neg', spark: stats.equity.map((v, i) => (i ? v / i : 0)), color: '#86efac' },
    { label: 'Avg win / loss', value: stats.avgLoss === 0 ? '-' : `${num(stats.payoff)} : 1`, sub: `${money(stats.avgWin)} / ${money(stats.avgLoss)}`, cls: '', spark: [...stats.equity].reverse(), color: '#a78bfa' },
    { label: 'Best trade', value: stats.best ? money(stats.best.net, { sign: true }) : '-', sub: stats.best ? `${stats.best.symbol} ${stats.best.side === 'BUY' ? 'Buy' : 'Sell'}` : '', cls: 'pos', spark: stats.equity, color: '#60a5fa' },
    { label: 'Max drawdown', value: money(-stats.maxDrawdown), sub: start ? `${((stats.maxDrawdown / start) * 100).toFixed(1)}% of start balance` : '', cls: 'neg', spark: stats.equity.map(v => -Math.abs(Math.min(v, 0))), color: '#fb7185' }
  ];

  const last10 = stats.results.slice(-10);
  const targetPct = account.profitTarget !== undefined ? ((account.balance - account.initialBalance) / Math.max(1, account.profitTarget - account.initialBalance)) * 100 : null;
  const ddUsed = account.maxDrawdownBuffer && account.maxDrawdownLeft !== undefined ? Math.max(0, Math.min(100, 100 - (account.maxDrawdownLeft / account.maxDrawdownBuffer) * 100)) : null;

  const dailyUsed = account.dailyLossLimit && account.dailyDrawdownLeft !== undefined
    ? Math.max(0, Math.min(100, 100 - (account.dailyDrawdownLeft / account.dailyLossLimit) * 100)) : null;

  return (
    <>
      <PageHeader eyebrow={latest ? fmtLong(latest.closeTime) : 'No trades yet'} title="Overview">
        <Link to="/trades" className="btn pri">Open trade log</Link>
      </PageHeader>

      <div className="wrap" style={{ gap: 18 }}>
        <section className="g p26" style={{ flex: '2 1 600px', minWidth: 0 }}>
          <div className="wrap between" style={{ gap: 12, alignItems: 'flex-start' }}>
            <div>
              <div className="lbl">Net profit - {account.nickname.includes(acctNo(account)) ? account.nickname : `${account.nickname} (Account ${acctNo(account)})`}</div>
              <div className={`disp num ${stats.net >= 0 ? 'grad' : 'neg'}`} style={{ fontSize: 60, fontWeight: 700, lineHeight: 1.05, marginTop: 4 }}>{money(stats.net, { sign: stats.net > 0 })}</div>
              <div className="row" style={{ gap: 10, marginTop: 8 }}>
                {start > 0 && (
                  <span className={`badge ${stats.net >= 0 ? 'b-passed' : 'b-failed'}`}>
                    {stats.net >= 0 ? '▲' : '▼'} {Math.abs((stats.net / start) * 100).toFixed(1)}% of {money(start, { decimals: 0 })}
                  </span>
                )}
                <span className="lbl">{stats.count} trades - {days} trading day{days === 1 ? '' : 's'}</span>
              </div>
            </div>
          </div>
          {stats.count === 0 && (
            <div className="col" style={{ gap: 10, marginTop: 24, padding: 20, borderRadius: 14, border: '1px dashed rgba(255,255,255,.18)', background: 'rgba(255,255,255,.02)' }}>
              <div className="disp" style={{ fontWeight: 600, fontSize: 16 }}>No trades have reached Orbit for this account yet</div>
              <div className="lbl" style={{ lineHeight: 1.6, fontSize: 13 }}>
                Trades come from the Match-Trader API. Open <b style={{ color: 'var(--text)' }}>Settings</b> and press <b style={{ color: 'var(--text)' }}>Sync</b> on this account. If it still shows nothing, the account may have no closed trades yet.
              </div>
            </div>
          )}
          <EquityChart
            equity={stats.equity}
            tipIndex={stats.count}
            tipTitle={latest ? `Trade ${stats.count} - ${latest.symbol} ${latest.side === 'BUY' ? 'Buy' : 'Sell'}` : ''}
            tipValue={latest ? money(latest.net, { sign: true }) : ''}
          />
        </section>

        <section className="g p22 col" style={{ flex: '1 1 330px', minWidth: 0, gap: 18 }}>
          <div className="row between"><div className="disp h2">Account health</div><span className="badge b-active">{phaseLabel(account)}</span></div>
          <StatusBadge account={account} />
          <div className="col" style={{ gap: 16 }}>
            {targetPct !== null && account.profitTarget !== undefined && (
              <Ring label="Profit target" big={`${Math.min(100, Math.max(0, Math.round(targetPct)))}%`} pct={targetPct} sub={`${money(account.profitTarget, { decimals: 0 })} target`} from="#2dd4bf" to="#4ade80" />
            )}
            <Ring label="Win rate" big={`${Math.round(stats.winRate)}%`} pct={stats.winRate} sub={`${stats.wins} of ${stats.count} trades won`} from="#60a5fa" to="#a78bfa" />
            {dailyUsed !== null && (
              <Ring label="Daily loss used" big={`${Math.round(dailyUsed)}%`} pct={dailyUsed} sub={`${money(account.dailyDrawdownLeft ?? 0)} left today of ${money(account.dailyLossLimit ?? 0, { decimals: 0 })}`} from="#fbbf24" to="#fb7185" />
            )}
            {ddUsed !== null && (
              <Ring label="Drawdown used" big={`${Math.round(ddUsed)}%`} pct={ddUsed} sub={`${money(account.maxDrawdownLeft ?? 0)} buffer left`} from="#fbbf24" to="#fb7185" />
            )}
            {(dailyUsed !== null || (ddUsed !== null && account.ruleMaxPct)) && (
              <div className="lbl" style={{ fontSize: 12, lineHeight: 1.5 }}>Estimated from closed trades. Your firm may count open trades and reset at a different time, so check its dashboard for the official figure.</div>
            )}
          </div>
        </section>
      </div>

      <section className="grid-auto" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))' }} aria-label="Key numbers">
        {kpis.map(k => (
          <div key={k.label} className="g" style={{ padding: '18px 18px 12px', borderRadius: 18 }}>
            <div className="lbl">{k.label}</div>
            <div className={`disp num ${k.cls}`} style={{ fontSize: 28, fontWeight: 700, margin: '6px 0 0' }}>{k.value}</div>
            <div className="lbl" style={{ marginBottom: 6 }}>{k.sub}</div>
            <Spark values={k.spark} color={k.color} />
          </div>
        ))}
      </section>

      <div className="wrap" style={{ gap: 18 }}>
        <section className="g p22" style={{ flex: '1 1 340px', minWidth: 0 }}>
          <MonthCalendar year={year} month={month} cells={cells} onMonth={shift} />
        </section>

        <div className="col" style={{ flex: '1 1 340px', minWidth: 0, gap: 18 }}>
          <section className="g p22">
            <div className="row between"><div className="disp h2">Last {last10.length} trades</div><div className="lbl">{last10.filter(Boolean).length} wins, {last10.filter(x => !x).length} losses</div></div>
            <div className="wrap" style={{ gap: 8, marginTop: 16 }}>
              {last10.length === 0 && <span className="lbl">No trades yet.</span>}
              {last10.map((w, i) => <span key={i} className={`streak-dot ${w ? 'w' : 'l'}`} title={w ? 'Win' : 'Loss'}>{w ? '+' : '-'}</span>)}
            </div>
            {stats.streak.kind !== 'none' && <div className="lbl" style={{ marginTop: 14 }}>Current streak: <b style={{ color: stats.streak.kind === 'win' ? '#86efac' : '#fda4af' }}>{stats.streak.length} {stats.streak.kind === 'win' ? 'win' : 'loss'}{stats.streak.length === 1 ? '' : stats.streak.kind === 'win' ? 's' : 'es'}</b></div>}
          </section>
          <section className="g p22 col" style={{ gap: 16 }}>
            <div className="disp h2">Profit by symbol</div>
            {symbols.length === 0 && <div className="lbl">No trades yet.</div>}
            {symbols.map(s => (
              <div key={s.key}>
                <div className="row between" style={{ fontSize: 13, marginBottom: 7 }}>
                  <span style={{ fontWeight: 600 }}>{s.key} <span className="lbl">{s.count} trade{s.count === 1 ? '' : 's'}</span></span>
                  <span className={`num ${s.net >= 0 ? 'pos' : 'neg'}`} style={{ fontWeight: 700 }}>{money(s.net, { sign: true })}</span>
                </div>
                <Bar pct={(Math.abs(s.net) / maxSym) * 100} gradient={s.net >= 0 ? GRAD.green : GRAD.rose} />
              </div>
            ))}
          </section>
        </div>
      </div>

      <section className="g" style={{ padding: '6px 0 8px', overflow: 'hidden' }}>
        <div className="row between" style={{ padding: '18px 22px 8px' }}><div className="disp h2">Recent trades</div><Link to="/trades" className="link">View all</Link></div>
        {trades.length === 0 ? <EmptyState title="No trades on this account yet" text="Trades appear here after you sync this account in Settings." /> : (<>
          <div className="only-phone">{trades.slice(0, 6).map(t => <TradeCard key={`${t.accountId}:${t.id}`} t={t} />)}</div>
          <div className="scroll-x only-desktop">
            <table style={{ minWidth: 560 }}>
              <thead><tr><th>Symbol</th><th>Closed (IST)</th><th>Volume</th><th>Result</th><th style={{ textAlign: 'right' }}>Net P/L</th></tr></thead>
              <tbody>
                {trades.slice(0, 6).map(t => (
                  <tr key={`${t.accountId}:${t.id}`}>
                    <td><Link to={`/trades/${t.accountId}/${t.id}`} className="row" style={{ gap: 12, textDecoration: 'none' }}><SymbolBadge symbol={t.symbol} /><div><div style={{ fontWeight: 600 }}>{t.symbol}</div><SidePill side={t.side} /></div></Link></td>
                    <td className="num">{fmtDay(t.closeTime)} {fmtTime(t.closeTime)}</td><td className="num">{t.volume}</td><td>{reasonLabel[t.reason]}</td>
                    <td className={`num ${t.net >= 0 ? 'pos' : 'neg'}`} style={{ textAlign: 'right', fontWeight: 700, fontSize: 14 }}>{money(t.net, { sign: true })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>)}
      </section>
    </>
  );
}
