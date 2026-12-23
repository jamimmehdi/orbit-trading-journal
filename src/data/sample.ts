import type { Account, Trade } from '../types';

// Demo data only: every account and trade here is invented. It is what you see when no Supabase keys are set.
export const sampleAccounts: Account[] = ([
  {
    id: '100001', login: '500001', nickname: 'Main challenge', challenge: 'Two Step', phase: 1, phases: 2,
    status: 'active', balance: 5330.44, initialBalance: 5000, currency: 'USD',
    ruleTargetPct: 10, ruleDailyPct: 5, ruleMaxPct: 10, profitTarget: 5500, dailyDrawdownLeft: 210, dailyLossLimit: 250, maxDrawdownLeft: 480, maxDrawdownBuffer: 500,
    startedAt: '2026-11-18', archived: false, note: 'Sample account', lastSync: '2 min ago'
  },
  {
    id: '100002', login: '500002', nickname: 'Starter account', challenge: 'One Step', phase: 1, phases: 1,
    status: 'active', balance: 5000, initialBalance: 5000, currency: 'USD', profitTarget: 5150,
    maxDrawdownLeft: 250, maxDrawdownBuffer: 250, startedAt: '2026-11-02', archived: false,
    note: 'No daily drawdown rule on this challenge', lastSync: '2 min ago'
  },
  {
    id: '900002', login: '400002', nickname: 'Example: passed phase', challenge: 'Two Step', phase: 2, phases: 2,
    status: 'passed', balance: 5262, initialBalance: 5000, currency: 'USD', profitTarget: 5250,
    maxDrawdownLeft: 390, maxDrawdownBuffer: 500, archived: false, sample: true, groupId: 'demo-journey-1', note: 'Sample card - shows a passed account', lastSync: '3 days ago'
  },
  {
    id: '900003', login: '400003', nickname: 'Example: failed account', challenge: 'One Step', phase: 1, phases: 1,
    status: 'failed', statusDetail: 'max drawdown', balance: 4748, initialBalance: 5000, currency: 'USD', profitTarget: 5150,
    maxDrawdownLeft: 0, maxDrawdownBuffer: 250, archived: false, sample: true, note: 'Sample card - failed accounts stay reviewable', lastSync: '9 days ago'
  },
  {
    id: '900004', login: '400004', nickname: 'Example: funded account', challenge: 'Two Step', phase: 3, phases: 2,
    status: 'funded', balance: 5180, initialBalance: 5000, currency: 'USD', maxDrawdownLeft: 480, maxDrawdownBuffer: 500,
    archived: false, sample: true, groupId: 'demo-journey-1', note: 'Sample card - profit split 90%', lastSync: '3 days ago'
  },
  {
    id: '900005', login: '400005', nickname: 'Example: detected, not added', challenge: 'One Step Pro', phase: 1, phases: 1,
    status: 'active', balance: 10000, initialBalance: 10000, currency: 'USD', archived: false, sample: true,
    note: 'Sample card - example account', lastSync: '1 hour ago'
  },
  {
    id: '900006', login: '400006', nickname: 'Example: Phase 1 of a linked journey', challenge: 'Two Step', phase: 1, phases: 2,
    status: 'passed', balance: 5510, initialBalance: 5000, currency: 'USD', archived: false, sample: true, groupId: 'demo-journey-1',
    note: 'Sample card - linked to the Phase 2 example above', lastSync: '12 days ago'
  }
] as Omit<Account, 'enabled'>[]).map(a => ({ enabled: true, ...a }));

type Raw = [string, string, 'BUY' | 'SELL', number, string, string, number, number, number | null, number | null, number, number, number, Trade['reason'], string[]];

// id, symbol, side, volume, openTime, closeTime, openPrice, closePrice, sl, tp, commission, profit, net, reason, tags
const raw: Raw[] = [
  ['S-1001', 'NAS100', 'BUY', 0.2, '2026-11-18T10:02:10Z', '2026-11-18T10:41:30Z', 24100.5, 24162.3, 24060, 24200, 0, 123.6, 123.6, 'MANUAL', ['Trend hold']],
  ['S-1002', 'NAS100', 'SELL', 0.1, '2026-11-18T10:55:02Z', '2026-11-18T11:03:44Z', 24170, 24176.4, 24176.4, 24100, 0, -6.4, -6.4, 'STOP_LOSS', ['Counter-trend']],
  ['S-1003', 'US30', 'SELL', 1, '2026-11-18T11:20:15Z', '2026-11-18T11:27:50Z', 49880, 49842, 49905, 49842, 0, 38, 38, 'TAKE_PROFIT', ['A+ setup']],
  ['S-1004', 'US30', 'SELL', 1, '2026-11-18T11:35:40Z', '2026-11-18T11:38:12Z', 49851, 49863, 49863, 49800, 0, -12, -12, 'STOP_LOSS', ['Late entry']],
  ['S-1005', 'XAUUSD', 'BUY', 0.05, '2026-11-18T12:10:05Z', '2026-11-18T12:19:31Z', 3601.2, 3596.8, 3596.8, 3620, 0.26, -22, -22.26, 'STOP_LOSS', ['No confirmation']],
  ['S-1006', 'US30', 'SELL', 1.5, '2026-11-18T13:02:30Z', '2026-11-18T13:33:18Z', 49910, 49861, 49935, 49840, 0, 73.5, 73.5, 'MANUAL', ['Sweep reversal']],
  ['S-1007', 'NAS100', 'BUY', 0.3, '2026-11-18T13:50:22Z', '2026-11-18T14:12:40Z', 24120, 24151, 24095, 24200, 0, 93, 93, 'MANUAL', ['Sweep reversal']],
  ['S-1008', 'US30', 'BUY', 1, '2026-11-18T14:30:09Z', '2026-11-18T14:31:02Z', 49870, 49871, 49871, 49940, 0, 1, 1, 'STOP_LOSS', ['Breakeven stop']],
  ['S-1009', 'XAUUSD', 'SELL', 0.1, '2026-11-18T15:05:44Z', '2026-11-18T15:25:10Z', 3605.4, 3600.1, 3611, 3600.1, 0, 53, 53, 'TAKE_PROFIT', ['A+ setup']],
  ['S-1010', 'NAS100', 'SELL', 0.2, '2026-11-18T15:40:31Z', '2026-11-18T15:49:05Z', 24188, 24193.5, 24200, 24120, 0, -11, -11, 'MANUAL', ['Late entry']]
];

export const sampleTrades: Trade[] = raw.map(r => ({
  id: r[0], accountId: '100001', symbol: r[1], side: r[2], volume: r[3], openTime: r[4], closeTime: r[5],
  openPrice: r[6], closePrice: r[7], sl: r[8], tp: r[9], commission: r[10], swap: 0, profit: r[11], net: r[12], reason: r[13],
  tags: r[14], notes: '', review: '', emotion: null, followedPlan: null, mistake: null, chartLink: ''
}));

// Pre-filled journal fields for one trade, so the detail screen has something to show
const last = sampleTrades.find(t => t.id === 'S-1009');
if (last) {
  last.tags = ['A+ setup', 'Sweep reversal'];
  last.notes = 'Third trade in the run. Price swept the prior high and closed back under, so I sold with the stop just above the sweep.';
  last.review = 'Target hit cleanly. Entry was patient. Next time keep the full size instead of scaling out early.';
  last.emotion = 2;
  last.followedPlan = 'yes';
}
