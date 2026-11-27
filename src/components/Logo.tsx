import { useId } from 'react';

export function Logo({ size = 38 }: { size?: number }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Orbit logo">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#2dd4bf" /><stop offset="1" stopColor="#60a5fa" /></linearGradient>
      </defs>
      <rect x="1" y="1" width="62" height="62" rx="16" fill="#0f1626" stroke="#ffffff" strokeOpacity=".12" />
      <circle cx="32" cy="32" r="18" fill="none" stroke={`url(#${id})`} strokeWidth="6" strokeLinecap="round" strokeDasharray="94 20" transform="rotate(-40 32 32)" />
      <circle cx="32" cy="32" r="5.5" fill={`url(#${id})`} />
      <circle cx="49" cy="15" r="4.5" fill="#fff" />
    </svg>
  );
}
