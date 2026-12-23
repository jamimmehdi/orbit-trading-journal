import { setTheme, THEMES, useTheme } from '../lib/theme';

export function ThemeSwitch() {
  const theme = useTheme();
  return (
    <div className="seg theme-switch" role="group" aria-label="Theme">
      {THEMES.map(t => (
        <button key={t.id} type="button" className={`seg-tab ${theme === t.id ? 'on' : ''}`} aria-pressed={theme === t.id} onClick={() => setTheme(t.id)}>{t.label}</button>
      ))}
    </div>
  );
}
