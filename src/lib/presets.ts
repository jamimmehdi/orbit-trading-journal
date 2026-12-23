import type { RuleSet } from '../types';

/**
 * Generic starting points for the rules form. They are not any firm's rules: every value stays editable
 * and should be set to match the user's own account.
 */
export interface Preset { id: string; label: string; phases: { label: string; rules: RuleSet }[] }

const base = { ruleResetTime: '17:00', ruleResetTz: 'America/New_York', ruleDailyBasis: 'day' as const, ruleMaxType: 'static' as const };
const rules = (target: number | null, daily: number | null, max: number, extra: Partial<RuleSet> = {}): RuleSet =>
  ({ ...base, ruleTargetPct: target, ruleDailyPct: daily, ruleMaxPct: max, ruleFloatPct: null, ...extra });
const phases = (...r: [string, RuleSet][]) => r.map(([label, rs]) => ({ label, rules: rs }));
const trail = { ruleMaxType: 'trailing' as const };
const lock = { ruleMaxType: 'trailing_lock' as const };

export const PRESETS: Preset[] = [
  { id: 'one-step', label: 'One step: 3% daily, 6% max', phases: phases(['Evaluation', rules(10, 3, 6)], ['Funded', rules(null, 3, 6)]) },
  { id: 'two-step-4', label: 'Two step: 4% daily, 10% max', phases: phases(['Phase 1', rules(8, 4, 10)], ['Phase 2', rules(5, 4, 10)], ['Funded', rules(null, 4, 10)]) },
  { id: 'two-step-5', label: 'Two step: 5% daily, 10% max', phases: phases(['Phase 1', rules(10, 5, 10)], ['Phase 2', rules(5, 5, 10)], ['Funded', rules(null, 5, 10)]) },
  { id: 'trailing', label: 'Trailing: 3% daily, 5% max', phases: phases(['Evaluation', rules(5, 3, 5, trail)], ['Funded', rules(null, 3, 5, trail)]) },
  { id: 'no-daily', label: 'No daily limit: 6% max, trailing to start balance', phases: phases(['Evaluation', rules(5, null, 6, lock)], ['Funded', rules(null, null, 6, lock)]) }
];
