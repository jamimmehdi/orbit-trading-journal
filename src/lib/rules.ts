import type { Account, Trade } from '../types';
import { computeDrawdown } from './drawdown';

/**
 * Turns the challenge rules on an account into the amounts the app shows: profit target, max-loss room and today's
 * remaining daily loss. The daily figure follows the firm's reset time (see drawdown.ts).
 */
export function applyRules(a: Account, trades: Trade[], now = Date.now()): Account {
  const base = a.initialBalance > 0 ? a.initialBalance : a.balance;
  if (!(base > 0) || (!a.ruleTargetPct && !a.ruleDailyPct && !a.ruleMaxPct)) return a;
  const out: Account = { ...a };
  if (a.ruleTargetPct) out.profitTarget = base * (1 + a.ruleTargetPct / 100);
  const d = computeDrawdown(a, trades, now);
  if (d?.max) { out.maxDrawdownBuffer = d.max.amount; out.maxDrawdownLeft = d.max.room; }
  if (d?.daily) { out.dailyLossLimit = d.daily.amount; out.dailyDrawdownLeft = d.daily.room; }
  return out;
}
