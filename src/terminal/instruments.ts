export type Group = 'FX' | 'Crypto' | 'Commodities' | 'Indices';
export interface Instrument {
  symbol: string;
  name: string;
  group: Group;
  base: string;       // for FX: the two currencies; otherwise the asset
  quote: string;      // currency profit is made in
  digits: number;
  pip: number;        // unit used for stop and target distances
  contract: number;   // units per 1.00 lot
  leverage: number;
  commission: number; // USD per lot
  start: number;      // simulated starting price
  step: number;       // typical simulated move per second
  spread: number;
  volMin: number;
  volMax: number;
  volStep: number;
}

// The values below are placeholders for the simulator. A connected platform supplies its own symbols, spreads and margin.
const CCY: Record<string, [name: string, usd: number]> = {
  EUR: ['Euro', 1.0845], GBP: ['British Pound', 1.271], AUD: ['Australian Dollar', 0.642], NZD: ['New Zealand Dollar', 0.581],
  USD: ['US Dollar', 1], CAD: ['Canadian Dollar', 1 / 1.405], CHF: ['Swiss Franc', 1 / 0.885], JPY: ['Japanese Yen', 1 / 151.2]
};
const PAIRS = 'EURUSD GBPUSD USDJPY USDCHF USDCAD AUDUSD NZDUSD EURGBP EURJPY EURCHF EURCAD EURAUD EURNZD GBPJPY GBPCHF GBPCAD GBPAUD GBPNZD AUDJPY AUDCHF AUDCAD AUDNZD NZDJPY NZDCHF NZDCAD CADJPY CADCHF CHFJPY'.split(' ');

const fx: Instrument[] = PAIRS.map((symbol, i) => {
  const base = symbol.slice(0, 3), quote = symbol.slice(3), jpy = quote === 'JPY';
  const start = Number((CCY[base][1] / CCY[quote][1]).toFixed(jpy ? 3 : 5)), pip = jpy ? 0.01 : 0.0001;
  return { symbol, name: `${CCY[base][0]} vs ${CCY[quote][0]}`, group: 'FX', base, quote, digits: jpy ? 3 : 5, pip, contract: 100000, leverage: 50, commission: 2, volMin: 0.01, volMax: 100, volStep: 0.01, start, step: start * 0.000035, spread: pip * (i < 7 ? 0.4 : 1.4) };
});

const other = (symbol: string, name: string, group: Group, quote: string, digits: number, pip: number, contract: number, leverage: number, commission: number, start: number, spread: number): Instrument =>
  ({ symbol, name, group, base: symbol, quote, digits, pip, contract, leverage, commission, start, step: start * 0.00006, spread, volMin: 0.01, volMax: 100, volStep: 0.01 });

export const INSTRUMENTS: Instrument[] = [
  ...fx,
  other('BTCUSD', 'Bitcoin', 'Crypto', 'USD', 1, 1, 1, 2, 0, 96500, 18),
  other('ETHUSD', 'Ether', 'Crypto', 'USD', 2, 0.1, 1, 2, 0, 3420, 1.2),
  other('SOLUSD', 'Solana', 'Crypto', 'USD', 2, 0.01, 10, 2, 0, 195, 0.12),
  other('XRPUSD', 'XRP', 'Crypto', 'USD', 4, 0.0001, 1000, 2, 0, 2.21, 0.002),
  other('XAUUSD', 'Gold', 'Commodities', 'USD', 2, 0.1, 100, 20, 2, 2645, 0.25),
  other('XAGUSD', 'Silver', 'Commodities', 'USD', 3, 0.01, 5000, 20, 2, 31.2, 0.02),
  other('USOIL', 'WTI Crude Oil', 'Commodities', 'USD', 2, 0.01, 1000, 20, 2, 70.4, 0.04),
  other('UKOIL', 'Brent Crude Oil', 'Commodities', 'USD', 2, 0.01, 1000, 20, 2, 74.1, 0.04),
  other('NAS100', 'US Tech 100', 'Indices', 'USD', 1, 1, 1, 20, 0, 20850, 1.5),
  other('US30', 'Dow Jones 30', 'Indices', 'USD', 1, 1, 1, 20, 0, 43900, 2.5),
  other('SPX500', 'S&P 500', 'Indices', 'USD', 1, 0.1, 10, 20, 0, 6040, 0.5),
  other('GER40', 'Germany 40', 'Indices', 'EUR', 1, 1, 1, 20, 0, 19900, 1.5),
  other('UK100', 'UK 100', 'Indices', 'GBP', 1, 1, 1, 20, 0, 8150, 1.2),
  other('JP225', 'Japan 225', 'Indices', 'JPY', 0, 1, 100, 20, 0, 38900, 8),
  other('FRA40', 'France 40', 'Indices', 'EUR', 1, 1, 1, 20, 0, 7280, 1.2)
];

const SIMULATED = [...INSTRUMENTS];
export const POPULAR = 'EURUSD GBPUSD USDJPY XAUUSD XAGUSD USOIL NAS100 US30 SPX500 GER40 BTCUSD ETHUSD'.split(' ');
const grouped = () => (['FX', 'Crypto', 'Popular', 'Commodities', 'Indices'] as const)
  .map(id => ({ id: id as string, symbols: id === 'Popular' ? POPULAR.filter(s => INSTRUMENTS.some(i => i.symbol === s)) : INSTRUMENTS.filter(i => i.group === id).map(i => i.symbol) }))
  .filter(g => g.symbols.length);
export const GROUPS: { id: string; symbols: string[] }[] = grouped();

export const instrument = (symbol: string): Instrument => INSTRUMENTS.find(i => i.symbol === symbol) ?? INSTRUMENTS[0];

/** Latest mid prices, written by the price feed. */
export const marks = new Map(INSTRUMENTS.map(i => [i.symbol, i.start]));

/** Swap the instrument list: the connected platform's symbols, or (no argument) the simulator's. */
export function setInstruments(list: Instrument[] = SIMULATED) {
  INSTRUMENTS.splice(0, INSTRUMENTS.length, ...list);
  GROUPS.splice(0, GROUPS.length, ...grouped());
  marks.clear();
  for (const i of list) if (Number.isFinite(i.start)) marks.set(i.symbol, i.start);
}

/** How many USD one unit of a currency is worth. */
export function usdPer(ccy: string): number {
  if (ccy === 'USD') return 1;
  // found by currencies, not by name, because platforms add suffixes to symbols
  const pair = (base: string, quote: string) => INSTRUMENTS.find(i => i.group === 'FX' && i.base === base && i.quote === quote);
  const direct = pair(ccy, 'USD'), inverse = pair('USD', ccy);
  if (direct) return marks.get(direct.symbol) ?? NaN;   // NaN until its first price arrives
  return inverse ? 1 / (marks.get(inverse.symbol) ?? NaN) : 1;
}

export function profitUsd(symbol: string, side: 'BUY' | 'SELL', lots: number, entry: number, exit: number): number {
  const i = instrument(symbol);
  return (side === 'BUY' ? exit - entry : entry - exit) * i.contract * lots * usdPer(i.quote);
}
/** Position value in USD. */
export function notionalUsd(symbol: string, lots: number, price: number): number {
  const i = instrument(symbol);
  return price * i.contract * lots * usdPer(i.quote);
}
/** Estimated margin; 0 when the symbol's leverage is unknown (the platform then decides). */
export const marginUsd = (symbol: string, lots: number, price: number) => { const { leverage } = instrument(symbol); return leverage ? notionalUsd(symbol, lots, price) / leverage : 0; };

export function clampLots(v: number, symbol?: string): number {
  const { volMin, volMax, volStep } = symbol ? instrument(symbol) : { volMin: 0.01, volMax: 100, volStep: 0.01 };
  return Number(Math.min(volMax, Math.max(volMin, Math.round(v / volStep) * volStep)).toFixed(4));
}
/** Lots that would lose `riskUsd` if a stop `pips` away is hit. Rounded down so the risk is never exceeded. */
export function lotsForRisk(symbol: string, riskUsd: number, pips: number): number {
  const i = instrument(symbol), perLot = pips * i.pip * i.contract * usdPer(i.quote);
  return perLot > 0 ? Math.min(i.volMax, Number((Math.floor(riskUsd / perLot / i.volStep + 1e-9) * i.volStep).toFixed(4))) : 0;
}
