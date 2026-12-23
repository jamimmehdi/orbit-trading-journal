import type { Bar, BarsRequest, DataFeed, SymbolMatch, SymbolSearchRequest } from 'openalgo-charts';
import { INSTRUMENTS, instrument, marks, setInstruments, type Group, type Instrument } from './instruments';
import { seconds, type Source } from './simFeed';

/**
 * Real prices from the account's Match-Trader platform, fetched through the mt-sync function with the
 * stored read-only token. Only symbols, quotes and candles are asked for; no order is ever sent.
 */
export type Call = (body: Record<string, unknown>) => Promise<any>;

const RESOLUTION: Record<string, string> = { '1m': 'M1', '5m': 'M5', '15m': 'M15', '30m': 'M30', '1h': 'H1', '4h': 'H4', D: 'D1', '1d': 'D1', W: 'W1', '1w': 'W1', M: 'MN1' };
const QUOTE_MS = 2500;      // the platform allows 60 quote requests a minute
const DAY_MS = 7000;        // day opens are candle requests (20 a minute), shared with the chart

export function toInstrument(s: any): Instrument | null {
  if (!s?.symbol || s.type === 'PRED') return null;
  const symbol = String(s.symbol), text = `${symbol} ${s.description ?? ''}`.toUpperCase();
  const digits = Number(s.pricePrecision ?? 2);
  const group: Group = s.type === 'FOREX' ? 'FX'
    : /BTC|ETH|SOL|XRP|LTC|DOGE|ADA|BNB|BITCOIN|CRYPTO/.test(text) ? 'Crypto'
    : /XAU|XAG|XPT|XPD|OIL|GAS|GOLD|SILVER|COPPER/.test(text) ? 'Commodities' : 'Indices';
  // a forex pip is ten points (0.0001, or 0.01 for yen pairs)
  const pip = Number((1 / 10 ** Math.max(0, group === 'FX' && (digits === 5 || digits === 3) ? digits - 1 : digits - 1)).toFixed(8));
  return {
    symbol, name: String(s.description || s.alias || symbol), group,
    base: String(s.baseCurrency || symbol), quote: String(s.quoteCurrency || 'USD'), digits, pip,
    // one lot moves by contractSize x multiplier per point: index CFDs report a contract of 1 and put the size in the multiplier
    contract: (Number(s.contractSize) || 1) * (Number(s.multiplier) || 1) / (Number(s.divider) || 1),
    leverage: Number(s.leverage) > 1 ? Number(s.leverage) : 0,   // 0: the platform does not say, so margin is not estimated
    commission: 0, start: NaN, step: 0, spread: 0,
    volMin: Number(s.volumeMin) || 0.01, volMax: Number(s.volumeMax) || 100, volStep: Number(s.volumeStep) || 0.01
  };
}

const toBar = (c: any): Bar => ({ time: Math.floor(Number(c.timestamp) / 1000), open: Number(c.open), high: Number(c.high), low: Number(c.low), close: Number(c.close), volume: Number(c.tickCount) || 0 });

export async function connectLive(call: Call, onProblem: (text: string | null) => void): Promise<Source> {
  const list = ((await call({ op: 'symbols' }))?.symbols ?? []).map(toInstrument).filter(Boolean) as Instrument[];
  if (!list.length) throw new Error('The platform returned no symbols');
  setInstruments(list);

  const quotes = new Map<string, { bid: number; ask: number }>();
  const opens = new Map<string, number>();                  // today's opening price, for the change %
  const wanted = new Map<string, number>();                 // symbol -> last time the screen asked for it
  const listeners = new Set<() => void>();
  const subs = new Set<{ symbol: string; sec: number; bar: Bar | null; emit: (b: Bar) => void }>();
  const cache = new Map<string, { at: number; bars: Promise<Bar[]> }>();
  let timers: ReturnType<typeof setInterval>[] = [];
  let busy = false;

  // currency pairs needed to turn a profit into USD are always followed
  const currencies = new Set(list.map(i => i.quote));
  const convert = list.filter(i => i.group === 'FX' && ((i.quote === 'USD' && currencies.has(i.base)) || (i.base === 'USD' && currencies.has(i.quote)))).map(i => i.symbol);

  const want = (s: string) => wanted.set(s, Date.now());
  const hidden = () => typeof document !== 'undefined' && document.hidden;

  async function poll() {
    if (busy || hidden()) return;
    busy = true;
    try {
      const recent = [...wanted].filter(([, at]) => Date.now() - at < 10_000).sort((a, b) => b[1] - a[1]).map(([s]) => s);
      const symbols = [...new Set([...convert, ...[...subs].map(s => s.symbol), ...recent])].slice(0, 150);
      if (!symbols.length) return;
      for (const q of (await call({ op: 'quotes', symbols }))?.quotes ?? []) {
        const bid = Number(q.bid), ask = Number(q.ask);
        if (!(bid > 0 && ask > 0)) continue;
        quotes.set(q.symbol, { bid, ask });
        marks.set(q.symbol, (bid + ask) / 2);
      }
      const now = Math.floor(Date.now() / 1000);
      for (const s of subs) {
        const p = quotes.get(s.symbol)?.bid;                 // the platform's candles follow the bid
        if (!p || !s.bar) continue;
        const ahead = Math.floor((now - s.bar.time) / s.sec);
        s.bar = ahead > 0
          ? { time: s.bar.time + ahead * s.sec, open: p, high: p, low: p, close: p, volume: 1 }
          : { ...s.bar, close: p, high: Math.max(s.bar.high, p), low: Math.min(s.bar.low, p) };
        s.emit({ ...s.bar });
      }
      onProblem(null);
      listeners.forEach(f => f());
    } catch (e) {
      onProblem(e instanceof Error ? e.message : 'Prices are not updating');
    } finally { busy = false; }
  }

  async function dayOpen() {
    if (hidden()) return;
    const next = [...wanted].filter(([s, at]) => !opens.has(s) && Date.now() - at < 10_000)[0]?.[0];
    if (!next) return;
    try {
      const c = (await call({ op: 'candles', symbol: next, interval: 'D1', limit: 1 }))?.candles?.[0];
      opens.set(next, c ? Number(c.open) : NaN);
    } catch { /* tried again later */ }
  }

  const history = (req: BarsRequest): Promise<Bar[]> => {
    const interval = RESOLUTION[req.interval];
    if (!interval) return Promise.reject(new Error(`The platform has no ${req.interval} candles`));
    const body = { op: 'candles', symbol: req.symbol, interval, limit: 750, from: req.from === undefined ? undefined : req.from * 1000, to: req.to === undefined ? undefined : req.to * 1000 };
    const key = JSON.stringify(body), hit = cache.get(key);
    if (hit && Date.now() - hit.at < 5000) return hit.bars;
    const bars = call(body).then(r => ((r?.candles ?? []) as any[]).map(toBar));
    cache.set(key, { at: Date.now(), bars });
    bars.catch(() => cache.delete(key));
    return bars;
  };

  const feed: DataFeed = {
    async getBars(req: BarsRequest) { return (await history(req)).map(b => ({ ...b })); },
    subscribeBars(req: BarsRequest, onBar: (bar: Bar) => void) {
      const sub = { symbol: req.symbol, sec: seconds(req.interval), bar: null as Bar | null, emit: onBar };
      subs.add(sub);
      void history({ ...req, from: undefined, to: undefined }).then(b => { sub.bar = b.length ? { ...b[b.length - 1] } : null; }).catch(() => {});
      return () => { subs.delete(sub); };
    },
    async searchSymbols({ query }: SymbolSearchRequest): Promise<SymbolMatch[]> {
      const q = query.trim().toLowerCase();
      return INSTRUMENTS.filter(i => !q || `${i.symbol} ${i.name}`.toLowerCase().includes(q)).slice(0, 100)
        .map(i => ({ symbol: i.symbol, exchange: 'LIVE', name: i.name, assetClass: i.group }));
    }
  };

  const price = (s: string) => { want(s); return marks.get(s) ?? NaN; };
  return {
    live: true, exchange: 'LIVE', feed,
    intervals: ['1m', '5m', '15m', '30m', '1h', '4h', 'D', 'W'],
    defaultSymbol: list.find(i => i.base === 'EUR' && i.quote === 'USD')?.symbol ?? list[0].symbol,
    lastPrice: price,
    quote: s => { want(s); return quotes.get(s) ?? { bid: NaN, ask: NaN }; },
    changePct: s => { const o = opens.get(s), p = price(s); return o && p ? ((p - o) / o) * 100 : NaN; },
    onTick: fn => {
      listeners.add(fn);
      if (!timers.length) { void poll(); timers = [setInterval(poll, QUOTE_MS), setInterval(dayOpen, DAY_MS)]; }
      return () => { listeners.delete(fn); if (!listeners.size) { timers.forEach(clearInterval); timers = []; } };
    }
  };
}

export const known = (s: string) => instrument(s).symbol === s;
