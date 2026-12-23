export type AccountStatus = 'active' | 'passed' | 'failed' | 'funded';
export type CloseReason = 'TAKE_PROFIT' | 'STOP_LOSS' | 'MANUAL' | 'OTHER';
export type Side = 'BUY' | 'SELL';
export type PlanFollowed = 'yes' | 'partly' | 'no';

export interface Account {
  id: string;            // platform account id
  login: string;
  nickname: string;
  challenge: string;     // e.g. "Two Step"
  phase: number;         // current phase (1-based)
  phases: number;        // total evaluation phases before funded
  status: AccountStatus;
  statusDetail?: string; // e.g. "target reached", "max drawdown"
  balance: number;
  initialBalance: number;
  currency: string;
  profitTarget?: number; // absolute equity target
  dailyDrawdownLeft?: number;
  dailyLossLimit?: number; // absolute daily loss allowed (derived from ruleDailyPct)
  maxDrawdownLeft?: number;
  maxDrawdownBuffer?: number;
  ruleTargetPct?: number;  // challenge rules you set per account, as % of the starting balance
  ruleDailyPct?: number;
  ruleMaxPct?: number;
  ruleMaxType?: 'static' | 'trailing_lock' | 'trailing';
  ruleDailyBasis?: 'day' | 'initial';
  ruleResetTime?: string;  // HH:MM in ruleResetTz
  ruleResetTz?: string;
  ruleCautionPct?: number; // zone thresholds: % of the limit still left
  ruleDangerPct?: number;
  ruleFloatPct?: number;   // max open (floating) loss, % of the starting balance
  dayStartValue?: number;  // today's day-start value copied from the firm's dashboard
  dayStartAt?: string;     // when it was entered (ISO); ignored after the next reset
  equity?: number;         // equity at the last sync, when the API provides it
  peakEquity?: number;
  lastSyncAt?: string;     // ISO
  tokenExpiresAt?: string; // when the Match-Trader API token stops working (ISO)
  tokenStatus?: 'ok' | 'invalid';
  startedAt?: string;
  archived: boolean;
  enabled: boolean;      // added to Orbit in Settings. Everything is stored; only added accounts are shown.
  groupId?: string;      // shared by the linked phases of one challenge attempt (Phase 1 -> Phase 2 -> funded)
  sample?: boolean;      // made-up example account (demo mode only)
  note?: string;
  lastSync?: string;
}

/** The editable challenge rules. null = not set / rule does not apply. */
export interface RuleSet {
  ruleTargetPct?: number | null;
  ruleDailyPct?: number | null;
  ruleMaxPct?: number | null;
  ruleMaxType?: 'static' | 'trailing_lock' | 'trailing' | null;
  ruleDailyBasis?: 'day' | 'initial' | null;
  ruleResetTime?: string | null;
  ruleResetTz?: string | null;
  ruleCautionPct?: number | null;
  ruleDangerPct?: number | null;
  ruleFloatPct?: number | null;
  dayStartValue?: number | null;
  dayStartAt?: string | null;
}

export interface Trade {
  id: string;
  accountId: string;
  symbol: string;
  side: Side;
  volume: number;
  openTime: string;      // ISO
  closeTime: string;     // ISO
  openPrice: number;
  closePrice: number;
  sl: number | null;
  tp: number | null;
  commission: number;
  swap: number;
  profit: number;
  net: number;
  reason: CloseReason;
  // journal fields
  tags: string[];
  notes: string;
  review: string;
  emotion: number | null;
  followedPlan: PlanFollowed | null;
  mistake: string | null;
  chartLink: string;
}

export type TradePatch = Partial<Pick<Trade, 'tags' | 'notes' | 'review' | 'emotion' | 'followedPlan' | 'mistake' | 'chartLink'>>;

export interface JournalDay {
  accountId: string;     // journal entries belong to one account
  date: string;          // YYYY-MM-DD
  plan: string;
  review: string;
  improve: string;
  mood: number | null;
  maxLoss: string;
  maxTrades: string;
  rules: boolean[];
}
