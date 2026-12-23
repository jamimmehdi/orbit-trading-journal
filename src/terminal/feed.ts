import { simSource, type Source } from './simFeed';

/** The price source behind the terminal: the simulator, or the connected platform. Set before the screen mounts. */
let active: Source = simSource;
export const setSource = (s: Source = simSource) => { active = s; };
export const source = () => active;
export const lastPrice = (s: string) => active.lastPrice(s);
export const quote = (s: string) => active.quote(s);
export const changePct = (s: string) => active.changePct(s);
export const onTick = (fn: () => void) => active.onTick(fn);
/** A price for the screen, or a dash while it is on its way. */
export const show = (v: number, digits: number) => (Number.isFinite(v) ? v.toFixed(digits) : '—');
