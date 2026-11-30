export type AccountStatus = 'active' | 'passed' | 'failed' | 'funded';
export type CloseReason = 'TAKE_PROFIT' | 'STOP_LOSS' | 'MANUAL' | 'OTHER';
export type Side = 'BUY' | 'SELL';
export type PlanFollowed = 'yes' | 'partly' | 'no';

export interface Account {
  id: string;            // platform account id
  login: string;
  nickname: string;
  challenge: string;     // e.g. "Two Step Pro"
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
