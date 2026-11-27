import { useId } from 'react';
import { money } from '../lib/format';

interface Props {
  equity: number[];           // cumulative net starting at 0
  tipIndex?: number;          // index in equity (1-based trade number) to call out
  tipTitle?: string;
  tipValue?: string;
}

/** Glowing equity curve. Pure SVG, no chart library. */
export function EquityChart({ equity, tipIndex, tipTitle, tipValue }: Props) {
  const id = useId();
  const W = 760, H = 290, L = 52, R = 740, top = 28, base = 238;
  const n = equity.length - 1;
  const maxV = Math.max(...equity, 1), minV = Math.min(...equity, 0);
  const niceMax = Math.max(100, Math.ceil(maxV / 100) * 100);
  const niceMin = minV < 0 ? Math.floor(minV / 100) * 100 : 0;
  const X = (i: number) => (n > 0 ? L + (i * (R - L)) / n : L);
  const Y = (v: number) => base - ((v - niceMin) / (niceMax - niceMin)) * (base - top);
  const pts = equity.map((v, i) => [X(i), Y(v)] as const);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  const area = `${path} L${X(n).toFixed(1)} ${Y(0)} L${X(0).toFixed(1)} ${Y(0)} Z`;
  const step = (niceMax - niceMin) / 3;
  const ticks = [0, 1, 2, 3].map(i => niceMin + step * i);
  const tip = tipIndex !== undefined && tipIndex > 0 && tipIndex <= n ? pts[tipIndex] : null;
  const last = pts[pts.length - 1];

  if (equity.length < 2) return null;   // the page explains the empty state itself
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', marginTop: 14 }} role="img" aria-label={`Equity curve over ${n} trades ending at ${money(equity[n], { sign: true })}`}>
      <defs>
        <linearGradient id={`${id}l`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#2dd4bf" /><stop offset="1" stopColor="#a78bfa" /></linearGradient>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2dd4bf" stopOpacity=".34" /><stop offset=".6" stopColor="#7c5cff" stopOpacity=".1" /><stop offset="1" stopColor="#7c5cff" stopOpacity="0" /></linearGradient>
        <filter id={`${id}g`} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
      </defs>
      {ticks.map(t => (
        <g key={t}>
          <line x1={L} x2={R} y1={Y(t)} y2={Y(t)} stroke="#fff" strokeOpacity=".07" strokeDasharray="3 6" />
          <text x={L - 8} y={Y(t) + 4} textAnchor="end" fontSize="11" fill="#9aa6b8" fontFamily="Inter,sans-serif">${Math.round(t)}</text>
        </g>
      ))}
      <path d={area} fill={`url(#${id}f)`} />
      <path d={path} fill="none" stroke={`url(#${id}l)`} strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" filter={`url(#${id}g)`} />
      {tip && (
        <g>
          <circle cx={tip[0]} cy={tip[1]} r="14" fill="#2dd4bf" fillOpacity=".18" />
          <circle cx={tip[0]} cy={tip[1]} r="6" fill="#0b1220" stroke="#5eead4" strokeWidth="3" />
          <rect x={Math.max(L, tip[0] - 150)} y={Math.max(4, tip[1] - 62)} width="150" height="46" rx="12" fill="#101a2b" stroke="#fff" strokeOpacity=".14" />
          <text x={Math.max(L, tip[0] - 150) + 14} y={Math.max(4, tip[1] - 62) + 19} fontSize="11" fill="#9aa6b8" fontFamily="Inter,sans-serif">{tipTitle}</text>
          <text x={Math.max(L, tip[0] - 150) + 14} y={Math.max(4, tip[1] - 62) + 38} fontSize="15" fontWeight="700" fill={tipValue?.startsWith('-') ? '#fda4af' : '#86efac'} fontFamily="'Space Grotesk',sans-serif">{tipValue}</text>
        </g>
      )}
      <circle cx={last[0]} cy={last[1]} r="5" fill="#a78bfa" />
      <text x={L} y="284" fontSize="11" fill="#9aa6b8" fontFamily="Inter,sans-serif">Start</text>
      <text x={R} y="284" textAnchor="end" fontSize="11" fill="#9aa6b8" fontFamily="Inter,sans-serif">Trade {n}</text>
    </svg>
  );
}
