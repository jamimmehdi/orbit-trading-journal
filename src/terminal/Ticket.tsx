import { useEffect, useState } from 'react';
import { money } from '../lib/format';
import { clampLots, instrument, lotsForRisk, marginUsd, notionalUsd, profitUsd, usdPer } from './instruments';
import { lastPrice, quote, show, source } from './feed';
import { check, type NewOrder, type Side } from './paper';
import { Badge } from './Watchlist';

/** A pending order still being set up, shown on the chart so its levels can be dragged. */
export interface Draft { side: Side; lots: number; price: number; sl: number | null; tp: number | null; kind: 'LIMIT' | 'STOP' }
export interface Drag { n: number; role: 'price' | 'sl' | 'tp'; value: number | null }
export interface Prefill { n: number; pending: boolean; price: number | null; side: Side }
interface Props {
  symbol: string;
  free: number;            // free funds
  equity: number;
  realRoom: number | null;
  favorite: boolean;
  prefill: Prefill | null;
  onFav: () => void;
  real: boolean;          // orders go to the broker, after a confirmation
  placed: number;         // goes up each time a confirmed order is accepted
  onDraft: (d: Draft | null) => void;
  drag: Drag | null;      // a preview line was dragged (or removed) on the chart
  onOrder: (o: NewOrder) => string | null;   // returns why it was refused, or null
}

const usd = (n: number) => `${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/,/g, ' ')} USD`;

function Stepper({ label, value, sub, onDown, onUp, onType }: { label: string; value: string; sub?: string; onDown: () => void; onUp: () => void; onType: (v: string) => void }) {
  return (
    <div className="tm-step">
      <button type="button" aria-label={`Lower ${label}`} onClick={onDown}>−</button>
      <label><input aria-label={label} inputMode="decimal" value={value} onChange={e => onType(e.target.value)} />{sub && <small>{sub}</small>}</label>
      <button type="button" aria-label={`Raise ${label}`} onClick={onUp}>+</button>
    </div>
  );
}
function Toggle({ label, on, set }: { label: string; on: boolean; set: (v: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={on} className="tm-toggle" onClick={() => set(!on)}><i aria-hidden="true" />{label}</button>;
}

export function Ticket({ symbol, free, equity, realRoom, favorite, prefill, onFav, onOrder, onDraft, drag, real, placed }: Props) {
  const i = instrument(symbol), q = quote(symbol), mid = lastPrice(symbol);
  const [advanced, setAdvanced] = useState(false);
  const [pending, setPending] = useState(false);
  const [lotsText, setLots] = useState('0.01');
  const [risk, setRisk] = useState(false);
  const [riskPct, setRiskPct] = useState(0.5);
  const [price, setPrice] = useState('');
  const [sl, setSl] = useState({ on: false, pips: '20' });
  const [tp, setTp] = useState({ on: false, pips: '40' });
  const [info, setInfo] = useState(false);
  const [preview, setPreview] = useState<Side>('BUY');
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);

  useEffect(() => { setPrice(''); setNote(null); setLots(v => String(clampLots(Number(v) || 0, symbol))); }, [symbol]);
  // an order picked on the chart opens the panel filled in; it is only sent when Buy or Sell is pressed
  useEffect(() => {
    if (!prefill) return;
    setAdvanced(true);
    setPending(prefill.pending);
    setPreview(prefill.side);
    setPrice(prefill.price === null ? '' : prefill.price.toFixed(instrument(symbol).digits));
    setNote({ bad: false, text: `Order filled in. Press ${prefill.side === 'BUY' ? 'Buy' : 'Sell'} to place it.` });
  }, [prefill?.n]);

  useEffect(() => { if (placed) { setPending(false); setNote(null); } }, [placed]);

  const slPips = Number(sl.pips) || 0, tpPips = Number(tp.pips) || 0;
  const lots = advanced && risk ? lotsForRisk(symbol, (equity * riskPct) / 100, slPips) : Number(lotsText) || 0;
  const target = pending ? Number(price) || mid : mid;
  const margin = marginUsd(symbol, lots, target) || 0;
  const marginPerLot = marginUsd(symbol, 1, target);
  const usedPct = free > 0 ? Math.min(100, (margin / free) * 100) : 0;

  // the preview needs a side, because a stop sits below a buy and above a sell
  const dir = preview === 'BUY' ? 1 : -1;
  const at = Number(price) || 0;
  const level = (on: boolean, pips: number, way: number) => (on && pips > 0 ? Number((at + way * dir * pips * i.pip).toFixed(i.digits)) : null);
  const draftSl = level(sl.on, slPips, -1), draftTp = level(tp.on, tpPips, 1);
  const draftKind = (at < (preview === 'BUY' ? q.ask : q.bid)) === (preview === 'BUY') ? 'LIMIT' : 'STOP';
  const showDraft = advanced && pending && at > 0;
  useEffect(() => {
    onDraft(showDraft ? { side: preview, lots, price: at, sl: draftSl, tp: draftTp, kind: draftKind } : null);
  }, [showDraft, symbol, preview, lots, at, draftSl, draftTp, draftKind]);
  useEffect(() => {
    if (!drag) return;
    if (drag.role === 'price') { if (drag.value === null) setPending(false); else setPrice(drag.value.toFixed(i.digits)); return; }
    const set = drag.role === 'sl' ? setSl : setTp;
    if (drag.value === null) { set(v => ({ ...v, on: false })); return; }
    const pips = Math.round(((drag.value - at) / i.pip) * dir * (drag.role === 'sl' ? -1 : 1) * 10) / 10;
    if (pips > 0) set({ on: true, pips: String(pips) });
  }, [drag?.n]);

  const bump = (d: number) => setLots(String(clampLots((Number(lotsText) || 0) + d * i.volStep, symbol)));
  const nudge = (d: number) => { const next = (Number(price) || mid) + d * i.pip; if (Number.isFinite(next)) setPrice(next.toFixed(i.digits)); };

  const submit = (side: Side, quick: boolean) => {
    const isPending = !quick && pending;
    const market = side === 'BUY' ? q.ask : q.bid;
    const at = isPending ? Number(price) || 0 : market;
    const size = quick ? Number(lotsText) || 0 : lots;
    const below = at < market;
    const level = (on: boolean, pips: number, dir: number) => (!quick && on && pips > 0 ? Number((at + dir * (side === 'BUY' ? 1 : -1) * pips * i.pip).toFixed(i.digits)) : null);
    const o: NewOrder = { symbol, side, kind: !isPending ? 'MARKET' : below === (side === 'BUY') ? 'LIMIT' : 'STOP', lots: size, price: isPending ? at : null, sl: level(sl.on, slPips, -1), tp: level(tp.on, tpPips, 1) };
    const problem = (!quick && risk && !(size >= i.volMin) ? `This risk is too small for ${i.volMin} lot with that stop` : null)
      ?? check(o, q) ?? (marginUsd(symbol, size, at) > free ? 'Not enough free funds for this volume' : null) ?? onOrder(o);
    if (!problem && isPending && !real) setPending(false);   // the placed order now has its own lines
    setNote(problem ? { bad: true, text: problem } : real ? null : { bad: false, text: `Paper ${side.toLowerCase()} ${o.kind.toLowerCase()} ${size} ${symbol} placed` });
  };

  const details = info && (
    <dl className="tm-facts"><dt>Contract size</dt><dd>{i.contract.toLocaleString('en-US')}</dd><dt>{source().live ? 'Leverage' : 'Leverage (simulated)'}</dt><dd>{i.leverage ? `1:${i.leverage}` : 'set by platform'}</dd><dt>1 pip</dt><dd>{i.pip}</dd><dt>Pip value per lot</dt><dd>{usd(i.pip * i.contract * usdPer(i.quote))}</dd></dl>
  );
  const star = <button type="button" className="tm-icon" aria-pressed={favorite} aria-label={favorite ? 'Remove from favorites' : 'Add to favorites'} onClick={onFav}>{favorite ? '★' : '☆'}</button>;
  const infoButton = <button type="button" className="tm-icon" aria-expanded={info} aria-label="Symbol details" onClick={() => setInfo(!info)}>ⓘ</button>;
  const message = note && <div className={note.bad ? 'term-note bad' : 'term-note'} role="status">{note.text}</div>;
  const buttons = (quick: boolean) => (
    <div className="tm-buttons">
      <button type="button" className="tm-sell" onClick={() => submit('SELL', quick)}><span>SELL</span><b>{show(q.bid, i.digits)}</b></button>
      <button type="button" className="tm-buy" onClick={() => submit('BUY', quick)}><span>BUY</span><b>{show(q.ask, i.digits)}</b></button>
    </div>
  );
  const volume = (
    <Stepper label="Volume in lots" value={lotsText} sub={`≈ ${Math.round(notionalUsd(symbol, Number(lotsText) || 0, mid) || 0).toLocaleString('en-US')} USD`} onType={setLots} onDown={() => bump(-1)} onUp={() => bump(1)} />
  );

  if (!advanced) {
    return (
      <div className="tm-card tm-quick">
        <div className="tm-title"><Badge symbol={symbol} /><span><b>{symbol}</b><small>{i.name}</small></span><b className="tm-last">{show(q.bid, i.digits)}</b></div>
        {volume}
        {buttons(true)}
        {message}
        <div className="tm-foot"><button type="button" className="tm-adv" onClick={() => { setAdvanced(true); setNote(null); }}>⚙ Advanced Order</button>{infoButton}{star}</div>
        {details}
      </div>
    );
  }

  const distance = (label: string, v: { on: boolean; pips: string }, set: (v: { on: boolean; pips: string }) => void, dir: number) => {
    const d = (Number(v.pips) || 0) * i.pip, base = target;
    return (
      <div className="tm-block">
        <Toggle label={label} on={v.on} set={on => set({ ...v, on })} />
        {v.on && (
          <>
            <Stepper label={`${label} distance in pips`} value={v.pips} sub="pips" onType={pips => set({ ...v, pips })}
              onDown={() => set({ ...v, pips: String(Math.max(1, (Number(v.pips) || 0) - 1)) })} onUp={() => set({ ...v, pips: String((Number(v.pips) || 0) + 1) })} />
            {Number.isFinite(base) && <small className="tm-hint">Buy at {(base + dir * d).toFixed(i.digits)} · Sell at {(base - dir * d).toFixed(i.digits)} · <b className={dir > 0 ? 'pos' : 'neg'}>{money(dir * Math.abs(profitUsd(symbol, 'BUY', lots, base, base + d) || 0), { sign: true })}</b></small>}
          </>
        )}
      </div>
    );
  };

  return (
    <div className="tm-card tm-advanced">
      <div className="tm-title"><Badge symbol={symbol} /><span><b>{symbol}</b><small>{i.group.toUpperCase()}</small></span>{infoButton}{star}<button type="button" className="tm-icon" aria-label="Close advanced order" onClick={() => { setAdvanced(false); setNote(null); }}>✕</button></div>
      {details}
      <div className="tm-tabs2">
        <button type="button" aria-pressed={!pending} onClick={() => { setPending(false); setNote(null); }}>Market</button>
        <button type="button" aria-pressed={pending} onClick={() => { setPending(true); setPrice(p => p || (Number.isFinite(mid) ? (mid - 20 * i.pip).toFixed(i.digits) : '')); setNote(null); }}>Pending</button>
      </div>
      <div className="tm-block">
        <div className="tm-between"><span>Volume</span><span className="tm-riskmode"><Toggle label="Risk Mode" on={risk} set={v => { setRisk(v); if (v) setSl(s => ({ ...s, on: true })); }} /></span></div>
        {risk ? (
          <Stepper label="Risk in percent of equity" value={`${riskPct}%`} sub={`${usd((equity * riskPct) / 100)} → ${lots.toFixed(2)} lots`} onType={v => setRiskPct(Math.min(100, Number(v.replace('%', '')) || 0))}
            onDown={() => setRiskPct(v => Math.max(0.25, v - 0.25))} onUp={() => setRiskPct(v => Math.min(100, v + 0.25))} />
        ) : volume}
        <div className="tm-slider">
          <input type="range" disabled={!risk && !i.leverage} min={0} max={risk ? 10 : 100} step={risk ? 0.25 : 1} aria-label={risk ? 'Percent of equity at risk' : 'Percent of free funds used as margin'}
            value={risk ? Math.min(10, riskPct) : Math.round(usedPct)}
            onChange={e => { const v = Number(e.target.value); if (risk) setRiskPct(v); else setLots(String(clampLots(marginPerLot > 0 ? Math.floor((free * v) / 100 / marginPerLot / i.volStep) * i.volStep : i.volMin, symbol))); }} />
          <span>{risk ? `${riskPct}%` : `${Math.round(usedPct)}%`}</span>
        </div>
        <small className="tm-hint">{risk ? 'Volume is sized so the stop loss costs this share of equity.' : i.leverage ? 'Share of free funds used as margin.' : 'The platform does not give this symbol’s leverage, so margin cannot be estimated.'}</small>
      </div>
      {pending && (
        <div className="tm-block">
          <span>Price</span><Stepper label="Order price" value={price} onType={setPrice} onDown={() => nudge(-1)} onUp={() => nudge(1)} />
          <div className="tm-between"><small className="tm-hint">Show on chart as</small>
            <span className="tm-mini" role="group" aria-label="Side shown on the chart">{(['BUY', 'SELL'] as const).map(x => <button key={x} type="button" aria-pressed={preview === x} onClick={() => setPreview(x)}>{x === 'BUY' ? 'Buy' : 'Sell'}</button>)}</span></div>
          <small className="tm-hint">Drag the price, stop and target lines on the chart. Nothing is placed until you press Buy or Sell.</small>
        </div>
      )}
      {distance('Stop Loss', sl, v => { setSl(v); if (!v.on) setRisk(false); }, -1)}
      {distance('Take Profit', tp, setTp, 1)}
      <dl className="tm-facts">
        <dt>Required margin:</dt><dd>{i.leverage ? usd(margin) : 'set by platform'}</dd>
        <dt>Free funds:</dt><dd>{usd(free)}</dd>
        <dt>Spread:</dt><dd>{usd(Math.abs(profitUsd(symbol, 'BUY', lots, q.bid, q.ask) || 0))}</dd>
        <dt>Commission:</dt><dd>{source().live ? 'not included' : usd(i.commission * lots)}</dd>
        <dt>Real account room:</dt><dd>{realRoom === null ? 'rules not set' : usd(realRoom)}</dd>
      </dl>
      {buttons(false)}
      {message}
    </div>
  );
}
