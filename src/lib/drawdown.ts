import type { Account, Trade } from '../types';

/**
 * Drawdown guard maths. Pure functions, no React.
 * The firm's own dashboard is the official figure: Orbit only knows closed trades, plus the equity at the last sync
 * when the broker API provides it.
 */
export type MaxType = 'static' | 'trailing_lock' | 'trailing';
export type DailyBasis = 'day' | 'initial';

export const DEFAULTS = { resetTime: '17:00', resetTz: 'America/New_York', maxType: 'static' as MaxType, basis: 'day' as DailyBasis, caution: 50, danger: 25 };

export const TIMEZONES = [
  { id: 'America/New_York', label: 'New York (ET)' },
  { id: 'UTC', label: 'UTC' },
  { id: 'Europe/London', label: 'London' },
  { id: 'Europe/Athens', label: 'Athens (common broker server time)' },
  { id: 'Asia/Kolkata', label: 'India (IST)' }
];

/** Offset of a time zone from UTC at a given instant, in ms. */
function offsetMs(at: number, tz: string): number {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(at));
  const v = (t: string) => Number(p.find(x => x.type === t)!.value);
  return Date.UTC(v('year'), v('month') - 1, v('day'), v('hour'), v('minute'), v('second')) - Math.floor(at / 1000) * 1000;
}

/** The instant that reads as hh:mm on the given calendar day in that zone (follows daylight saving). */
function zoned(y: number, m: number, d: number, hh: number, mm: number, tz: string): number {
  const wall = Date.UTC(y, m, d, hh, mm);
  const first = wall - offsetMs(wall, tz);
  return wall - offsetMs(first, tz);
}

export function resetWindow(now: number, time: string = DEFAULTS.resetTime, tz: string = DEFAULTS.resetTz): { last: number; next: number } {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  const [hh, mm] = m && Number(m[1]) < 24 && Number(m[2]) < 60 ? [Number(m[1]), Number(m[2])] : [17, 0];
  const local = new Date(now + offsetMs(now, tz));
  const at = (shift: number) => zoned(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + shift, hh, mm, tz);
  return at(0) <= now ? { last: at(0), next: at(1) } : { last: at(-1), next: at(0) };
}

export type Zone = 'safe' | 'caution' | 'danger' | 'breached';

export interface Limit { floor: number; amount: number; room: number; leftPct: number }

export interface Drawdown {
  zone: Zone;
  available: number;            // money that can still be lost before the closer limit is hit
  leftPct: number;              // 0-100, the tighter of the two limits
  binding: 'daily' | 'max';
  daily: Limit | null;
  max: Limit | null;
  equity: number;
  liveEquity: boolean;          // false = the API gave no equity, so open trades are not counted
  dayStart: number;
  dayStartManual: boolean;
  todayNet: number;
  floating: { loss: number; limit: number } | null;
  last: number;
  next: number;
}

export function computeDrawdown(a: Account, trades: Trade[], now = Date.now()): Drawdown | null {
  const initial = a.initialBalance > 0 ? a.initialBalance : a.balance;
  if (!(initial > 0) || (!a.ruleDailyPct && !a.ruleMaxPct)) return null;
  const { last, next } = resetWindow(now, a.ruleResetTime ?? DEFAULTS.resetTime, a.ruleResetTz ?? DEFAULTS.resetTz);
  const mine = trades.filter(t => t.accountId === a.id);
  const todayNet = mine.reduce((s, t) => (Date.parse(t.closeTime) >= last ? s + t.net : s), 0);

  const liveEquity = typeof a.equity === 'number' && a.equity > 0;
  const equity = liveEquity ? a.equity! : a.balance;

  // day-start value: what the user copied from the firm (valid until the next reset), else balance before today's closed trades
  const manual = a.dayStartValue !== undefined && a.dayStartValue > 0 && a.dayStartAt !== undefined && Date.parse(a.dayStartAt) >= last;
  const dayStart = manual ? a.dayStartValue! : a.balance - todayNet;

  const limit = (floor: number, amount: number): Limit => {
    const room = Math.max(0, equity - floor);
    return { floor, amount, room, leftPct: amount > 0 ? Math.max(0, Math.min(100, (room / amount) * 100)) : 0 };
  };

  let daily: Limit | null = null;
  if (a.ruleDailyPct) {
    const amount = ((a.ruleDailyBasis ?? DEFAULTS.basis) === 'initial' ? initial : dayStart) * (a.ruleDailyPct / 100);
    daily = limit(dayStart - amount, amount);
  }

  let max: Limit | null = null;
  if (a.ruleMaxPct) {
    const amount = initial * (a.ruleMaxPct / 100);
    const type = a.ruleMaxType ?? DEFAULTS.maxType;
    let floor = initial - amount;
    if (type !== 'static') {
      // highest point reached: closed-trade balance, today's balance/equity, and the highest equity seen by sync
      let run = initial, peak = initial;
      for (const t of [...mine].sort((x, y) => Date.parse(x.closeTime) - Date.parse(y.closeTime))) { run += t.net; if (run > peak) peak = run; }
      peak = Math.max(peak, a.balance, equity, a.peakEquity ?? 0);
      floor = peak - amount;
      if (type === 'trailing_lock') floor = Math.min(floor, initial);
    }
    max = limit(floor, amount);
  }

  const binding: 'daily' | 'max' = daily && (!max || daily.room <= max.room) ? 'daily' : 'max';
  const available = (binding === 'daily' ? daily! : max!).room;
  const leftPct = Math.min(daily?.leftPct ?? 100, max?.leftPct ?? 100);
  const zone: Zone = leftPct <= 0 || a.status === 'failed' ? 'breached'
    : leftPct < (a.ruleDangerPct ?? DEFAULTS.danger) ? 'danger'
    : leftPct < (a.ruleCautionPct ?? DEFAULTS.caution) ? 'caution' : 'safe';
  const floating = a.ruleFloatPct ? { loss: Math.max(0, a.balance - equity), limit: initial * (a.ruleFloatPct / 100) } : null;

  return { zone, available: zone === 'breached' ? 0 : available, leftPct: zone === 'breached' ? 0 : leftPct, binding, daily, max, equity, liveEquity, dayStart, dayStartManual: manual, todayNet, floating, last, next };
}
