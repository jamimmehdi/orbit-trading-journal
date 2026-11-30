import type { Account, JournalDay, Trade } from '../types';

/* eslint-disable @typescript-eslint/no-explicit-any */
const n = (v: any): number => (v === null || v === undefined ? 0 : Number(v));
const nn = (v: any): number | null => (v === null || v === undefined ? null : Number(v));

export function rowToAccount(r: any): Account {
  return {
    id: r.id, login: r.login ?? '', nickname: r.nickname || `Account ${r.login || r.id}`, challenge: r.challenge ?? '',
    phase: r.phase ?? 1, phases: r.phases ?? 1, status: r.status, statusDetail: r.status_detail ?? undefined,
    balance: n(r.balance), initialBalance: n(r.initial_balance), currency: r.currency ?? 'USD',
    profitTarget: nn(r.profit_target) ?? undefined, dailyDrawdownLeft: nn(r.daily_drawdown_left) ?? undefined,
    maxDrawdownLeft: nn(r.max_drawdown_left) ?? undefined, maxDrawdownBuffer: nn(r.max_drawdown_buffer) ?? undefined,
    startedAt: r.started_at ?? undefined, archived: !!r.archived, enabled: !!r.enabled, groupId: r.group_id ?? undefined, note: r.note ?? undefined,
    ruleTargetPct: nn(r.rule_target_pct) ?? undefined, ruleDailyPct: nn(r.rule_daily_pct) ?? undefined, ruleMaxPct: nn(r.rule_max_pct) ?? undefined,
    tokenExpiresAt: r.token_expires_at ?? undefined, tokenStatus: r.token_status === 'invalid' ? 'invalid' : 'ok',
    lastSync: r.last_sync ? new Date(r.last_sync).toLocaleString() : undefined
  };
}

export function rowToTrade(r: any): Trade {
  return {
    id: r.id, accountId: r.account_id, symbol: r.symbol, side: r.side, volume: n(r.volume),
    openTime: r.open_time, closeTime: r.close_time, openPrice: n(r.open_price), closePrice: n(r.close_price),
    sl: nn(r.sl), tp: nn(r.tp), commission: n(r.commission), swap: n(r.swap), profit: n(r.profit), net: n(r.net),
    reason: r.reason ?? 'OTHER', tags: r.tags ?? [], notes: r.notes ?? '', review: r.review ?? '',
    emotion: r.emotion ?? null, followedPlan: r.followed_plan ?? null, mistake: r.mistake ?? null, chartLink: r.chart_link ?? ''
  };
}

export function patchToRow(p: Partial<Trade>): Record<string, unknown> {
  const m: Record<string, string> = { followedPlan: 'followed_plan', chartLink: 'chart_link' };
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p)) out[m[k] ?? k] = v;
  return out;
}

export function rowToDay(r: any): JournalDay {
  return {
    accountId: r.account_id ?? '', date: r.date, plan: r.plan ?? '', review: r.review ?? '', improve: r.improve ?? '', mood: r.mood ?? null,
    maxLoss: r.max_loss ?? '', maxTrades: r.max_trades ?? '', rules: Array.isArray(r.rules) ? r.rules : []
  };
}

export function dayToRow(d: JournalDay): Record<string, unknown> {
  return { account_id: d.accountId, date: d.date, plan: d.plan, review: d.review, improve: d.improve, mood: d.mood, max_loss: d.maxLoss, max_trades: d.maxTrades, rules: d.rules };
}
