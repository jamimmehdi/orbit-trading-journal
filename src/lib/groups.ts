import type { Account } from '../types';

export interface Journey { id: string; members: Account[] }

/**
 * Accounts that share a group id are the linked phases of one challenge (Phase 1 -> Phase 2 -> Funded).
 * Two or more accounts make a journey; everything else is a single account.
 */
export function groupAccounts(list: Account[]): { journeys: Journey[]; singles: Account[] } {
  const m = new Map<string, Account[]>();
  for (const a of list) if (a.groupId) m.set(a.groupId, [...(m.get(a.groupId) ?? []), a]);
  const journeys = [...m.entries()]
    .filter(([, v]) => v.length > 1)
    .map(([id, v]) => ({ id, members: [...v].sort((x, y) => x.phase - y.phase) }));
  const inJourney = new Set(journeys.flatMap(j => j.members.map(a => a.id)));
  return { journeys, singles: list.filter(a => !inJourney.has(a.id)) };
}

export const accountMatches = (a: Account, q: string) =>
  !q.trim() || [a.id, a.login, a.nickname, a.challenge].join(' ').toLowerCase().includes(q.trim().toLowerCase());
