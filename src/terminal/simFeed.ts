import type { Bar, DataFeed, BarsRequest, SymbolMatch, SymbolSearchRequest } from 'openalgo-charts';
import { INSTRUMENTS, instrument, marks } from './instruments';

/** Invented prices: a random walk that exists only in this browser tab. */
const price = marks;
// a little movement since the "open", so change and top movers have something to show
const opened = new Map(INSTRUMENTS.map(i => [i.symbol, i.start * (1 + (Math.random() - 0.5) * 0.012)]));
const listeners = new Set<() => void>();
const series = new Map<string, { sec: number; bars: Bar[] }>();
const barListeners = new Map<string, Set<(b: Bar) => void>>();
let timer: ReturnType<typeof setInterval> | null = null;

const round = (v: number, d: number) => Number(v.toFixed(d));
export const lastPrice = (symbol: string) => price.get(symbol) ?? instrument(symbol).start;
export const changePct = (symbol: string) => ((lastPrice(symbol) - opened.get(symbol)!) / opened.get(symbol)!) * 100;
/** Buy at the ask, sell at the bid. */
export function quote(symbol: string) {
  const i = instrument(symbol), mid = lastPrice(symbol);
  return { bid: round(mid - i.spread / 2, i.digits), ask: round(mid + i.spread / 2, i.digits) };
}

export function seconds(interval: string): number {
  const m = /^(\d*)([smhdwDWHM])$/.exec(interval);
  if (!m) return 300;
  const n = Number(m[1] || 1);
  const unit: Record<string, number> = { s: 1, m: 60, h: 3600, H: 3600, d: 86400, D: 86400, w: 604800, W: 604800, M: 2592000 };
  return n * unit[m[2]];
}

function seeded(text: string) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}

function history(symbol: string, interval: string): { sec: number; bars: Bar[] } {
  const key = `${symbol}|${interval}`;
  let s = series.get(key);
  if (s) return s;
  const i = instrument(symbol), sec = seconds(interval), rnd = seeded(key);
  const move = i.step * Math.sqrt(sec) * 0.6;
  const now = Math.floor(Date.now() / 1000 / sec) * sec;
  const bars: Bar[] = [];
  let close = lastPrice(symbol);
  // walk backwards from the current price so history always joins up with the live price
  for (let k = 0; k < 600; k++) {
    const open = close + (rnd() - 0.5) * 2 * move;
    bars.push({ time: now - k * sec, open: round(open, i.digits), close: round(close, i.digits), high: round(Math.max(open, close) + rnd() * move * 0.7, i.digits), low: round(Math.min(open, close) - rnd() * move * 0.7, i.digits), volume: Math.round(200 + rnd() * 1800) });
    close = open;
  }
  s = { sec, bars: bars.reverse() };
  series.set(key, s);
  return s;
}

function tick() {
  for (const i of INSTRUMENTS) price.set(i.symbol, round(lastPrice(i.symbol) + (Math.random() - 0.5) * 2 * i.step, i.digits));
  const t = Math.floor(Date.now() / 1000);
  for (const [key, s] of series) {
    const p = lastPrice(key.split('|')[0]), bucket = Math.floor(t / s.sec) * s.sec, last = s.bars[s.bars.length - 1];
    if (bucket > last.time) s.bars.push({ time: bucket, open: last.close, high: Math.max(last.close, p), low: Math.min(last.close, p), close: p, volume: 20 });
    else s.bars[s.bars.length - 1] = { ...last, close: p, high: Math.max(last.high, p), low: Math.min(last.low, p), volume: (last.volume ?? 0) + 7 };
    barListeners.get(key)?.forEach(f => f(s.bars[s.bars.length - 1]));
  }
  listeners.forEach(f => f());
}

export function onTick(fn: () => void): () => void {
  listeners.add(fn);
  timer ??= setInterval(tick, 1000);
  return () => { listeners.delete(fn); if (!listeners.size && timer) { clearInterval(timer); timer = null; } };
}

export const simFeed: DataFeed = {
  async getBars(req: BarsRequest) {
    const { bars } = history(req.symbol, req.interval);
    return bars.filter(b => (req.from === undefined || b.time >= req.from) && (req.to === undefined || b.time <= req.to)).map(b => ({ ...b }));
  },
  subscribeBars(req: BarsRequest, onBar: (bar: Bar) => void) {
    const key = `${req.symbol}|${req.interval}`;
    history(req.symbol, req.interval);
    const set = barListeners.get(key) ?? new Set();
    set.add(onBar);
    barListeners.set(key, set);
    return () => { set.delete(onBar); };
  },
  async searchSymbols({ query }: SymbolSearchRequest): Promise<SymbolMatch[]> {
    const q = query.trim().toLowerCase();
    return INSTRUMENTS.filter(i => !q || i.symbol.toLowerCase().includes(q) || i.name.toLowerCase().includes(q))
      .map(i => ({ symbol: i.symbol, exchange: 'SIM', name: i.name, assetClass: i.group }));
  }
};

export interface Source {
  live: boolean;
  exchange: string;
  feed: DataFeed;
  intervals?: string[];
  defaultSymbol: string;
  lastPrice: (symbol: string) => number;
  quote: (symbol: string) => { bid: number; ask: number };
  changePct: (symbol: string) => number;
  onTick: (fn: () => void) => () => void;
}
export const simSource: Source = { live: false, exchange: 'SIM', feed: simFeed, defaultSymbol: 'EURUSD', lastPrice, quote, changePct, onTick };

