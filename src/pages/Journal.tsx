import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../data/store';
import type { JournalDay } from '../types';
import { byDay, computeStats } from '../lib/stats';
import { dayKey, fmtLong, fmtTime, money } from '../lib/format';
import { PageHeader, SidePill } from '../components/ui';
import { MonthCalendar, type CalCell } from '../components/MonthCalendar';
import { TradeCard } from '../components/TradeCard';

const RULES = [
  'Every trade had a stop loss before entry',
  'Stayed inside the daily loss limit',
  'Stayed inside my max trades for the day',
  'Paused after a loss before the next trade'
];

const empty = (date: string, accountId: string): JournalDay => ({ accountId, date, plan: '', review: '', improve: '', mood: null, maxLoss: '', maxTrades: '', rules: RULES.map(() => false) });
const hasContent = (d: JournalDay) => !!(d.plan || d.review || d.improve || d.mood || d.maxLoss || d.maxTrades || d.rules.some(Boolean));

// remount when the account changes, so dates and drafts never leak from one account to another
export default function Journal() {
  const { activeAccount } = useStore();
  return <JournalBody key={activeAccount?.id ?? 'none'} />;
}

function JournalBody() {
  const { trades, days, saveDay, activeAccount } = useStore();
  const accountId = activeAccount?.id ?? '';
  const byDate = useMemo(() => new Map(days.map(d => [d.date, d])), [days]);
  const dayStats = useMemo(() => new Map(byDay(trades).map(g => [g.key, g])), [trades]);
  const latest = trades[0] ? dayKey(trades[0].closeTime) : new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(latest);
  const [ym, setYm] = useState<string | null>(null);
  const [draft, setDraft] = useState<JournalDay>(() => byDate.get(date) ?? empty(date, accountId));
  const [saved, setSaved] = useState(true);

  useEffect(() => { setDraft(byDate.get(date) ?? empty(date, accountId)); setSaved(true); }, [date]); // eslint-disable-line react-hooks/exhaustive-deps

  const cur = ym ?? date.slice(0, 7);
  const [year, month] = [Number(cur.slice(0, 4)), Number(cur.slice(5, 7)) - 1];
  const shift = (d: number) => { const t = new Date(Date.UTC(year, month + d, 1)); setYm(`${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}`); };
  const cells = useMemo(() => {
    const out: Record<string, CalCell> = {};
    for (const k of dayStats.keys()) out[k] = { tone: 'trade' };
    for (const d of days) if (hasContent(d)) out[d.date] = { tone: 'mark' };
    return out;
  }, [dayStats, days]);

  const commit = (next: JournalDay) => { setDraft(next); setSaved(false); void saveDay(next).then(() => setSaved(true)); };
  const edit = (patch: Partial<JournalDay>) => { setDraft({ ...draft, ...patch }); setSaved(false); };

  const dayTrades = trades.filter(t => dayKey(t.closeTime) === date);
  const s = computeStats(dayTrades);
  const maxTrades = Number(draft.maxTrades);
  const overTrades = maxTrades > 0 && s.count > maxTrades;

  // week of the selected date (Monday to Sunday)
  const wk = useMemo(() => {
    const d = new Date(`${date}T00:00:00Z`);
    const mon = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 864e5);
    const keys = Array.from({ length: 7 }, (_, i) => new Date(mon.getTime() + i * 864e5).toISOString().slice(0, 10));
    const ts = trades.filter(t => keys.includes(dayKey(t.closeTime)));
    return { from: keys[0], stats: computeStats(ts) };
  }, [date, trades]);

  return (
    <>
      <PageHeader eyebrow="Plan the day, review it, keep what you learned" title="Daily journal" />

      <div className="wrap" style={{ gap: 18, alignItems: 'flex-start' }}>
        <aside className="col" style={{ flex: '0 1 320px', minWidth: 260, gap: 18 }}>
          <section className="g p22">
            <MonthCalendar year={year} month={month} cells={cells} selected={date} onSelect={setDate} onMonth={shift} />
            <div className="lbl wrap" style={{ marginTop: 14, gap: 14 }}>
              <span><span className="dot" style={{ width: 9, height: 9, background: '#2dd4bf', boxShadow: '0 0 8px #2dd4bf' }} /> Has entry</span>
              <span><span className="dot" style={{ width: 9, height: 9, background: 'transparent', boxShadow: 'none', border: '1.5px dashed #9aa6b8' }} /> Traded, no entry</span>
            </div>
          </section>
          <section className="g p22 col" style={{ gap: 10 }}>
            <div className="disp" style={{ fontWeight: 600, fontSize: 17 }}>This week</div>
            <div className="lbl" style={{ lineHeight: 1.55, fontSize: 13 }}>Week of {wk.from}: {wk.stats.count} trades, <b className={wk.stats.net >= 0 ? 'pos' : 'neg'}>{money(wk.stats.net, { sign: true })}</b>{wk.stats.count ? `, ${Math.round(wk.stats.winRate)}% win rate` : ''}.</div>
          </section>
        </aside>

        <div className="col" style={{ flex: '1 1 520px', minWidth: 0, gap: 18 }}>
          <section className="g p22 wrap between" style={{ gap: 22, alignItems: 'center' }}>
            <div>
              <div className="disp" style={{ fontSize: 24, fontWeight: 700 }}>{fmtLong(`${date}T12:00:00Z`)}</div>
              <div className="lbl row" style={{ marginTop: 6, gap: 8 }}><span className="dot" style={{ opacity: saved ? 1 : .35 }} />{saved ? 'Saved' : 'Saving...'}</div>
            </div>
            <div className="wrap" style={{ gap: 30 }}>
              <div><div className="lbl">Net P/L</div><div className={`disp num ${s.net >= 0 ? 'grad' : 'neg'}`} style={{ fontSize: 28, fontWeight: 700 }}>{money(s.net, { sign: true })}</div></div>
              <div><div className="lbl">Trades</div><div className="disp num" style={{ fontSize: 28, fontWeight: 700 }}>{s.count}</div></div>
              <div><div className="lbl">Win rate</div><div className="disp num" style={{ fontSize: 28, fontWeight: 700 }}>{s.count ? `${Math.round(s.winRate)}%` : '-'}</div></div>
            </div>
          </section>

          <section className="g p22 col" style={{ gap: 14 }}>
            <div className="disp h2">Before the session: plan</div>
            <div className="fld"><label className="lbl" htmlFor="bias">Market bias and key levels</label>
              <textarea id="bias" rows={3} value={draft.plan} onChange={e => edit({ plan: e.target.value })} onBlur={() => commit(draft)} /></div>
            <div className="wrap" style={{ gap: 14 }}>
              <div className="fld" style={{ flex: '1 1 200px' }}><label className="lbl" htmlFor="mx">Max loss for the day</label><input id="mx" value={draft.maxLoss} onChange={e => edit({ maxLoss: e.target.value })} onBlur={() => commit(draft)} placeholder="$150" /></div>
              <div className="fld" style={{ flex: '1 1 200px' }}><label className="lbl" htmlFor="mt">Max trades</label><input id="mt" inputMode="numeric" value={draft.maxTrades} onChange={e => edit({ maxTrades: e.target.value })} onBlur={() => commit(draft)} placeholder="6" /></div>
            </div>
          </section>

          <section className="g p22">
            <div className="disp h2" style={{ marginBottom: 12 }}>Rules check</div>
            {RULES.map((r, i) => {
              const on = !!draft.rules[i];
              return (
                <button key={r} type="button" className="chk" role="checkbox" aria-checked={on} onClick={() => { const rules = RULES.map((_, j) => (j === i ? !on : !!draft.rules[j])); commit({ ...draft, rules }); }}>
                  <span className={`box ${on ? 'on' : ''}`}>{on ? '✓' : ''}</span><span>{r}</span>
                  {i === 2 && maxTrades > 0 && <span className="lbl" style={{ marginLeft: 'auto', color: overTrades ? '#fda4af' : undefined }}>{s.count} taken of {maxTrades}</span>}
                </button>
              );
            })}
          </section>

          <section className="g p22 col" style={{ gap: 14 }}>
            <div className="disp h2">After the session: review</div>
            <div className="fld"><label className="lbl" htmlFor="well">What went well?</label><textarea id="well" rows={2} value={draft.review} onChange={e => edit({ review: e.target.value })} onBlur={() => commit(draft)} /></div>
            <div className="fld"><label className="lbl" htmlFor="imp">What to do better?</label><textarea id="imp" rows={2} value={draft.improve} onChange={e => edit({ improve: e.target.value })} onBlur={() => commit(draft)} /></div>
            <div>
              <div className="lbl" style={{ marginBottom: 8 }} id="mood">Overall mood today (1 calm, 5 stressed)</div>
              <div className="row" style={{ gap: 8 }} role="group" aria-labelledby="mood">
                {[1, 2, 3, 4, 5].map(n => <button key={n} type="button" className={`rate ${draft.mood === n ? 'on' : ''}`} aria-pressed={draft.mood === n} onClick={() => commit({ ...draft, mood: draft.mood === n ? null : n })}>{n}</button>)}
              </div>
            </div>
          </section>

          <section className="g" style={{ padding: '6px 0 8px', overflow: 'hidden' }}>
            <div className="row between" style={{ padding: '18px 22px 8px' }}><div className="disp h2">Trades this day</div><Link to="/trades" className="link">Open in trade log</Link></div>
            {dayTrades.length === 0 ? <div className="empty">No trades on this day.</div> : (<>
              <div className="only-phone">{dayTrades.map(t => <TradeCard key={`${t.accountId}:${t.id}`} t={t} />)}</div>
              <div className="scroll-x only-desktop"><table style={{ minWidth: 480 }}><tbody>
                {dayTrades.map(t => (
                  <tr key={`${t.accountId}:${t.id}`}>
                    <td className="num lbl" style={{ paddingLeft: 22 }}>{fmtTime(t.closeTime)}</td>
                    <td><Link to={`/trades/${t.accountId}/${t.id}`} style={{ textDecoration: 'none', fontWeight: 600 }}>{t.symbol}</Link> <SidePill side={t.side} /></td>
                    <td className="lbl">{t.tags.join(', ')}</td>
                    <td className={`num ${t.net >= 0 ? 'pos' : 'neg'}`} style={{ textAlign: 'right', paddingRight: 22, fontWeight: 700 }}>{money(t.net, { sign: true })}</td>
                  </tr>
                ))}
              </tbody></table></div>
            </>)}
          </section>
        </div>
      </div>
    </>
  );
}
