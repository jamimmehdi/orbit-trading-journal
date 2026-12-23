import { useState } from 'react';
import { GROUPS, INSTRUMENTS, instrument } from './instruments';
import { changePct, lastPrice, show } from './feed';

const read = (key: string, fallback: string[]) => { try { const v = JSON.parse(localStorage.getItem(key) ?? 'null'); return Array.isArray(v) ? (v as string[]) : fallback; } catch { return fallback; } };
const write = (key: string, v: string[]) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* ignore */ } };

export function useFavorites() {
  const [list, setList] = useState(() => read('orbit.term.fav', []));
  const toggle = (s: string) => setList(prev => { const next = prev.includes(s) ? prev.filter(x => x !== s) : [...prev, s]; write('orbit.term.fav', next); return next; });
  return { list, toggle };
}

/** Round badge standing in for a flag or coin icon. */
export function Badge({ symbol }: { symbol: string }) {
  const i = instrument(symbol);
  return <span className={`tm-badge tm-${i.group.toLowerCase()}`} aria-hidden="true">{i.group === 'FX' ? i.base.slice(0, 2) : i.symbol.slice(0, 2)}</span>;
}

type Tab = 'fav' | 'movers' | 'search';
const ICON: Record<string, string> = { FX: '$', Crypto: '₿', Popular: '🔥', Commodities: '◆', Indices: '▤' };

export function Watchlist({ symbol, favorites, onPick, onFav }: { symbol: string; favorites: string[]; onPick: (s: string) => void; onFav: (s: string) => void }) {
  const [tab, setTab] = useState<Tab>('search');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(() => read('orbit.term.groups', []));
  const flip = (id: string) => setOpen(prev => { const next = prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]; write('orbit.term.groups', next); return next; });

  const row = (s: string) => {
    const i = instrument(s), c = changePct(s), fav = favorites.includes(s);
    return (
      <div key={s} className="tm-row" data-active={s === symbol}>
        <button type="button" className="tm-star" aria-pressed={fav} aria-label={`${fav ? 'Remove' : 'Add'} ${s} ${fav ? 'from' : 'to'} favorites`} onClick={() => onFav(s)}>{fav ? '★' : '☆'}</button>
        <button type="button" className="tm-pick" aria-current={s === symbol} onClick={() => onPick(s)}>
          <Badge symbol={s} />
          <span className="tm-id"><b>{s}</b><small>{i.name}</small></span>
          <span className="tm-px"><b>{show(lastPrice(s), i.digits)}</b><small className={c < 0 ? 'neg' : 'pos'}>{Number.isFinite(c) ? `${c >= 0 ? '+' : ''}${c.toFixed(2)}%` : ''}</small></span>
        </button>
      </div>
    );
  };

  const q = query.trim().toLowerCase();
  const found = q ? INSTRUMENTS.filter(i => `${i.symbol} ${i.name}`.toLowerCase().includes(q)).map(i => i.symbol) : null;
  // only worked out on its own tab: with live prices, asking for a symbol's price makes it be fetched
  const size = (s: string) => Math.abs(changePct(s)) || 0;
  const movers = tab === 'movers' ? [...INSTRUMENTS].map(i => i.symbol).sort((a, b) => size(b) - size(a)).slice(0, 12) : [];

  return (
    <div className="tm-card tm-watch">
      <div className="tm-watch-tabs">
        <button type="button" aria-pressed={tab === 'fav'} onClick={() => setTab('fav')}>★ Favorites</button>
        <button type="button" aria-pressed={tab === 'movers'} onClick={() => setTab('movers')}>🔥 Top Movers</button>
        <button type="button" className="tm-find" aria-pressed={tab === 'search'} aria-label="Search and groups" onClick={() => setTab('search')}>⌕</button>
      </div>
      {tab === 'search' && <input className="tm-search" aria-label="Search symbols" placeholder="Search symbols" value={query} onChange={e => setQuery(e.target.value)} />}
      <div className="tm-head"><span>Symbol</span><span>Price</span></div>
      <div className="term-scroll">
        {tab === 'fav' && (favorites.length ? favorites.map(row) : <p className="tm-none">Press ☆ next to a symbol to keep it here.</p>)}
        {tab === 'movers' && movers.map(row)}
        {tab === 'search' && (found
          ? (found.length ? found.map(row) : <p className="tm-none">No symbol matches “{query}”.</p>)
          : GROUPS.map(g => (
            <div key={g.id}>
              <button type="button" className="tm-group" aria-expanded={open.includes(g.id)} onClick={() => flip(g.id)}>
                <span><i aria-hidden="true">{ICON[g.id]}</i>{g.id}<em>{g.symbols.length}</em></span><span aria-hidden="true">{open.includes(g.id) ? '⌃' : '⌄'}</span>
              </button>
              {open.includes(g.id) && g.symbols.map(row)}
            </div>
          )))}
      </div>
    </div>
  );
}
