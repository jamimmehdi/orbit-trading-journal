import { useMemo, useState } from 'react';
import { useStore } from '../data/store';
import type { Trade } from '../types';
import {
  byEntryHour, byReason, bySide, bySymbol, computeStats, distribution, groupBy, holdTimes, insights, type Group
} from '../lib/stats';
import { money, num, reasonLabel, secondsToText, weekdayOf } from '../lib/format';
import { Bar, EmptyState, GRAD, PageHeader } from '../components/ui';

const TABS = ['Overview', 'Time', 'Risk', 'Symbols and setups', 'Behaviour'] as const;
type Tab = (typeof TABS)[number];
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function VBars({ items, height = 190 }: { items: { label: string; sub?: string; value: number; text: string }[]; height?: number }) {
  const max = Math.max(...items.map(i => Math.abs(i.value)), 1);
  return (
    <div>
      <div className="row" style={{ alignItems: 'flex-end', gap: 14, height, borderBottom: '1px solid rgba(255,255,255,.1)', padding: '0 6px' }}>
        {items.map(i => (
          <div key={i.label} className="col" style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%', gap: 6 }}>
            <span className={`num ${i.value >= 0 ? 'pos' : 'neg'}`} style={{ fontSize: 12, fontWeight: 700 }}>{i.text}</span>
            <div style={{ width: '58%', minWidth: 22, height: Math.max(3, (Math.abs(i.value) / max) * (height - 40)), borderRadius: '10px 10px 0 0', background: i.value >= 0 ? 'linear-gradient(180deg,#4ade80,#2dd4bf)' : 'linear-gradient(180deg,#fb7185,#f97316)', boxShadow: '0 0 22px rgba(45,212,191,.25)' }} />
          </div>
        ))}
      </div>
      <div className="row" style={{ gap: 14, padding: '8px 6px 0' }}>
        {items.map(i => <div key={i.label} className="lbl" style={{ flex: 1, textAlign: 'center', fontSize: 11 }}>{i.label}{i.sub && <><br />{i.sub}</>}</div>)}
      </div>
    </div>
  );
}

function HBars({ rows }: { rows: { label: string; sub?: string; net: number; text: string }[] }) {
  const max = Math.max(...rows.map(r => Math.abs(r.net)), 1);
  return (
    <div className="col" style={{ gap: 18 }}>
      {rows.map(r => (
        <div key={r.label}>
          <div className="row between" style={{ fontSize: 13, marginBottom: 7 }}><span style={{ fontWeight: 600 }}>{r.label} {r.sub && <span className="lbl">{r.sub}</span>}</span><span className={`num ${r.net >= 0 ? 'pos' : 'neg'}`} style={{ fontWeight: 700 }}>{r.text}</span></div>
          <Bar pct={(Math.abs(r.net) / max) * 100} gradient={r.net >= 0 ? GRAD.green : GRAD.rose} />
        </div>
      ))}
    </div>
  );
}

const pl = (n: number) => money(n, { sign: true });
const rowsOf = (g: Group[], label: (k: string) => string) => g.map(x => ({ label: label(x.key), sub: `${x.count} trade${x.count === 1 ? '' : 's'}`, net: x.net, text: pl(x.net) }));

function Card({ title, sub, children, grow = '1 1 420px' }: { title: string; sub?: string; children: React.ReactNode; grow?: string }) {
  return <section className="g p22" style={{ flex: grow, minWidth: 0 }}><div className="disp h2" style={{ marginBottom: 4 }}>{title}</div>{sub && <div className="lbl" style={{ marginBottom: 16 }}>{sub}</div>}{children}</section>;
}

function GroupTable({ rows }: { rows: { name: string; count: number; win: number; net: number }[] }) {
  return (
    <table><thead><tr><th style={{ padding: '8px 0' }}>Name</th><th style={{ textAlign: 'right' }}>Trades</th><th style={{ textAlign: 'right' }}>Win rate</th><th style={{ textAlign: 'right' }}>Net P/L</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.name}><td style={{ padding: '12px 0', fontWeight: 600 }}>{r.name}</td><td className="num" style={{ textAlign: 'right' }}>{r.count}</td><td className="num" style={{ textAlign: 'right' }}>{Math.round((r.win / r.count) * 100)}%</td><td className={`num ${r.net >= 0 ? 'pos' : 'neg'}`} style={{ textAlign: 'right', fontWeight: 700 }}>{pl(r.net)}</td></tr>)}</tbody></table>
  );
}

export default function Analytics() {
  const { trades } = useStore();
  const [tab, setTab] = useState<Tab>('Overview');
  const stats = useMemo(() => computeStats(trades), [trades]);
  const hold = useMemo(() => holdTimes(trades), [trades]);
  const dist = useMemo(() => distribution(trades), [trades]);
  const tips = useMemo(() => insights(trades), [trades]);
  const maxDist = Math.max(...dist.map(d => d.count), 1);

  const hours = byEntryHour(trades).map(g => ({ label: `${String(g.key).padStart(2, '0')}:00`, sub: `${g.count} trade${g.count === 1 ? '' : 's'}`, value: g.net, text: pl(g.net) }));
  const weekdays = WD.map((w, i) => { const g = trades.filter(t => weekdayOf(t.closeTime) === i); const net = g.reduce((s, t) => s + t.net, 0); return { label: w, sub: `${g.length}`, value: net, text: g.length ? pl(net) : '' }; });
  const tagGroups = useMemo(() => {
    const m = new Map<string, Trade[]>();
    for (const t of trades) for (const tg of t.tags) m.set(tg, [...(m.get(tg) ?? []), t]);
    return [...m.entries()].map(([name, ts]) => ({ name, count: ts.length, win: ts.filter(t => t.net > 0).length, net: ts.reduce((s, t) => s + t.net, 0) })).sort((a, b) => b.net - a.net);
  }, [trades]);
  const symGroups = bySymbol(trades).map(g => ({ name: g.key, count: g.count, win: g.wins, net: g.net }));
  const sideGroups = bySide(trades).map(g => ({ name: g.key === 'BUY' ? 'Buy' : 'Sell', count: g.count, win: g.wins, net: g.net }));
  const mistakes = groupBy(trades.filter(t => t.mistake), t => t.mistake!).sort((a, b) => a.net - b.net);
  const plan = groupBy(trades.filter(t => t.followedPlan), t => t.followedPlan!);
  const mood = groupBy(trades.filter(t => t.emotion), t => String(t.emotion)).sort((a, b) => Number(a.key) - Number(b.key));
  const rr = trades.map(t => {
    const risk = t.sl !== null ? Math.abs(t.openPrice - t.sl) : 0;
    const ok = risk > 0 && t.tp !== null && (t.side === 'BUY' ? t.sl! < t.openPrice : t.sl! > t.openPrice);
    return ok ? Math.abs(t.tp! - t.openPrice) / risk : null;
  }).filter((x): x is number => x !== null);
  const avgRR = rr.length ? rr.reduce((s, x) => s + x, 0) / rr.length : null;
  const biggestLoss = stats.worst && stats.worst.net < 0 ? stats.worst.net : 0;

  const days = new Set(trades.map(t => t.closeTime.slice(0, 10))).size;
  const enough = trades.length >= 3;

  return (
    <>
      <PageHeader eyebrow={`${stats.count} trades - times in IST`} title="Analytics" />
      <div className="wrap" style={{ borderBottom: '1px solid rgba(255,255,255,.1)' }} role="tablist" aria-label="Analytics sections">
        {TABS.map(t => <button key={t} type="button" role="tab" aria-selected={tab === t} className={`tab ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)}>{t}</button>)}
      </div>

      {!enough && <div className="g"><EmptyState title="Not enough trades yet" text="Analytics unlock after a few closed trades on this account." /></div>}

      {enough && (
        <section className="g p22" style={{ padding: '22px 24px', borderColor: 'rgba(45,212,191,.4)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,.07),0 0 40px rgba(45,212,191,.12),0 18px 50px rgba(0,0,0,.4)' }}>
          <div className="row" style={{ gap: 10, marginBottom: 12 }}><span className="dot" style={{ background: '#2dd4bf', boxShadow: '0 0 12px #2dd4bf' }} /><div className="disp h2">Insights from your trades</div></div>
          <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))', gap: '12px 28px' }}>
            {tips.map(t => <li key={t} style={{ display: 'flex', gap: 12, fontSize: 14, lineHeight: 1.5 }}><span style={{ color: '#2dd4bf' }} aria-hidden="true">&#9679;</span><span>{t}</span></li>)}
          </ul>
        </section>
      )}

      {enough && tab === 'Overview' && (
        <div className="wrap" style={{ gap: 18 }}>
          <Card title="Result distribution" sub="Number of trades by P/L size">
            <div className="row" style={{ alignItems: 'flex-end', gap: 10, height: 180, borderBottom: '1px solid rgba(255,255,255,.1)' }}>
              {dist.map(d => <div key={d.label} className="col" style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%', gap: 6 }}><span className="num" style={{ fontSize: 12, fontWeight: 700 }}>{d.count}</span><div style={{ width: '62%', minWidth: 24, height: Math.max(3, (d.count / maxDist) * 120), borderRadius: '8px 8px 0 0', background: d.win ? 'linear-gradient(180deg,#4ade80,#2dd4bf)' : 'linear-gradient(180deg,#fb7185,#f97316)' }} /></div>)}
            </div>
            <div className="row" style={{ gap: 10, paddingTop: 8 }}>{dist.map(d => <div key={d.label} className="lbl" style={{ flex: 1, textAlign: 'center', fontSize: 11 }}>{d.label}</div>)}</div>
          </Card>
          <Card title="Headline numbers" sub="For this account">
            <div className="kv"><span>Net profit</span><span className={`num ${stats.net >= 0 ? 'pos' : 'neg'}`}>{pl(stats.net)}</span></div>
            <div className="kv"><span>Win rate</span><span className="num">{Math.round(stats.winRate)}% ({stats.wins}W / {stats.losses}L)</span></div>
            <div className="kv"><span>Profit factor</span><span className="num">{Number.isFinite(stats.profitFactor) ? num(stats.profitFactor) : 'No losses'}</span></div>
            <div className="kv"><span>Expectancy per trade</span><span className="num">{pl(stats.expectancy)}</span></div>
            <div className="kv"><span>Average win / loss</span><span className="num">{money(stats.avgWin)} / {money(stats.avgLoss)}</span></div>
            <div className="kv" style={{ borderBottom: 0 }}><span>Max drawdown (closed trades)</span><span className="num neg">{money(-stats.maxDrawdown)}</span></div>
          </Card>
        </div>
      )}

      {enough && tab === 'Time' && (
        <div className="wrap" style={{ gap: 18 }}>
          <Card title="Profit by entry hour" sub="Net P/L of trades opened in each hour (IST)"><VBars items={hours} /></Card>
          <Card title="Profit by weekday" sub={days < 2 ? 'Only one trading day so far - this fills in as you trade' : 'Net P/L by the day trades closed'}><VBars items={weekdays} height={170} /></Card>
        </div>
      )}

      {enough && tab === 'Risk' && (
        <div className="wrap" style={{ gap: 18 }}>
          <Card title="Risk and reward" sub="How big your wins are compared with your losses">
            <div className="kv"><span>Payoff ratio (avg win / avg loss)</span><span className="num">{stats.avgLoss ? `${num(stats.payoff)} : 1` : '-'}</span></div>
            <div className="kv"><span>Planned reward to risk (average)</span><span className="num">{avgRR !== null ? `${avgRR.toFixed(1)} : 1` : 'Needs stop and target on trades'}</span></div>
            <div className="kv"><span>Biggest loss</span><span className="num neg">{biggestLoss ? money(biggestLoss) : '-'}</span></div>
            <div className="kv"><span>Average position size</span><span className="num">{(stats.volume / Math.max(1, stats.count)).toFixed(2)} lots</span></div>
            <div className="kv" style={{ borderBottom: 0 }}><span>Max drawdown (closed trades)</span><span className="num neg">{money(-stats.maxDrawdown)}</span></div>
          </Card>
          <Card title="Trades sized by outcome" sub="Position size of winners against losers">
            {(['win', 'loss'] as const).map(k => {
              const g = trades.filter(t => (k === 'win' ? t.net > 0 : t.net < 0));
              const avg = g.length ? g.reduce((s, t) => s + t.volume, 0) / g.length : 0;
              const max = Math.max(...trades.map(t => t.volume), 1);
              return <div key={k} style={{ marginBottom: 18 }}><div className="row between" style={{ fontSize: 13, marginBottom: 7 }}><span>{k === 'win' ? 'Winners' : 'Losers'} ({g.length})</span><span className="num">{avg.toFixed(2)} lots</span></div><Bar pct={(avg / max) * 100} gradient={k === 'win' ? GRAD.green : GRAD.rose} /></div>;
            })}
            <div className="lbl" style={{ lineHeight: 1.55 }}>If losers are much bigger than winners, you may be sizing up when you are wrong.</div>
          </Card>
        </div>
      )}

      {enough && tab === 'Symbols and setups' && (
        <div className="wrap" style={{ gap: 18 }}>
          <Card title="By symbol"><GroupTable rows={symGroups} /></Card>
          <Card title="Buy against sell"><GroupTable rows={sideGroups} /></Card>
          <Card title="By tag or setup" sub="Tag trades on the trade screen to build this table" grow="1 1 100%">
            {tagGroups.length ? <GroupTable rows={tagGroups} /> : <div className="lbl">No tags yet.</div>}
          </Card>
        </div>
      )}

      {enough && tab === 'Behaviour' && (
        <>
          <div className="wrap" style={{ gap: 18 }}>
            <Card title="How long you hold trades" sub="Average time open, winners against losers">
              {[{ k: 'Winners', n: hold.winCount, s: hold.winners, g: 'linear-gradient(90deg,#2dd4bf,#4ade80)', c: 'pos' }, { k: 'Losers', n: hold.lossCount, s: hold.losers, g: 'linear-gradient(90deg,#fb7185,#f97316)', c: 'neg' }].map(r => {
                const max = Math.max(hold.winners, hold.losers, 1);
                return <div key={r.k} style={{ marginBottom: 22 }}><div className="row between" style={{ fontSize: 14, marginBottom: 9 }}><span>{r.k} ({r.n} trades)</span><span className={`num ${r.c} disp`} style={{ fontWeight: 700, fontSize: 16 }}>{r.n ? secondsToText(r.s) : '-'}</span></div><div style={{ height: 16, borderRadius: 8, background: 'rgba(255,255,255,.07)' }}><div style={{ height: 16, borderRadius: 8, width: `${(r.s / max) * 100}%`, background: r.g }} /></div></div>;
              })}
            </Card>
            <Card title="How trades close" sub="Count and net P/L by close reason">
              <HBars rows={rowsOf(byReason(trades).sort((a, b) => b.net - a.net), k => reasonLabel[k])} />
            </Card>
          </div>
          <div className="wrap" style={{ gap: 18 }}>
            <Card title="Mood and results" sub="Net P/L by mood rating (1 calm, 5 stressed)">
              {mood.length ? <HBars rows={rowsOf(mood, k => `Mood ${k}`)} /> : <div className="lbl">Rate your mood on trades to see this.</div>}
            </Card>
            <Card title="Followed the plan?" sub="Net P/L by how well you kept to your plan">
              {plan.length ? <HBars rows={rowsOf(plan, k => k[0].toUpperCase() + k.slice(1))} /> : <div className="lbl">Mark "followed my plan" on trades to see this.</div>}
            </Card>
            <Card title="Cost of mistakes" sub="Net P/L of trades marked with a mistake">
              {mistakes.length ? <HBars rows={rowsOf(mistakes, k => k)} /> : <div className="lbl">No mistakes tagged yet.</div>}
            </Card>
          </div>
        </>
      )}
    </>
  );
}
