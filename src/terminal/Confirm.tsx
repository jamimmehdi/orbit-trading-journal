import { useRef, useState } from 'react';
import type { Intent, TradeBody } from './real';

export interface Result { ok: boolean; unknown?: boolean; error?: string }

/** The last step before anything reaches the broker. */
export function Confirm({ intent, send, onDone, onCancel }: { intent: Intent; send: (b: TradeBody) => Promise<Result>; onDone: () => void; onCancel: () => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [unsure, setUnsure] = useState(false);
  // the same key on a retry after no answer means the platform will not place the order twice
  const key = useRef(crypto.randomUUID());

  const go = async () => {
    setBusy(true); setProblem(null);
    let r: Result;
    try { r = await send({ ...intent.body, key: key.current }); }
    catch { r = { ok: false, unknown: true, error: 'No answer from the server' }; }
    setBusy(false);
    if (r.ok) { onDone(); return; }
    if (!r.unknown) key.current = crypto.randomUUID();
    setUnsure(!!r.unknown);
    setProblem(r.unknown ? `${r.error}. It may or may not have gone through: check Positions before trying again.` : r.error ?? 'The order was refused');
  };

  return (
    <div className="tm-modal">
      <div className="tm-dialog" role="alertdialog" aria-modal="true" aria-label={intent.title}>
        <h2>{intent.title}</h2>
        <dl className="tm-facts">{intent.lines.map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {intent.warn && <div className="term-note bad">{intent.warn}</div>}
        {problem && <div className="term-note bad" role="status">{problem}</div>}
        <div className="tm-dialog-row">
          <button type="button" className="term-close" onClick={onCancel} disabled={busy} autoFocus>Cancel</button>
          <button type="button" className="tm-go" onClick={go} disabled={busy}>{busy ? 'Sending…' : unsure ? 'Send again' : intent.button}</button>
        </div>
      </div>
    </div>
  );
}
