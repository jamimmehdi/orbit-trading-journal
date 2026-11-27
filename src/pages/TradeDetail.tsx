import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useStore } from '../data/store';
import type { PlanFollowed, Trade } from '../types';
import { acctNo, duration, fmtDateTime, money, price, reasonLabel } from '../lib/format';
import { EmptyState, SidePill, SymbolBadge } from '../components/ui';

const MISTAKES = ['None', 'Moved stop', 'Revenge trade', 'Oversized', 'Early exit', 'No setup', 'Chased entry'];
const SUGGESTED = ['A+ setup', 'Sweep reversal', 'Trend hold', 'Counter-trend', 'Late entry', 'Scaled in', 'No confirmation', 'Breakeven stop'];

function PriceLevels({ t }: { t: Trade }) {
  const win = t.net >= 0;
  const levels = [
    ...(t.sl !== null ? [{ label: 'Stop loss', v: t.sl, color: '#fb7185', dash: true }] : []),
    { label: 'Entry', v: t.openPrice, color: '#eef2f8', dash: false },
    { label: t.reason === 'TAKE_PROFIT' ? 'Take profit / exit' : 'Exit', v: t.closePrice, color: win ? '#4ade80' : '#fb7185', dash: true },
    ...(t.tp !== null && t.tp !== t.closePrice ? [{ label: 'Take profit', v: t.tp, color: '#86efac', dash: true }] : [])
  ];
  const vs = levels.map(l => l.v);
  const hi = Math.max(...vs), lo = Math.min(...vs), span = hi - lo || 1;
  const Y = (v: number) => 30 + ((hi - v) / span) * 220;
  // keep labels at least 16px apart
  const sorted = [...levels].sort((a, b) => Y(a.v) - Y(b.v));
  const ly: number[] = [];
  sorted.forEach((l, i) => ly.push(i === 0 ? Y(l.v) : Math.max(Y(l.v), ly[i - 1] + 17)));
  const eY = Y(t.openPrice), xY = Y(t.closePrice), sY = t.sl !== null ? Y(t.sl) : null;
  return (
    <svg viewBox="0 0 320 290" style={{ width: '100%', height: 'auto' }} role="img" aria-label={`Entry ${price(t.openPrice)}, exit ${price(t.closePrice)}${t.sl !== null ? `, stop loss ${price(t.sl)}` : ''}`}>
      {sY !== null && <rect x="56" y={Math.min(eY, sY)} width="30" height={Math.max(2, Math.abs(sY - eY))} rx="6" fill="#fb7185" fillOpacity=".35" />}
      <rect x="56" y={Math.min(eY, xY)} width="30" height={Math.max(2, Math.abs(xY - eY))} rx="6" fill={win ? '#4ade80' : '#fb7185'} fillOpacity=".35" />
      {levels.map(l => <line key={l.label} x1="40" x2="300" y1={Y(l.v)} y2={Y(l.v)} stroke={l.color} strokeWidth="1.5" strokeDasharray={l.dash ? '5 4' : undefined} />)}
      <circle cx="71" cy={eY} r="6" fill="#0b1220" stroke="#eef2f8" strokeWidth="2.5" />
      <g fontFamily="Inter,sans-serif" fontSize="12">
        {sorted.map((l, i) => <text key={l.label} x="100" y={ly[i] - 5} fill={l.color}>{l.label} {price(l.v)}</text>)}
      </g>
    </svg>
  );
}

export default function TradeDetail() {
  const { accountId, tradeId } = useParams();
  const { allTrades, trades, allAccounts, updateTrade } = useStore();
  const nav = useNavigate();
  const trade = allTrades.find(t => t.id === tradeId && t.accountId === accountId);
  const [notes, setNotes] = useState('');
  const [review, setReview] = useState('');
  const [link, setLink] = useState('');
  const [newTag, setNewTag] = useState('');
  const [saved, setSaved] = useState(true);

  useEffect(() => { if (trade) { setNotes(trade.notes); setReview(trade.review); setLink(trade.chartLink); setSaved(true); } }, [trade?.id, trade?.accountId]); // eslint-disable-line react-hooks/exhaustive-deps

  const owner = allAccounts.find(a => a.id === accountId);
  const accountNumber = owner ? acctNo(owner) : accountId;
  const idx = useMemo(() => trades.findIndex(t => t.id === tradeId && t.accountId === accountId), [trades, tradeId, accountId]);
  if (!trade) return <div className="g"><EmptyState title="Trade not found" text="It may have been removed with its account." /></div>;

  const patch = async (p: Parameters<typeof updateTrade>[2]) => { setSaved(false); await updateTrade(trade.id, trade.accountId, p); setSaved(true); };
  const toggleTag = (x: string) => void patch({ tags: trade.tags.includes(x) ? trade.tags.filter(y => y !== x) : [...trade.tags, x] });
  const addTag = () => { const x = newTag.trim(); if (x && !trade.tags.includes(x)) void patch({ tags: [...trade.tags, x] }); setNewTag(''); };

  const win = trade.net >= 0;
  const risk = trade.sl !== null ? Math.abs(trade.openPrice - trade.sl) : null;
  const slOnLossSide = trade.sl !== null && (trade.side === 'BUY' ? trade.sl < trade.openPrice : trade.sl > trade.openPrice);
  const plannedR = risk && slOnLossSide && trade.tp !== null ? Math.abs(trade.tp - trade.openPrice) / risk : null;
  const tagOptions = [...new Set([...trade.tags, ...SUGGESTED])];
  const go = (i: number) => { const t = trades[i]; if (t) nav(`/trades/${t.accountId}/${t.id}`); };

  return (
    <>
      <Link to="/trades" className="link row" style={{ gap: 6, alignSelf: 'flex-start' }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>Back to trade log
      </Link>

      <div className="wrap between" style={{ gap: 16, alignItems: 'center' }}>
        <div className="wrap" style={{ gap: 16, alignItems: 'center' }}>
          <SymbolBadge symbol={trade.symbol} size={54} />
          <div>
            <div className="row" style={{ gap: 10 }}><h1 className="disp" style={{ margin: 0, fontSize: 30, fontWeight: 700 }}>{trade.symbol}</h1><SidePill side={trade.side} /></div>
            <div className="lbl" style={{ marginTop: 4 }}>{fmtDateTime(trade.closeTime)} IST - account {accountNumber} -{reasonLabel[trade.reason].toLowerCase()}</div>
          </div>
          <span className={`disp num ${win ? 'grad' : 'neg'}`} style={{ fontSize: 44, fontWeight: 700, marginLeft: 10 }}>{money(trade.net, { sign: true })}</span>
        </div>
        <div className="wrap" style={{ gap: 10, alignItems: 'center' }}>
          <span className="lbl row" style={{ gap: 8 }}><span className="dot" style={{ opacity: saved ? 1 : .35 }} />{saved ? 'Saved' : 'Saving...'}</span>
          <button className="btn" type="button" disabled={idx < 0 || idx >= trades.length - 1} onClick={() => go(idx + 1)}>Older trade</button>
          <button className="btn" type="button" disabled={idx <= 0} onClick={() => go(idx - 1)}>Newer trade</button>
        </div>
      </div>

      <div className="wrap" style={{ gap: 18, alignItems: 'flex-start' }}>
        <div className="col" style={{ flex: '1 1 360px', minWidth: 0, gap: 18 }}>
          <section className="g p22">
            <div className="disp h2" style={{ marginBottom: 6 }}>Execution</div>
            <div className="kv"><span>Opened</span><span className="num">{fmtDateTime(trade.openTime)} IST</span></div>
            <div className="kv"><span>Closed</span><span className="num">{fmtDateTime(trade.closeTime)} IST</span></div>
            <div className="kv"><span>Held</span><span className="num">{duration(trade.openTime, trade.closeTime)}</span></div>
            <div className="kv"><span>Volume</span><span className="num">{trade.volume} lot{trade.volume === 1 ? '' : 's'}</span></div>
            <div className="kv"><span>Entry / Exit</span><span className="num">{price(trade.openPrice)} / {price(trade.closePrice)}</span></div>
            <div className="kv"><span>Stop loss / Take profit</span><span className="num">{trade.sl !== null ? price(trade.sl) : '-'} / {trade.tp !== null ? price(trade.tp) : '-'}</span></div>
            <div className="kv"><span>Gross P/L</span><span className="num">{money(trade.profit, { sign: true })}</span></div>
            <div className="kv"><span>Commission / Swap</span><span className="num">{money(trade.commission)} / {money(trade.swap)}</span></div>
            <div className="kv" style={{ borderBottom: 0 }}><span>Planned reward to risk</span><span className="num disp grad" style={{ fontWeight: 700, fontSize: 16 }}>{plannedR !== null ? `${plannedR.toFixed(1)} : 1` : '-'}</span></div>
          </section>
          <section className="g p22">
            <div className="disp h2" style={{ marginBottom: 8 }}>Price levels</div>
            <PriceLevels t={trade} />
          </section>
        </div>

        <div className="col" style={{ flex: '2 1 520px', minWidth: 0, gap: 18 }}>
          <section className="g p22 col" style={{ gap: 16 }}>
            <div className="disp h2">Your notes</div>
            <div className="fld"><label className="lbl" htmlFor="why">Why did you take this trade?</label>
              <textarea id="why" rows={3} value={notes} onChange={e => { setNotes(e.target.value); setSaved(false); }} onBlur={() => void patch({ notes })} /></div>
            <div className="fld"><label className="lbl" htmlFor="rev">What happened and what would you change?</label>
              <textarea id="rev" rows={3} value={review} onChange={e => { setReview(e.target.value); setSaved(false); }} onBlur={() => void patch({ review })} /></div>
          </section>

          <section className="g p22 col" style={{ gap: 18 }}>
            <div className="disp h2">Tags and review</div>
            <div>
              <div className="lbl" style={{ marginBottom: 8 }}>Tags</div>
              <div className="wrap" style={{ gap: 8, alignItems: 'center' }}>
                {tagOptions.map(x => <button key={x} type="button" className={`tag ${trade.tags.includes(x) ? '' : 'off'}`} aria-pressed={trade.tags.includes(x)} onClick={() => toggleTag(x)}>{x}</button>)}
                <input aria-label="New tag" placeholder="Add tag" value={newTag} onChange={e => setNewTag(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addTag(); }}
                  style={{ height: 32, padding: '0 12px', borderRadius: 999, border: '1px dashed rgba(255,255,255,.25)', background: 'transparent', color: 'var(--text)', width: 120, font: '500 13px Inter,sans-serif' }} />
              </div>
            </div>
            <div className="wrap" style={{ gap: 30 }}>
              <div>
                <div className="lbl" style={{ marginBottom: 8 }} id="emo">Mood when entering (1 calm, 5 stressed)</div>
                <div className="row" style={{ gap: 8 }} role="group" aria-labelledby="emo">
                  {[1, 2, 3, 4, 5].map(n => <button key={n} type="button" className={`rate ${trade.emotion === n ? 'on' : ''}`} aria-pressed={trade.emotion === n} onClick={() => void patch({ emotion: trade.emotion === n ? null : n })}>{n}</button>)}
                </div>
              </div>
              <div>
                <div className="lbl" style={{ marginBottom: 8 }} id="plan">Followed my plan?</div>
                <div className="row" style={{ gap: 8 }} role="group" aria-labelledby="plan">
                  {(['yes', 'partly', 'no'] as PlanFollowed[]).map(p => <button key={p} type="button" className={`rate ${trade.followedPlan === p ? 'on' : ''}`} style={{ width: 'auto', padding: '0 16px' }} aria-pressed={trade.followedPlan === p} onClick={() => void patch({ followedPlan: trade.followedPlan === p ? null : p })}>{p[0].toUpperCase() + p.slice(1)}</button>)}
                </div>
              </div>
            </div>
            <div className="wrap" style={{ gap: 14 }}>
              <div className="fld" style={{ flex: '1 1 220px' }}><label className="lbl" htmlFor="mk">Mistake (if any)</label>
                <select id="mk" value={trade.mistake ?? 'None'} onChange={e => void patch({ mistake: e.target.value === 'None' ? null : e.target.value })}>{MISTAKES.map(m => <option key={m}>{m}</option>)}</select></div>
              <div className="fld" style={{ flex: '1 1 220px' }}><label className="lbl" htmlFor="lnk">Chart link</label>
                <input id="lnk" type="url" placeholder="https://www.tradingview.com/x/..." value={link} onChange={e => setLink(e.target.value)} onBlur={() => void patch({ chartLink: link })} /></div>
            </div>
          </section>

          <section className="g p22">
            <div className="row between" style={{ marginBottom: 14 }}><div className="disp h2">Screenshots</div><span className="lbl">Cloud mode only (coming next)</span></div>
            <div className="grid-auto" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 14 }}>
              {['Entry screenshot', 'Exit screenshot'].map(x => <div key={x} className="lbl" style={{ height: 130, borderRadius: 14, border: '1px solid rgba(255,255,255,.1)', background: 'linear-gradient(135deg,rgba(45,212,191,.12),rgba(124,92,255,.12))', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{x}</div>)}
              <div className="lbl" style={{ height: 130, borderRadius: 14, border: '1.5px dashed rgba(255,255,255,.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Drop an image here</div>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
