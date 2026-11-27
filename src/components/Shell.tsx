import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Logo } from './Logo';
import { useStore } from '../data/store';
import { AccountPicker } from './AccountPicker';
import { AccountSelect } from './AccountSelect';
import { DashboardSkeleton, Loader } from './Loader';

// these pages show one account at a time (the account chosen in the sidebar)
const LOCKED = ['/trades', '/analytics', '/journal'];

const links = [
  { to: '/', label: 'Overview', d: 'M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z' },
  { to: '/accounts', label: 'Accounts', d: 'M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l2-3h12M16 13h3' },
  { to: '/trades', label: 'Trade log', d: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01' },
  { to: '/analytics', label: 'Analytics', d: 'M4 20V10M10 20V4M16 20v-8M22 20H2' },
  { to: '/journal', label: 'Daily journal', d: 'M4 4h12a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3zM4 17a3 3 0 0 1 3-3h12' },
  { to: '/settings', label: 'Settings', d: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z' }
];

export function Shell() {
  const { mode, accounts, archivedAccounts, activeAccount, error, loading, signOut, needsOnboarding } = useStore();
  const { pathname } = useLocation();
  const lockedPage = pathname === '/' || LOCKED.some(p => pathname.startsWith(p));
  // until at least one account is added to Orbit, only Settings is usable
  const noAdded = !loading && accounts.length + archivedAccounts.length === 0;
  return (
    <div className="app">
      <aside className="side">
        <div className="row" style={{ gap: 12, padding: '0 6px' }}>
          <Logo />
          <div className="disp" style={{ fontWeight: 700, fontSize: 21 }}>Orbit</div>
        </div>
        {accounts.length > 0 && <AccountSelect />}
        <nav className="col" style={{ gap: 6 }}>
          {links.map(l => {
            const icon = <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={l.d} /></svg>;
            if (noAdded && l.to !== '/settings') {
              return (
                <span key={l.to} className="nav disabled" aria-disabled="true" title="Add an account in Settings first">
                  {icon}{l.label}
                </span>
              );
            }
            return (
              <NavLink key={l.to} to={l.to} end={l.to === '/'} className={({ isActive }) => `nav ${isActive ? 'active' : ''}`}>
                {icon}{l.label}
              </NavLink>
            );
          })}
        </nav>
        <div className="g col" style={{ marginTop: 'auto', padding: 16, borderRadius: 16, gap: 10 }}>
          <div className="lbl">{mode === 'cloud' ? 'Cloud journal' : 'Demo mode'}</div>
          <div className="row" style={{ gap: 10, fontSize: 13 }}><span className="dot" />{mode === 'cloud' ? `${accounts.length} account${accounts.length === 1 ? '' : 's'} synced` : 'Sample data'}</div>
          {mode === 'cloud'
            ? <button className="btn sm" type="button" onClick={() => void signOut()}>Sign out</button>
            : <div className="lbl" style={{ fontSize: 11 }}>Edits are saved in this browser only. Add your Supabase keys to go live.</div>}
        </div>
      </aside>
      <main className="main">
        {mode === 'demo' && <div className="banner" role="note">Demo mode: everything you see is made-up sample data. Connect your own Supabase project to use your real trades.</div>}
        {error && <div className="err" role="alert">{error}</div>}
        {loading ? <><Loader /><DashboardSkeleton /></>
          : needsOnboarding ? <AccountPicker firstRun />
          : noAdded && pathname !== '/settings' ? (
            <div className="g p22 col" style={{ gap: 14, alignItems: 'flex-start' }}>
              <div className="disp h2">No accounts added yet</div>
              <div className="lbl" style={{ lineHeight: 1.55, fontSize: 13, maxWidth: 520 }}>Pick the accounts you want in Orbit first. Everything else unlocks once at least one account is added.</div>
              <Link to="/settings" className="btn pri">Choose accounts</Link>
            </div>
          ) : lockedPage && !activeAccount ? (
            <div className="g p22 col" style={{ gap: 16, alignItems: 'flex-start', minHeight: 320 }}>
              <div className="disp h2">Pick an account to continue</div>
              <div className="lbl" style={{ lineHeight: 1.55, fontSize: 13, maxWidth: 560 }}>
                Overview, Trade log, Analytics and Daily journal each show one account at a time. Choose the account you want to look at. Orbit remembers your choice on this device, and you can switch any time from the menu on the left.
              </div>
              <div style={{ width: 'min(560px, 100%)' }}><AccountSelect defaultOpen wide /></div>
            </div>
          ) : <Outlet />}
      </main>
    </div>
  );
}
