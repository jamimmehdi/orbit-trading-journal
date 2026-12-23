import { emptyBook, type Book, type NewOrder, type Position } from './paper';

/** What is open on the real account, shaped like the paper book so the same screen can draw it. */
export interface RealState { book: Book; balance: number; equity: number; free: number }
export type TradeBody = Record<string, unknown> & { op: 'open' | 'close' | 'modify' | 'pending' | 'modifyPending' | 'cancel' };
/** An order waiting for the user to confirm it. Nothing is sent before that. */
export interface Intent { title: string; lines: [string, string][]; warn?: string; button: string; body: TradeBody }

const n = (v: unknown) => (Number(v) > 0 ? Number(v) : null);   // the platform sends 0 for "no stop" and "no target"

export function toState(raw: any): RealState {
  const positions: Position[] = (raw.positions ?? []).map((p: any) => ({
    id: String(p.id), symbol: String(p.symbol), side: p.side === 'SELL' ? 'SELL' : 'BUY', lots: Number(p.volume), entry: Number(p.openPrice),
    sl: n(p.slPrice), tp: n(p.tpPrice), openedAt: Number(p.openTime), pl: Number(p.netProfit ?? p.profit ?? 0)
  }));
  const pending = (raw.pending ?? []).map((o: any) => ({
    id: String(o.id), symbol: String(o.symbol), side: o.side === 'SELL' ? 'SELL' as const : 'BUY' as const, kind: o.type === 'STOP' ? 'STOP' as const : 'LIMIT' as const,
    lots: Number(o.volume), price: Number(o.activationPrice), sl: n(o.slPrice), tp: n(o.tpPrice)
  }));
  const s = raw.summary ?? {};
  return { book: { ...emptyBook(), positions, pending }, balance: Number(s.balance) || 0, equity: Number(s.equity) || 0, free: Number(s.freeFunds) || 0 };
}

/** The request for a new order. Levels that are not set are left out. */
export function orderBody(o: NewOrder): TradeBody {
  const stops = { ...(o.sl !== null ? { sl: o.sl } : {}), ...(o.tp !== null ? { tp: o.tp } : {}) };
  return o.kind === 'MARKET'
    ? { op: 'open', symbol: o.symbol, side: o.side, volume: o.lots, ...stops }
    : { op: 'pending', type: o.kind, symbol: o.symbol, side: o.side, volume: o.lots, price: o.price, ...stops };
}
