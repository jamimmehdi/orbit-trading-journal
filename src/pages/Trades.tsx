import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../data/store';
import { computeStats } from '../lib/stats';
import { acctNo, duration, fmtDateTime, money, price, reasonLabel } from '../lib/format';
import { EmptyState, PageHeader, SidePill, SymbolBadge } from '../components/ui';
import { TradeCard } from '../components/TradeCard';
import type { Trade } from '../types';

type Sort = 'close' | 'net';

function toCsv(rows: Trade[]): string {
  const head = ['account', 'id', 'symbol', 'side', 'volume', 'open_time', 'close_time', 'open_price', 'close_price', 'sl', 'tp', 'commission', 'swap', 'profit', 'net', 'reason', 'tags', 'notes'];
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = rows.map(t => [t.accountId, t.id, t.symbol, t.side, t.volume, t.openTime, t.closeTime, t.openPrice, t.closePrice, t.sl, t.tp, t.commission, t.swap, t.profit, t.net, t.reason, t.tags.join('|'), t.notes].map(esc).join(','));
  return [head.join(','), ...lines].join('\n');
}

// remount when the account changes, so filters from one account never carry over to another
export default function Trades() {
  const { activeAccount } = useStore();
  return <TradesBody key={activeAccount?.id ?? 'none'} />;
}

function TradesBody() {
  const { trades, allAccounts } = useStore();
  const numberOf = (accountId: string) => { const a = allAccounts.find(x => x.id === accountId); return a ? acctNo(a) : accountId; };
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [symbol, setSymbol] = useState('');
  const [side, setSide] = useState('');
  const [result, setResult] = useState('');
  const [reason, setReason] = useState('');
  const [tag, setTag] = useState('');
  const [range, setRange] = useState('all');
  const [sort, setSort] = useState<Sort>('close');

  const symbols = useMemo(() => [...new Set(trades.map(t => t.symbol))].sort(), [trades]);
  const tags = useMemo(() => [...new Set(trades.flatMap(t => t.tags))].sort(), [trades]);

  const rows = useMemo(() => {
    const now = Date.now();
    const days = range === '7' ? 7 : range === '30' ? 30 : 0;
    const needle = q.trim().toLowerCase();
    const out = trades.filter(t =>
      (!symbol || t.symbol === symbol) && (!side || t.side === side) && (!reason || t.reason === reason) && (!tag || t.tags.includes(tag)) &&
      (!result || (result === 'win' ? t.net > 0 : t.net < 0)) &&
      (!days || now - new Date(t.closeTime).getTime() <= days * 864e5) &&
      (!needle || [t.symbol, t.notes, t.review, ...t.tags].join(' ').toLowerCase().includes(needle))
    );
    return sort === 'net' ? [...out].sort((a, b) => b.net - a.net) : out;
  }, [trades, q, symbol, side, result, reason, tag, range, sort]);

  const s = useMemo(() => computeStats(rows), [rows]);

  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'orbit-trades.csv'; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <PageHeader eyebrow="Every closed trade" title="Trade log">
        <button type="button" className="btn" onClick={exportCsv} disabled={rows.length === 0}>Export CSV</button>
      </PageHeader>

      <section className="grid-auto kpis" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 14 }} aria-label="Totals for the filtered trades">
        {[
          { label: 'Trades', value: String(s.count), cls: '' },
          { label: 'Net P/L', value: money(s.net, { sign: true }), cls: s.net >= 0 ? 'pos' : 'neg' },
          { label: 'Win rate', value: `${Math.round(s.winRate)}%`, cls: '' },
          { label: 'Volume', value: `${s.volume.toFixed(2)} lots`, cls: '' }
        ].map(x => (
          <div key={x.label} className="g" style={{ padding: '16px 18px', borderRadius: 16 }}>
            <div className="lbl">{x.label}</div><div className={`disp num ${x.cls}`} style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>{x.value}</div>
          </div>
        ))}
      </section>

      <section className="g wrap" style={{ gap: 14, alignItems: 'flex-end', padding: '16px 18px' }}>
        <div className="fld" style={{ flex: '1 1 220px' }}><label className="lbl" htmlFor="q">Search</label><input id="q" type="search" placeholder="Symbol, note or tag" value={q} onChange={e => setQ(e.target.value)} /></div>
        <div className="fld"><label className="lbl" htmlFor="f1">Symbol</label><select id="f1" value={symbol} onChange={e => setSymbol(e.target.value)}><option value="">All symbols</option>{symbols.map(x => <option key={x}>{x}</option>)}</select></div>
        <div className="fld"><label className="lbl" htmlFor="f2">Side</label><select id="f2" value={side} onChange={e => setSide(e.target.value)}><option value="">Buy and sell</option><option value="BUY">Buy</option><option value="SELL">Sell</option></select></div>
        <div className="fld"><label className="lbl" htmlFor="f3">Result</label><select id="f3" value={result} onChange={e => setResult(e.target.value)}><option value="">Wins and losses</option><option value="win">Wins</option><option value="loss">Losses</option></select></div>
        <div className="fld"><label className="lbl" htmlFor="f4">Closed by</label><select id="f4" value={reason} onChange={e => setReason(e.target.value)}><option value="">Any reason</option><option value="TAKE_PROFIT">Take profit</option><option value="STOP_LOSS">Stop loss</option><option value="MANUAL">Manual</option></select></div>
        <div className="fld"><label className="lbl" htmlFor="f5">Tag</label><select id="f5" value={tag} onChange={e => setTag(e.target.value)}><option value="">Any tag</option>{tags.map(x => <option key={x}>{x}</option>)}</select></div>
        <div className="fld"><label className="lbl" htmlFor="f6">Dates</label><select id="f6" value={range} onChange={e => setRange(e.target.value)}><option value="all">All time</option><option value="30">Last 30 days</option><option value="7">Last 7 days</option></select></div>
        <div className="fld"><label className="lbl" htmlFor="f7">Sort by</label><select id="f7" value={sort} onChange={e => setSort(e.target.value as Sort)}><option value="close">Newest first</option><option value="net">Biggest P/L first</option></select></div>
      </section>

      <section className="g" style={{ padding: '6px 0 0', overflow: 'hidden' }}>
        {rows.length === 0 ? <EmptyState title="No trades match" text="Try clearing a filter or switching account." /> : (<>
          <div className="only-phone">{rows.map(t => <TradeCard key={`${t.accountId}:${t.id}`} t={t} />)}</div>
          <div className="scroll-x only-desktop">
            <table style={{ minWidth: 1120 }}>
              <thead><tr><th>Symbol</th><th>Closed (IST)</th><th>Account</th><th style={{ textAlign: 'right' }}>Volume</th><th>Entry to exit</th><th>Held</th><th>Closed by</th><th>Tags</th><th style={{ textAlign: 'right' }}>Net P/L</th></tr></thead>
              <tbody>
                {rows.map(t => (
                  <tr key={`${t.accountId}:${t.id}`} className="clickable" tabIndex={0} onClick={() => nav(`/trades/${t.accountId}/${t.id}`)}
                    onKeyDown={e => { if (e.key === 'Enter') nav(`/trades/${t.accountId}/${t.id}`); }}>
                    <td><div className="row" style={{ gap: 12 }}><SymbolBadge symbol={t.symbol} /><div><div style={{ fontWeight: 600 }}>{t.symbol}</div><SidePill side={t.side} /></div></div></td>
                    <td className="num">{fmtDateTime(t.closeTime)}</td><td className="num">{numberOf(t.accountId)}</td>
                    <td className="num" style={{ textAlign: 'right' }}>{t.volume.toFixed(2)}</td>
                    <td className="num">{price(t.openPrice)} to {price(t.closePrice)}</td>
                    <td className="num">{duration(t.openTime, t.closeTime)}</td><td>{reasonLabel[t.reason]}</td>
                    <td>{t.tags.map(x => <span key={x} className="tag" style={{ marginRight: 6 }}>{x}</span>)}</td>
                    <td className={`num ${t.net >= 0 ? 'pos' : 'neg'}`} style={{ textAlign: 'right', fontWeight: 700, fontSize: 14 }}>{money(t.net, { sign: true })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>)}
        <div className="row between lbl" style={{ padding: '14px 18px', borderTop: '1px solid rgba(255,255,255,.06)' }}>
          <span>Showing {rows.length} of {trades.length}</span>
        </div>
      </section>
    </>
  );
}
