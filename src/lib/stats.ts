import type { Trade } from '../types';
import { dayKey, hourOf } from './format';

export interface Stats {
  count: number;
  wins: number;
  losses: number;
  net: number;
  winRate: number;          // 0-100
  profitFactor: number;     // Infinity if no losses
  avgWin: number;
  avgLoss: number;          // negative number
  payoff: number;
  expectancy: number;
  maxDrawdown: number;      // positive number (closed-trade based)
  best: Trade | null;
  worst: Trade | null;
  volume: number;
  equity: number[];         // cumulative net, starting at 0
  results: boolean[];       // win/loss in chronological order
  streak: { kind: 'win' | 'loss' | 'none'; length: number };
}

const byClose = (a: Trade, b: Trade) => new Date(a.closeTime).getTime() - new Date(b.closeTime).getTime();

export function computeStats(trades: Trade[]): Stats {
  const sorted = [...trades].sort(byClose);
  const wins = sorted.filter(t => t.net > 0);
  const losses = sorted.filter(t => t.net < 0);
  const grossWin = wins.reduce((s, t) => s + t.net, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.net, 0));
  const net = sorted.reduce((s, t) => s + t.net, 0);

  const equity = [0];
  let peak = 0, maxDD = 0;
  for (const t of sorted) {
    const v = equity[equity.length - 1] + t.net;
    equity.push(v);
    if (v > peak) peak = v;
    maxDD = Math.max(maxDD, peak - v);
  }

  const results = sorted.map(t => t.net > 0);
  let streakLen = 0;
  let kind: 'win' | 'loss' | 'none' = 'none';
  for (let i = results.length - 1; i >= 0; i--) {
    const k = results[i] ? 'win' : 'loss';
    if (kind === 'none') { kind = k; streakLen = 1; } else if (kind === k) streakLen++; else break;
  }

  const avgWin = wins.length ? grossWin / wins.length : 0;
  const avgLoss = losses.length ? -grossLoss / losses.length : 0;

  return {
    count: sorted.length, wins: wins.length, losses: losses.length, net,
    winRate: sorted.length ? (wins.length / sorted.length) * 100 : 0,
    profitFactor: grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0,
    avgWin, avgLoss, payoff: avgLoss !== 0 ? avgWin / Math.abs(avgLoss) : 0,
    expectancy: sorted.length ? net / sorted.length : 0,
    maxDrawdown: maxDD,
    best: sorted.reduce<Trade | null>((b, t) => (!b || t.net > b.net ? t : b), null),
    worst: sorted.reduce<Trade | null>((b, t) => (!b || t.net < b.net ? t : b), null),
    volume: sorted.reduce((s, t) => s + t.volume, 0),
    equity, results, streak: { kind, length: streakLen }
  };
}

export interface Group { key: string; count: number; net: number; wins: number }

export function groupBy(trades: Trade[], keyFn: (t: Trade) => string): Group[] {
  const m = new Map<string, Group>();
  for (const t of trades) {
    const k = keyFn(t);
    const g = m.get(k) ?? { key: k, count: 0, net: 0, wins: 0 };
    g.count++; g.net += t.net; if (t.net > 0) g.wins++;
    m.set(k, g);
  }
  return [...m.values()];
}

export const bySymbol = (t: Trade[]) => groupBy(t, x => x.symbol).sort((a, b) => b.net - a.net);
export const byReason = (t: Trade[]) => groupBy(t, x => x.reason);
export const bySide = (t: Trade[]) => groupBy(t, x => x.side);
export const byEntryHour = (t: Trade[]) => groupBy(t, x => String(hourOf(x.openTime))).sort((a, b) => Number(a.key) - Number(b.key));
export const byDay = (t: Trade[]) => groupBy(t, x => dayKey(x.closeTime));

const secs = (t: Trade) => (new Date(t.closeTime).getTime() - new Date(t.openTime).getTime()) / 1000;

export function holdTimes(trades: Trade[]) {
  const w = trades.filter(t => t.net > 0), l = trades.filter(t => t.net < 0);
  const avg = (a: Trade[]) => (a.length ? a.reduce((s, t) => s + secs(t), 0) / a.length : 0);
  return { winners: avg(w), losers: avg(l), winCount: w.length, lossCount: l.length };
}

export interface Bucket { label: string; count: number; win: boolean }

export function distribution(trades: Trade[]): Bucket[] {
  const edges: [string, number, number, boolean][] = [
    ['Under -30', -Infinity, -30, false], ['-30 to -10', -30, -10, false], ['-10 to 10', -10, 10, true],
    ['10 to 50', 10, 50, true], ['50 to 100', 50, 100, true], ['Over 100', 100, Infinity, true]
  ];
  return edges.map(([label, lo, hi, win]) => ({ label, win, count: trades.filter(t => t.net >= lo && t.net < hi).length }));
}

/** Plain-language findings computed from the trades. Only returns what the data supports. */
export function insights(trades: Trade[]): string[] {
  if (trades.length < 3) return ['Add more trades to unlock insights.'];
  const out: string[] = [];
  const h = holdTimes(trades);
  if (h.winCount && h.lossCount) {
    const wm = Math.round(h.winners / 60), lm = Math.round(h.losers / 60);
    if (h.winners > h.losers * 2) out.push(`Winners are held about ${wm} minutes while losers are closed in about ${Math.max(lm, 1)}. You cut losses fast.`);
    else if (h.losers > h.winners * 2) out.push(`Losers are held about ${lm} minutes but winners only ${Math.max(wm, 1)}. You may be holding losses too long.`);
  }
  const r = byReason(trades);
  const tp = r.find(x => x.key === 'TAKE_PROFIT');
  const manual = r.find(x => x.key === 'MANUAL');
  if (manual && manual.net > 0 && (!tp || tp.count < trades.length / 3)) {
    out.push(`Only ${tp ? tp.count : 0} of ${trades.length} trades reached take profit. $${manual.net.toFixed(2)} of your profit came from manual closes.`);
  }
  const hours = byEntryHour(trades);
  if (hours.length > 1) {
    const best = [...hours].sort((a, b) => b.net - a.net)[0];
    const hh = String(best.key).padStart(2, '0');
    out.push(`Your best entry hour was ${hh}:00-${String((Number(best.key) + 1) % 24).padStart(2, '0')}:00: ${best.net >= 0 ? '+' : '-'}$${Math.abs(best.net).toFixed(2)} from ${best.count} trade${best.count === 1 ? '' : 's'}.`);
  }
  const syms = bySymbol(trades);
  const losers = syms.filter(s => s.net < 0);
  if (losers.length === 1) out.push(`${losers[0].key} is the only losing symbol so far, with ${losers[0].count} trade${losers[0].count === 1 ? '' : 's'} (-$${Math.abs(losers[0].net).toFixed(2)}).`);
  return out;
}
