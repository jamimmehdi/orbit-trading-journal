import type { Account } from '../types';

/**
 * Turns the challenge rules you set on an account (percentages of the starting balance) into the amounts the app shows:
 * profit target, max-loss buffer and today's remaining daily loss.
 *
 * These are estimates from your CLOSED trades and balance. Your firm may measure daily loss from equity (including open
 * trades) and reset it at a different time, so always trust the firm's own dashboard for the official figure.
 */
export function applyRules(a: Account, todayNet: number): Account {
  const base = a.initialBalance > 0 ? a.initialBalance : a.balance;
  if (!(base > 0) || (!a.ruleTargetPct && !a.ruleDailyPct && !a.ruleMaxPct)) return a;
  const out: Account = { ...a };
  if (a.ruleTargetPct) out.profitTarget = base * (1 + a.ruleTargetPct / 100);
  if (a.ruleMaxPct) {
    const buffer = base * (a.ruleMaxPct / 100);
    out.maxDrawdownBuffer = buffer;
    out.maxDrawdownLeft = Math.max(0, a.balance - (base - buffer));   // static floor: starting balance minus the allowed loss
  }
  if (a.ruleDailyPct) {
    const limit = base * (a.ruleDailyPct / 100);
    out.dailyLossLimit = limit;
    out.dailyDrawdownLeft = Math.max(0, limit - Math.max(0, -todayNet));
  }
  return out;
}
