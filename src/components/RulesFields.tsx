import { useId } from 'react';
import { DEFAULTS, resetWindow, TIMEZONES } from '../lib/drawdown';
import { TZ } from '../lib/format';
import { PRESETS } from '../lib/presets';
import type { Account, RuleSet } from '../types';

/** The rule inputs as text, so half-typed numbers are never lost. */
export type RuleDraft = Record<'target' | 'daily' | 'max' | 'float' | 'caution' | 'danger' | 'time' | 'tz' | 'basis' | 'type', string> & { preset: string; phase: string };

const s = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v));
export const draftFrom = (a?: Partial<Account> | RuleSet): RuleDraft => ({
  preset: '', phase: '0',
  target: s(a?.ruleTargetPct), daily: s(a?.ruleDailyPct), max: s(a?.ruleMaxPct), float: s(a?.ruleFloatPct),
  caution: s(a?.ruleCautionPct ?? DEFAULTS.caution), danger: s(a?.ruleDangerPct ?? DEFAULTS.danger),
  time: a?.ruleResetTime ?? DEFAULTS.resetTime, tz: a?.ruleResetTz ?? DEFAULTS.resetTz,
  basis: a?.ruleDailyBasis ?? DEFAULTS.basis, type: a?.ruleMaxType ?? DEFAULTS.maxType
});

const pct = (v: string) => { const n = Number(v.trim().replace('%', '')); return v.trim() === '' || !Number.isFinite(n) || n <= 0 || n > 100 ? null : n; };
export const rulesFrom = (d: RuleDraft): RuleSet => ({
  ruleTargetPct: pct(d.target), ruleDailyPct: pct(d.daily), ruleMaxPct: pct(d.max), ruleFloatPct: pct(d.float),
  ruleCautionPct: pct(d.caution), ruleDangerPct: pct(d.danger), ruleResetTime: d.time || DEFAULTS.resetTime, ruleResetTz: d.tz,
  ruleDailyBasis: d.basis as RuleSet['ruleDailyBasis'], ruleMaxType: d.type as RuleSet['ruleMaxType']
});

export function RulesFields({ value, onChange }: { value: RuleDraft; onChange: (d: RuleDraft) => void }) {
  const id = useId();
  const set = (patch: Partial<RuleDraft>) => onChange({ ...value, ...patch });
  const preset = PRESETS.find(p => p.id === value.preset);
  const usePreset = (presetId: string, phase: number) => {
    const p = PRESETS.find(x => x.id === presetId);
    if (!p) { set({ preset: '' }); return; }
    const i = p.phases[phase] ? phase : 0;
    const d = draftFrom(p.phases[i].rules);
    onChange({ ...d, preset: presetId, phase: String(i), caution: value.caution, danger: value.danger });
  };
  const next = resetWindow(Date.now(), value.time, value.tz).next;
  const mine = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(next);

  const input = (key: keyof RuleDraft, label: string, placeholder = '', type = 'text') => (
    <div className="fld"><label className="lbl" htmlFor={`${id}-${key}`}>{label}</label>
      <input id={`${id}-${key}`} type={type} inputMode={type === 'text' ? 'decimal' : undefined} placeholder={placeholder} value={value[key]} onChange={e => set({ [key]: e.target.value })} /></div>
  );
  const select = (key: 'basis' | 'type' | 'tz', label: string, options: { id: string; label: string }[]) => (
    <div className="fld"><label className="lbl" htmlFor={`${id}-${key}`}>{label}</label>
      <select id={`${id}-${key}`} value={value[key]} onChange={e => set({ [key]: e.target.value })}>{options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}</select></div>
  );

  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="rules-grid">
        <div className="fld"><label className="lbl" htmlFor={`${id}-preset`}>Start from a template</label>
          <select id={`${id}-preset`} value={value.preset} onChange={e => usePreset(e.target.value, 0)}>
            <option value="">Custom (type your own)</option>
            {PRESETS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select></div>
        {preset && (
          <div className="fld"><label className="lbl" htmlFor={`${id}-ph`}>Template phase</label>
            <select id={`${id}-ph`} value={value.phase} onChange={e => usePreset(preset.id, Number(e.target.value))}>{preset.phases.map((p, i) => <option key={p.label} value={i}>{p.label}</option>)}</select></div>
        )}
      </div>
      {preset && (
        <div className="row lbl" style={{ gap: 10, flexWrap: 'wrap' }}>
          <span>A common example, not your firm's rules. Change every value to match your account.</span>
          <button type="button" className="guard-link" onClick={() => usePreset(preset.id, Number(value.phase))}>Reset to template values</button>
        </div>
      )}
      <div className="rules-grid">
        {input('daily', 'Daily drawdown %', 'empty = none')}
        {select('basis', 'Daily % is taken of', [{ id: 'day', label: 'Day-start balance or equity' }, { id: 'initial', label: 'Starting balance' }])}
        {input('max', 'Max drawdown %', 'e.g. 10')}
        {select('type', 'Max drawdown type', [{ id: 'static', label: 'Static' }, { id: 'trailing_lock', label: 'Trailing, stops at start balance' }, { id: 'trailing', label: 'Trailing' }])}
        {input('target', 'Profit target %', 'empty = none')}
        {input('float', 'Max open loss %', 'empty = none')}
        {input('time', 'Daily reset time', '17:00', 'time')}
        {select('tz', 'Reset time zone', TIMEZONES)}
        {input('caution', 'Caution below % left')}
        {input('danger', 'Danger below % left')}
      </div>
      <div className="lbl">The next reset is at {mine} your time (IST). New York follows daylight saving.</div>
    </div>
  );
}
