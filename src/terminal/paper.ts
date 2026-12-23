import { instrument, profitUsd } from './instruments';

/** Paper trading: orders are only numbers in this browser. Nothing is sent anywhere. */
export type Side = 'BUY' | 'SELL';
export type OrderKind = 'MARKET' | 'LIMIT' | 'STOP';
export interface Position { id: string; symbol: string; side: Side; lots: number; entry: number; sl: number | null; tp: number | null; openedAt: number; pl?: number }   // pl: the platform's own figure, for real positions
export interface Pending { id: string; symbol: string; side: Side; kind: 'LIMIT' | 'STOP'; lots: number; price: number; sl: number | null; tp: number | null }
export interface Closed extends Position { exit: number; net: number; reason: 'Manual' | 'Stop loss' | 'Take profit'; closedAt: number }
export interface Book { positions: Position[]; pending: Pending[]; closed: Closed[]; next: number }
export interface Quote { bid: number; ask: number }
export interface NewOrder { symbol: string; side: Side; kind: OrderKind; lots: number; price: number | null; sl: number | null; tp: number | null }

export const emptyBook = (): Book => ({ positions: [], pending: [], closed: [], next: 1 });

/** Why an order cannot be accepted, or null when it is fine. */
export function check(o: NewOrder, q: Quote): string | null {
  const { volMin, volMax } = instrument(o.symbol);
  if (!(o.lots >= volMin) || o.lots > volMax) return `Volume must be between ${volMin} and ${volMax} lots`;
  const market = o.side === 'BUY' ? q.ask : q.bid;
  if (!Number.isFinite(market)) return 'No price for this symbol yet, try again in a moment';
  if (o.kind !== 'MARKET') {
    if (!o.price || o.price <= 0) return 'Enter a price';
    const below = o.price < market;
    if (o.kind === 'LIMIT' && below !== (o.side === 'BUY')) return `A ${o.side.toLowerCase()} limit must be ${o.side === 'BUY' ? 'below' : 'above'} the current price`;
    if (o.kind === 'STOP' && below === (o.side === 'BUY')) return `A ${o.side.toLowerCase()} stop must be ${o.side === 'BUY' ? 'above' : 'below'} the current price`;
  }
  const at = o.kind === 'MARKET' ? market : o.price!;
  const up = o.side === 'BUY';
  if (o.sl !== null && (up ? o.sl >= at : o.sl <= at)) return `Stop loss must be ${up ? 'below' : 'above'} the entry`;
  if (o.tp !== null && (up ? o.tp <= at : o.tp >= at)) return `Take profit must be ${up ? 'above' : 'below'} the entry`;
  return null;
}

export function place(book: Book, o: NewOrder, q: Quote, now = Date.now()): Book {
  const id = `P${book.next}`;
  if (o.kind === 'MARKET') {
    const entry = o.side === 'BUY' ? q.ask : q.bid;
    return { ...book, next: book.next + 1, positions: [...book.positions, { id, symbol: o.symbol, side: o.side, lots: o.lots, entry, sl: o.sl, tp: o.tp, openedAt: now }] };
  }
  return { ...book, next: book.next + 1, pending: [...book.pending, { id, symbol: o.symbol, side: o.side, kind: o.kind, lots: o.lots, price: o.price!, sl: o.sl, tp: o.tp }] };
}

export const exitPrice = (p: { side: Side }, q: Quote) => (p.side === 'BUY' ? q.bid : q.ask);
// 0 while a price is still on its way
export const openProfit = (p: Position, q: Quote) => p.pl ?? (profitUsd(p.symbol, p.side, p.lots, p.entry, exitPrice(p, q)) || 0);

export function close(book: Book, id: string, q: Quote, reason: Closed['reason'] = 'Manual', at?: number, now = Date.now()): Book {
  const p = book.positions.find(x => x.id === id);
  if (!p) return book;
  const exit = at ?? exitPrice(p, q);
  if (!Number.isFinite(profitUsd(p.symbol, p.side, p.lots, p.entry, exit))) return book;   // no live price: keep it open
  return { ...book, positions: book.positions.filter(x => x.id !== id), closed: [{ ...p, exit, net: profitUsd(p.symbol, p.side, p.lots, p.entry, exit), reason, closedAt: now }, ...book.closed].slice(0, 200) };
}

/** Move a stop or target; ignored if the new level is on the wrong side of the current price. */
export function setStop(book: Book, id: string, role: 'sl' | 'tp', value: number | null, q: Quote): Book {
  return {
    ...book,
    positions: book.positions.map(p => {
      if (p.id !== id) return p;
      const v = value === null ? null : Number(value.toFixed(instrument(p.symbol).digits));
      const now = exitPrice(p, q), up = p.side === 'BUY';
      if (v !== null && (role === 'sl' ? (up ? v >= now : v <= now) : (up ? v <= now : v >= now))) return p;
      return { ...p, [role]: v };
    })
  };
}

/** Move a pending order. Its stop and target keep their distance, and limit/stop follows the side of the market it lands on. */
export function movePending(book: Book, id: string, value: number, q: Quote): Book {
  return {
    ...book,
    pending: book.pending.map(o => {
      if (o.id !== id || !(value > 0)) return o;
      const d = instrument(o.symbol).digits, price = Number(value.toFixed(d)), shift = price - o.price;
      const move = (v: number | null) => (v === null ? null : Number((v + shift).toFixed(d)));
      const below = price < (o.side === 'BUY' ? q.ask : q.bid);
      return { ...o, price, sl: move(o.sl), tp: move(o.tp), kind: below === (o.side === 'BUY') ? 'LIMIT' : 'STOP' };
    })
  };
}

/** Set a pending order's stop or target; ignored if it is on the wrong side of the order price. */
export function setPendingStop(book: Book, id: string, role: 'sl' | 'tp', value: number | null): Book {
  return {
    ...book,
    pending: book.pending.map(o => {
      if (o.id !== id) return o;
      const v = value === null ? null : Number(value.toFixed(instrument(o.symbol).digits));
      const below = (role === 'sl') === (o.side === 'BUY');   // a buy's stop and a sell's target sit under the price
      if (v !== null && (below ? v >= o.price : v <= o.price)) return o;
      return { ...o, [role]: v };
    })
  };
}

/** Apply a price update: fill pending orders, then trigger stops and targets. */
export function step(book: Book, quoteOf: (symbol: string) => Quote, now = Date.now()): Book {
  let b = book;
  for (const o of book.pending) {
    const q = quoteOf(o.symbol), market = o.side === 'BUY' ? q.ask : q.bid;
    const down = o.side === 'BUY' ? o.kind === 'LIMIT' : o.kind === 'STOP';
    if (!Number.isFinite(market) || (down ? market > o.price : market < o.price)) continue;
    b = { ...b, pending: b.pending.filter(x => x.id !== o.id), positions: [...b.positions, { id: o.id, symbol: o.symbol, side: o.side, lots: o.lots, entry: o.kind === 'LIMIT' ? o.price : market, sl: o.sl, tp: o.tp, openedAt: now }] };
  }
  for (const p of b.positions) {
    const q = quoteOf(p.symbol), x = exitPrice(p, q), up = p.side === 'BUY';
    if (p.sl !== null && (up ? x <= p.sl : x >= p.sl)) b = close(b, p.id, q, 'Stop loss', x, now);
    else if (p.tp !== null && (up ? x >= p.tp : x <= p.tp)) b = close(b, p.id, q, 'Take profit', p.tp, now);
  }
  return b;
}
