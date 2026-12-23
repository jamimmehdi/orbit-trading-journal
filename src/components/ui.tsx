import { useId, type ReactNode } from 'react';
import type { Account, AccountStatus, Side } from '../types';
import { useTheme } from '../lib/theme';

export const symbolGradient = (sym: string): string => {
  const palette = [
    'linear-gradient(135deg,#6366f1,#8b5cf6)', 'linear-gradient(135deg,#0ea5e9,#2dd4bf)', 'linear-gradient(135deg,#f59e0b,#f97316)',
    'linear-gradient(135deg,#ec4899,#8b5cf6)', 'linear-gradient(135deg,#10b981,#06b6d4)', 'linear-gradient(135deg,#ef4444,#f59e0b)'
  ];
  let h = 0;
  for (const c of sym) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return palette[h % palette.length];
};

export function SymbolBadge({ symbol, size = 34 }: { symbol: string; size?: number }) {
  return <span className="sym" style={{ background: symbolGradient(symbol), width: size, height: size }}>{symbol.slice(0, 2).toUpperCase()}</span>;
}

export function SidePill({ side }: { side: Side }) {
  return <span className={`side-pill ${side === 'BUY' ? 's-buy' : 's-sell'}`}>{side === 'BUY' ? '▲ Buy' : '▼ Sell'}</span>;
}

/** A live (funded) account has a phase number past the evaluation phases; show it as "Funded", not "Phase 3 of 2". */
export const isFundedPhase = (a: Account) => a.status === 'funded' || a.phase > a.phases;
export const phaseLabel = (a: Account) => (isFundedPhase(a) ? 'Funded' : `Phase ${a.phase} of ${a.phases}`);
export const phaseShort = (a: Account) => (isFundedPhase(a) ? 'Funded' : `Phase ${a.phase}`);

const statusLabel: Record<AccountStatus, string> = { active: 'Active', passed: 'Passed', failed: 'Failed', funded: 'Funded' };
export function StatusBadge({ account }: { account: Account }) {
  const detail = account.statusDetail ? ` - ${account.statusDetail}` : '';
  return <span className={`badge b-${account.status}`}>{statusLabel[account.status]}{detail}</span>;
}

export function PageHeader({ eyebrow, title, children }: { eyebrow: string; title: string; children?: ReactNode }) {
  return (
    <div className="wrap between page-head" style={{ gap: 16, alignItems: 'center' }}>
      <div><div className="eyebrow">{eyebrow}</div><h1 className="disp h1">{title}</h1></div>
      {children && <div className="wrap" style={{ gap: 10, alignItems: 'center' }}>{children}</div>}
    </div>
  );
}

export function Ring({ pct, label, big, sub, from, to }: { pct: number; label: string; big: string; sub: string; from: string; to: string }) {
  const id = useId();
  const theme = useTheme();
  if (theme === 'terminal') {
    // flat progress bar instead of a ring
    const danger = to === '#fb7185';
    return (
      <div className="meter" role="img" aria-label={`${label} ${big}`}>
        <div className="row between"><span className="lbl">{label}</span><b className="num">{big}</b></div>
        <div className="meter-track"><div style={{ width: `${Math.max(1, Math.min(100, pct))}%`, background: danger ? '#fbbf24' : 'var(--pos)' }} /></div>
        <div className="lbl">{sub}</div>
      </div>
    );
  }
  const C = 2 * Math.PI * 34;
  const dash = `${(Math.max(pct, 2) / 100) * C} ${C}`;
  return (
    <div className="row" style={{ gap: 16 }}>
      <svg width="84" height="84" viewBox="0 0 88 88" role="img" aria-label={`${label} ${big}`} style={{ flex: 'none' }}>
        <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={from} /><stop offset="1" stopColor={to} /></linearGradient></defs>
        <circle cx="44" cy="44" r="34" fill="none" stroke="#fff" strokeOpacity=".08" strokeWidth="9" />
        <circle cx="44" cy="44" r="34" fill="none" stroke={`url(#${id})`} strokeWidth="9" strokeLinecap="round" strokeDasharray={dash} transform="rotate(-90 44 44)" style={{ filter: 'drop-shadow(0 0 5px rgba(var(--accent-rgb),.5))' }} />
        <text x="44" y="49" textAnchor="middle" fontSize="16" fontWeight="700" fill="#eef2f8" fontFamily="'Space Grotesk',sans-serif">{big}</text>
      </svg>
      <div><div style={{ fontWeight: 600, fontSize: 14 }}>{label}</div><div className="lbl" style={{ marginTop: 3, fontSize: 13 }}>{sub}</div></div>
    </div>
  );
}

export function Spark({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return <svg viewBox="0 0 160 36" style={{ width: '100%', height: 36 }} aria-hidden="true" />;
  const mn = Math.min(...values), mx = Math.max(...values), r = mx - mn || 1;
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${((i * 160) / (values.length - 1)).toFixed(1)} ${(32 - ((v - mn) / r) * 28).toFixed(1)}`).join(' ');
  return (
    <svg viewBox="0 0 160 36" style={{ width: '100%', height: 36 }} aria-hidden="true">
      <path d={d} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function EmptyState({ title, text }: { title: string; text: string }) {
  return <div className="empty"><div style={{ color: 'var(--text)', fontWeight: 600, marginBottom: 6 }}>{title}</div>{text}</div>;
}

export function Bar({ pct, gradient }: { pct: number; gradient: string }) {
  return <div className="bar-track"><div className="bar-fill" style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: gradient }} /></div>;
}

export const GRAD = {
  green: 'var(--grad-pos)', blue: 'linear-gradient(90deg,#60a5fa,#a78bfa)',
  rose: 'var(--grad-neg)', gold: 'linear-gradient(90deg,#fbbf24,#f59e0b)', violet: 'linear-gradient(90deg,#6366f1,#a78bfa)'
};
