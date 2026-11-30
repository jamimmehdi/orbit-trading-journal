import type { Account } from '../types';

export type TokenState = 'ok' | 'soon' | 'expired' | 'invalid' | 'unknown';
export interface TokenHealth { state: TokenState; days: number | null; text: string }

const SOON_DAYS = 30;

/** How healthy the stored API token is: fine, expiring soon, expired, or rejected by Match-Trader. */
export function tokenHealth(a: Account, now = Date.now()): TokenHealth {
  const days = a.tokenExpiresAt ? Math.ceil((new Date(a.tokenExpiresAt).getTime() - now) / 864e5) : null;
  if (days !== null && days <= 0) return { state: 'expired', days, text: 'Token expired' };
  if (a.tokenStatus === 'invalid') return { state: 'invalid', days, text: 'Token rejected' };
  if (days !== null && days <= SOON_DAYS) return { state: 'soon', days, text: `Token expires in ${days} day${days === 1 ? '' : 's'}` };
  if (days === null) return { state: 'unknown', days, text: 'Token expiry unknown' };
  return { state: 'ok', days, text: `Token valid, ${days} days left` };
}

export const needsReconnect = (h: TokenHealth) => h.state === 'expired' || h.state === 'invalid' || h.state === 'soon';
