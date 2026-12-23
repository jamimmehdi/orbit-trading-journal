import { Fragment, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Logo } from './Logo';
import { useStore } from '../data/store';
import { AccountSelect } from './AccountSelect';
import { DashboardSkeleton, Loader } from './Loader';
import { SyncBar } from './SyncBar';
import { GetStarted } from './GetStarted';
import { REPO_URL } from '../lib/app';
import { useTheme } from '../lib/theme';
import { ThemeSwitch } from './ThemeSwitch';

// these pages show one account at a time (the account chosen in the sidebar)
const LOCKED = ['/trades', '/analytics', '/journal'];

// phone layout: four pages live in the bottom tab bar, the rest under "More"
const TAB_PATHS = ['/', '/trades', '/analytics', '/journal'];
const MORE_PATHS = ['/accounts', '/settings'];
const SHORT: Record<string, string> = { '/': 'Overview', '/trades': 'Trades', '/analytics': 'Analytics', '/journal': 'Journal' };
// the Terminal theme groups the sidebar
const GROUPS = [{ title: 'Journal', paths: ['/', '/trades', '/analytics', '/journal'] }, { title: 'Account', paths: ['/accounts', '/settings'] }];
const icon = (d: string, size = 19) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

const links = [
  { to: '/', label: 'Overview', d: 'M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z' },
  { to: '/accounts', label: 'Accounts', d: 'M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l2-3h12M16 13h3' },
  { to: '/trades', label: 'Trade log', d: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01' },
  { to: '/analytics', label: 'Analytics', d: 'M4 20V10M10 20V4M16 20v-8M22 20H2' },
  { to: '/journal', label: 'Daily journal', d: 'M4 4h12a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3zM4 17a3 3 0 0 1 3-3h12' },
  { to: '/settings', label: 'Settings', d: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z' }
];

export function Shell() {
  const { mode, accounts, archivedAccounts, activeAccount, error, loading, signOut } = useStore();
  const { pathname } = useLocation();
  const lockedPage = pathname === '/' || LOCKED.some(p => pathname.startsWith(p));
  // until at least one account is added to Orbit, only Settings is usable
  const noAdded = !loading && accounts.length + archivedAccounts.length === 0;
  const [more, setMore] = useState(false);
  useEffect(() => { setMore(false); }, [pathname]);
  const theme = useTheme();
  const groups = theme === 'terminal'
    ? GROUPS.map(g => ({ title: g.title, items: links.filter(l => g.paths.includes(l.to)) }))
    : [{ title: '', items: links }];
  const tabLinks = links.filter(l => TAB_PATHS.includes(l.to));
  const moreLinks = links.filter(l => MORE_PATHS.includes(l.to));
  const onMore = moreLinks.some(l => pathname.startsWith(l.to));
  return (
    <div className="app">
      {/* ---- phone: slim top bar ---- */}
      <header className="topbar">
        <Link to="/" aria-label="Orbit home" style={{ display: 'flex' }}><Logo size={34} /></Link>
        <div style={{ flex: 1, minWidth: 0 }}>
          {accounts.length > 0 ? <AccountSelect compact /> : <span className="brand" style={{ fontWeight: 700, fontSize: 18 }}>Orbit</span>}
        </div>
      </header>

      <aside className="side">
        <div className="row" style={{ gap: 12, padding: '0 6px' }}>
          <Logo />
          <div className="brand" style={{ fontWeight: 700, fontSize: 21 }}>Orbit</div>
        </div>
        {accounts.length > 0 && <AccountSelect />}
        <nav className="col" style={{ gap: 6 }}>
          {groups.map(g => (
            <Fragment key={g.title}>
              {g.title && <span className="nav-group">{g.title}</span>}
              {g.items.map(l => {
            if (noAdded && l.to !== '/settings') {
              return (
                <span key={l.to} className="nav disabled" aria-disabled="true" title="Connect an account in Settings first">
                  {icon(l.d)}{l.label}
                </span>
              );
            }
            return (
              <NavLink key={l.to} to={l.to} end={l.to === '/'} className={({ isActive }) => `nav ${isActive ? 'active' : ''}`}>
                {icon(l.d)}{l.label}
              </NavLink>
            );
          })}
            </Fragment>
          ))}
        </nav>
        <ThemeSwitch />
        <div className="g col" style={{ marginTop: 'auto', padding: 16, borderRadius: 16, gap: 10 }}>
          <div className="lbl">{mode === 'cloud' ? 'Cloud journal' : 'Demo mode'}</div>
          <div className="row" style={{ gap: 10, fontSize: 13 }}><span className="dot" />{mode === 'cloud' ? `${accounts.length} account${accounts.length === 1 ? '' : 's'} synced` : 'Sample data'}</div>
          {mode === 'cloud'
            ? <button className="btn sm" type="button" onClick={() => void signOut()}>Sign out</button>
            : <div className="lbl" style={{ fontSize: 11 }}>Edits are saved in this browser only. Add your Supabase keys to go live.</div>}
        </div>
      </aside>
      <main className="main">
        {mode === 'demo' && (
          <div className="banner row between" role="note" style={{ gap: 12, flexWrap: 'wrap' }}>
            <span>Demo mode: everything you see is made-up sample data, saved in this browser only.</span>
            <a className="btn sm pri" href={REPO_URL} target="_blank" rel="noreferrer">Set up your own free copy</a>
          </div>
        )}
        {error && <div className="err" role="alert">{error}</div>}
        {!loading && <SyncBar />}
        {loading ? <><Loader /><DashboardSkeleton /></>
          : noAdded && pathname !== '/settings' ? (
            <GetStarted />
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

      {/* ---- phone: "More" sheet and bottom tab bar ---- */}
      {more && (
        <div className="sheet-back" onClick={() => setMore(false)}>
          <div className="sheet" role="dialog" aria-label="More" onClick={e => e.stopPropagation()}>
            {moreLinks.map(l => (
              <NavLink key={l.to} to={l.to} className={({ isActive }) => `nav ${isActive ? 'active' : ''}`}>{icon(l.d, 21)}{l.label}</NavLink>
            ))}
            <div className="lbl row" style={{ gap: 10, padding: '10px 12px 4px', fontSize: 12 }}>
              <span className="dot" />{mode === 'cloud' ? `Cloud journal - ${accounts.length} account${accounts.length === 1 ? '' : 's'}` : 'Demo mode - sample data'}
            </div>
            <ThemeSwitch />
            {mode === 'cloud' && <button className="btn" type="button" onClick={() => void signOut()}>Sign out</button>}
          </div>
        </div>
      )}
      <nav className="tabbar" aria-label="Main">
        {tabLinks.map(l => noAdded ? (
          <span key={l.to} className="tab-item disabled" aria-disabled="true">{icon(l.d, 22)}{SHORT[l.to]}</span>
        ) : (
          <NavLink key={l.to} to={l.to} end={l.to === '/'} className={({ isActive }) => `tab-item ${isActive ? 'active' : ''}`}>{icon(l.d, 22)}{SHORT[l.to]}</NavLink>
        ))}
        <button type="button" className={`tab-item ${onMore || more ? 'active' : ''}`} aria-expanded={more} onClick={() => setMore(m => !m)}>
          {icon('M5 12h.01M12 12h.01M19 12h.01', 22)}More
        </button>
      </nav>
    </div>
  );
}
