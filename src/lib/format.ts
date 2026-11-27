// Display time zone for the whole app (India time). Change here to change everywhere.
export const TZ = 'Asia/Kolkata';

/**
 * The account number you see on your platform is the trading LOGIN. The platform's own "account id" is an internal
 * number you never see, so everything shown in Orbit uses the login (falling back to the id if there is none).
 */
export const acctNo = (a: { id: string; login?: string }): string => (a.login && a.login.trim() ? a.login.trim() : a.id);

export function money(n: number, opts: { sign?: boolean; decimals?: number } = {}): string {
  const d = opts.decimals ?? 2;
  const abs = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  if (n < 0) return `-$${abs}`;
  return `${opts.sign ? '+' : ''}$${abs}`;
}

export function pct(n: number, decimals = 0): string {
  return `${n.toFixed(decimals)}%`;
}

export function num(n: number, decimals = 2): string {
  return n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export function price(n: number): string {
  // keep up to 2 decimals, drop trailing zeros
  return n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

const dayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: 'short' });
const timeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
const longFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hour12: false });
const ymdFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });

const wdFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' });
/** 0 = Monday ... 6 = Sunday in the display time zone */
export const weekdayOf = (iso: string): number => ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(wdFmt.format(new Date(iso)));
export const fmtDay =(iso: string) => dayFmt.format(new Date(iso));
export const fmtTime = (iso: string) => timeFmt.format(new Date(iso));
export const fmtDateTime = (iso: string) => `${fmtDay(iso)} ${fmtTime(iso)}`;
export const fmtLong = (iso: string) => longFmt.format(new Date(iso));
export const hourOf = (iso: string) => Number(hourFmt.format(new Date(iso)).slice(0, 2)) % 24;
/** Local (display time zone) calendar day, YYYY-MM-DD */
export const dayKey = (iso: string) => ymdFmt.format(new Date(iso));

export function duration(fromIso: string, toIso: string): string {
  const s = Math.max(0, Math.round((new Date(toIso).getTime() - new Date(fromIso).getTime()) / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${String(sec).padStart(2, '0')}s`;
  return `${sec}s`;
}

export function secondsToText(s: number): string {
  const m = Math.floor(s / 60), sec = Math.round(s % 60);
  return m > 0 ? `${m}m ${String(sec).padStart(2, '0')}s` : `${sec}s`;
}

export const reasonLabel: Record<string, string> = {
  TAKE_PROFIT: 'Take profit', STOP_LOSS: 'Stop loss', MANUAL: 'Manual close', OTHER: 'Other'
};
