import { useSyncExternalStore } from 'react';

export type Theme = 'classic' | 'terminal';
export const THEMES: { id: Theme; label: string }[] = [{ id: 'classic', label: 'Classic' }, { id: 'terminal', label: 'Terminal' }];

const KEY = 'orbit.theme';
const listeners = new Set<() => void>();

function read(): Theme {
  try { return localStorage.getItem(KEY) === 'terminal' ? 'terminal' : 'classic'; } catch { return 'classic'; }
}
let current: Theme = read();

/** Put the theme on <html> so styles.css can react to it (also colours the browser/phone title bar). */
export function applyTheme(t: Theme = current) {
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'terminal' ? '#0a0a0b' : '#070a12');
}

export function setTheme(t: Theme) {
  current = t;
  try { localStorage.setItem(KEY, t); } catch { /* private mode: lasts until reload */ }
  applyTheme(t);
  listeners.forEach(l => l());
}

export const useTheme = (): Theme => useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => current);
