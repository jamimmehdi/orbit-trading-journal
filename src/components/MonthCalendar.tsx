import { useMemo } from 'react';

export interface CalCell { label?: string; tone?: 'pos' | 'neg' | 'mark' | 'trade' }

interface Props {
  year: number;
  month: number;                         // 0-based
  cells: Record<string, CalCell>;        // key YYYY-MM-DD
  selected?: string;
  onSelect?: (date: string) => void;
  onMonth?: (delta: number) => void;
}

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const pad = (n: number) => String(n).padStart(2, '0');

export function MonthCalendar({ year, month, cells, selected, onSelect, onMonth }: Props) {
  const days = useMemo(() => {
    const first = new Date(Date.UTC(year, month, 1));
    const lead = (first.getUTCDay() + 6) % 7; // Monday first
    const count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return { lead, count };
  }, [year, month]);
  const title = new Date(Date.UTC(year, month, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  return (
    <div>
      <div className="row between" style={{ marginBottom: 12 }}>
        <div className="disp" style={{ fontWeight: 600, fontSize: 17 }}>{title}</div>
        {onMonth && (
          <div className="row" style={{ gap: 6 }}>
            <button type="button" className="btn sm" aria-label="Previous month" onClick={() => onMonth(-1)}>&#8249;</button>
            <button type="button" className="btn sm" aria-label="Next month" onClick={() => onMonth(1)}>&#8250;</button>
          </div>
        )}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,minmax(0,1fr))', gap: 5, textAlign: 'center' }}>
        {DOW.map(d => <div key={d} className="lbl" style={{ fontSize: 11 }}>{d}</div>)}
        {Array.from({ length: days.lead }).map((_, i) => <div key={`b${i}`} />)}
        {Array.from({ length: days.count }).map((_, i) => {
          const d = i + 1;
          const key = `${year}-${pad(month + 1)}-${pad(d)}`;
          const c = cells[key];
          const isSel = selected === key;
          let bg = 'rgba(255,255,255,.04)', border = '1px solid transparent', color = '#9aa6b8';
          if (c?.tone === 'pos') { bg = 'rgba(74,222,128,.16)'; border = '1px solid rgba(74,222,128,.5)'; color = '#eef2f8'; }
          if (c?.tone === 'neg') { bg = 'rgba(251,113,133,.14)'; border = '1px solid rgba(251,113,133,.5)'; color = '#eef2f8'; }
          if (c?.tone === 'mark') { bg = 'rgba(var(--accent-rgb),.14)'; border = '1px solid rgba(var(--accent-rgb),.45)'; color = '#eef2f8'; }
          if (c?.tone === 'trade') { border = '1px dashed rgba(255,255,255,.3)'; }
          if (isSel) { bg = 'var(--sel-bg)'; border = '1.5px solid var(--c1)'; color = '#fff'; }
          const content = (
            <>
              <div style={{ fontSize: 11, color: isSel ? '#fff' : '#9aa6b8' }}>{d}</div>
              {c?.label && <div className={`num ${c.tone === 'pos' ? 'pos' : c.tone === 'neg' ? 'neg' : ''}`} style={{ fontSize: 11, fontWeight: 600 }}>{c.label}</div>}
            </>
          );
          const style = { minHeight: 54, borderRadius: 10, padding: '6px 2px', background: bg, border, color, boxShadow: isSel ? '0 0 18px rgba(var(--accent-rgb),.4)' : undefined, font: 'inherit' } as const;
          return onSelect
            ? <button key={key} type="button" className="cal-cell" style={style} onClick={() => onSelect(key)} aria-label={`${key}${c?.label ? ` ${c.label}` : ''}`} aria-pressed={isSel}>{content}</button>
            : <div key={key} className="cal-cell" style={style}>{content}</div>;
        })}
      </div>
    </div>
  );
}
