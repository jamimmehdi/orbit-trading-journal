import { Link } from 'react-router-dom';
import type { Trade } from '../types';
import { duration, fmtDateTime, money, price, reasonLabel } from '../lib/format';
import { SidePill, SymbolBadge } from './ui';

/** One trade as a tappable card. Used on phones instead of a wide table. */
export function TradeCard({ t }: { t: Trade }) {
  return (
    <Link to={`/trades/${t.accountId}/${t.id}`} className="trade-card">
      <div className="row" style={{ gap: 12 }}>
        <SymbolBadge symbol={t.symbol} size={40} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="row" style={{ gap: 8 }}><span style={{ fontWeight: 700, fontSize: 15 }}>{t.symbol}</span><SidePill side={t.side} /></div>
          <div className="lbl num" style={{ marginTop: 2 }}>{fmtDateTime(t.closeTime)}</div>
        </div>
        <div className={`disp num ${t.net >= 0 ? 'pos' : 'neg'}`} style={{ fontSize: 20, fontWeight: 700 }}>{money(t.net, { sign: true })}</div>
      </div>
      <div className="lbl num" style={{ marginTop: 10, lineHeight: 1.6 }}>
        {t.volume.toFixed(2)} lots - {price(t.openPrice)} to {price(t.closePrice)} - held {duration(t.openTime, t.closeTime)} - {reasonLabel[t.reason]}
      </div>
      {t.tags.length > 0 && <div className="wrap" style={{ gap: 6, marginTop: 8 }}>{t.tags.map(x => <span key={x} className="tag">{x}</span>)}</div>}
    </Link>
  );
}
