import { Link } from 'react-router-dom';
import { useStore } from '../data/store';

/** First-run checklist: what to do, in order, with the finished steps ticked. */
export function GetStarted() {
  const { allAccounts, allTrades, allDays } = useStore();
  const steps = [
    { done: allAccounts.length > 0, title: 'Create a read-only API token', body: <>In Match-Trader open <b>API Access</b>, choose <b>Generate token</b>, pick one trading account, set the expiry to 1 year and select <b>Read-only</b>. Copy the token: it is shown only once.</> },
    { done: allAccounts.length > 0, title: 'Connect the account', body: <>Paste the token in <b>Settings</b>, then name the account and set its phase. Repeat for each trading account.</>, to: '/settings', cta: 'Open Settings' },
    { done: allTrades.length > 0, title: 'Check your trades arrived', body: <>Orbit reads your closed trades right away. If an account has none yet, they appear as soon as one closes.</> },
    { done: allDays.length > 0, title: 'Write your first journal entry', body: <>Plan the day before you trade and review it after. That habit is what makes a journal useful.</>, to: '/journal', cta: 'Open the journal' }
  ];
  const next = steps.findIndex(s => !s.done);
  return (
    <section className="g p22 col" style={{ gap: 16 }} aria-label="Get started">
      <div>
        <div className="disp h2">Get started with Orbit</div>
        <div className="lbl" style={{ marginTop: 6, fontSize: 13, lineHeight: 1.55 }}>Four short steps. Everything stays in your own Supabase project.</div>
      </div>
      <ol className="col" style={{ gap: 12, listStyle: 'none', padding: 0, margin: 0 }}>
        {steps.map((s, i) => (
          <li key={s.title} className="row" style={{ gap: 14, alignItems: 'flex-start', opacity: s.done || i === next ? 1 : .6 }}>
            <span className={`box ${s.done ? 'on' : ''}`} aria-hidden="true" style={{ flex: 'none' }}>{s.done ? '✓' : i + 1}</span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>{s.title}</div>
              <div className="lbl" style={{ fontSize: 13, lineHeight: 1.55, marginTop: 2 }}>{s.body}</div>
              {i === next && s.to && <Link to={s.to} className="btn sm pri" style={{ marginTop: 8, display: 'inline-flex' }}>{s.cta}</Link>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
