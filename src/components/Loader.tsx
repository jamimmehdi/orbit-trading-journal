import { useEffect, useId, useState } from 'react';

const MESSAGES = ['Loading your accounts', 'Reading your trades', 'Crunching the numbers', 'Drawing your charts'];

/** Animated Orbit logo: spinning arc, orbiting dot, pulsing core. Respects "reduce motion". */
export function OrbitSpinner({ size = 84 }: { size?: number }) {
  const id = useId();
  return (
    <svg className="ld-svg ld-glow" width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Loading">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#2dd4bf" /><stop offset="1" stopColor="#60a5fa" /></linearGradient>
      </defs>
      <rect x="1" y="1" width="62" height="62" rx="16" fill="#0f1626" stroke="#fff" strokeOpacity=".12" />
      <circle cx="32" cy="32" r="18" fill="none" stroke="#fff" strokeOpacity=".08" strokeWidth="6" />
      <circle className="ring" cx="32" cy="32" r="18" fill="none" stroke={`url(#${id})`} strokeWidth="6" strokeLinecap="round" strokeDasharray="38 76" />
      <g className="sat"><circle cx="32" cy="8.5" r="3.6" fill="#fff" /></g>
      <circle className="core" cx="32" cy="32" r="5.5" fill={`url(#${id})`} />
    </svg>
  );
}

/** Full loading state: logo animation, a message that changes, and an indeterminate bar. */
export function Loader({ label }: { label?: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (label) return;
    const t = setInterval(() => setI(n => (n + 1) % MESSAGES.length), 1700);
    return () => clearInterval(t);
  }, [label]);
  return (
    <div className="ld-wrap" role="status" aria-live="polite">
      <OrbitSpinner />
      <div className="disp" style={{ fontSize: 18, fontWeight: 600 }}>{label ?? MESSAGES[i]}<span className="ld-dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span></div>
      <div className="ld-bar" aria-hidden="true"><i /></div>
    </div>
  );
}

/** Shimmering outline of the dashboard, shown behind the loader so the page does not jump when data arrives. */
export function DashboardSkeleton() {
  return (
    <div className="col" style={{ gap: 18 }} aria-hidden="true">
      <div className="wrap" style={{ gap: 18 }}>
        <div className="skel" style={{ flex: '2 1 600px', height: 300 }} />
        <div className="skel" style={{ flex: '1 1 330px', height: 300 }} />
      </div>
      <div className="grid-auto" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))' }}>
        {[0, 1, 2, 3, 4].map(n => <div key={n} className="skel" style={{ height: 120, animationDelay: `${n * 0.12}s` }} />)}
      </div>
      <div className="wrap" style={{ gap: 18 }}>
        <div className="skel" style={{ flex: '1 1 340px', height: 220 }} />
        <div className="skel" style={{ flex: '1 1 340px', height: 220 }} />
      </div>
    </div>
  );
}
