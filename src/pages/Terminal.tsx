import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { darkTheme } from 'openalgo-charts';
import { createWidget, type Widget } from 'openalgo-charts/widget';
import { applyTheme } from '../lib/theme';
import 'openalgo-charts/indicators';
import { useStore } from '../data/store';
import { computeDrawdown } from '../lib/drawdown';
import { money, TZ } from '../lib/format';
import { instrument, marginUsd, profitUsd } from '../terminal/instruments';
import { onTick, quote, source, setSource } from '../terminal/feed';
import { connectLive, known } from '../terminal/live';
import { setInstruments } from '../terminal/instruments';
import type { Source } from '../terminal/simFeed';
import { supabase } from '../lib/supabase';
import { close, emptyBook, exitPrice, movePending, openProfit, place, setPendingStop, setStop, step, type Book, type NewOrder, type Side } from '../terminal/paper';
import { useFavorites, Watchlist } from '../terminal/Watchlist';
import { Ticket, type Draft, type Drag, type Prefill } from '../terminal/Ticket';
import { orderBody, toState, type Intent, type RealState, type TradeBody } from '../terminal/real';
import { Confirm, type Result } from '../terminal/Confirm';
import '../terminal/terminal.css';

const px = (symbol: string, v: number) => v.toFixed(instrument(symbol).digits);
const tone = (amount: number) => (amount < 0 ? '#e5486a' : '#0f9d8a');
const load = (key: string): Book => { try { const raw = localStorage.getItem(key); if (raw) return { ...emptyBook(), ...JSON.parse(raw) }; } catch { /* ignore */ } return emptyBook(); };

// near-black chart, matching terminal.css
const CHART_THEME = { ...darkTheme, background: '#0a0a0b', grid: '#17171a', axisLine: '#222226', paneSeparator: '#222226' };

export default function Terminal() {
  const { activeAccount, accounts, setActiveAccountId, trades, loading } = useStore();
  // the trading screen is always the dark Terminal look; leaving it restores the theme chosen for Orbit
  useEffect(() => { applyTheme('terminal'); return () => applyTheme(); }, []);
  if (loading) return <div className="term-empty">Loading…</div>;
  if (!activeAccount) {
    return (
      <div className="term-empty">
        <p>Pick an account to open its terminal.</p>
        {accounts.map(a => <button key={a.id} type="button" className="btn" onClick={() => setActiveAccountId(a.id)}>{a.nickname}</button>)}
        <Link to="/" className="link">Back to Orbit</Link>
      </div>
    );
  }
  const room = computeDrawdown(activeAccount, trades);
  return <Market key={activeAccount.id} accountId={activeAccount.id} name={activeAccount.nickname} balance={activeAccount.balance} realRoom={room?.available ?? null} />;
}

type DeskProps = { accountId: string; name: string; balance: number; realRoom: number | null };

// the edge function explains failures in JSON; supabase-js hides that behind a generic message
async function serverCall(accountId: string, action: 'market' | 'state' | 'trade', body: Record<string, unknown>) {
  const { data, error } = await supabase!.functions.invoke('mt-sync', { body: { ...body, action, accountId } });
  if (!error) return data;
  let text = error.message;
  try { text = (await (error as { context: Response }).context.json()).error || text; } catch { /* keep generic */ }
  if (text === 'Unknown action') text = 'the mt-sync function needs to be deployed again';
  throw new Error(text);
}

/** Picks the price source before the screen is built: the account's platform if it answers, else the simulator. */
function Market(props: DeskProps) {
  const [state, setState] = useState<{ source?: Source; why?: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let gone = false;
    const simulate = (why?: string) => { if (gone) return; setSource(); setInstruments(); setState({ why }); };
    if (!supabase) simulate();
    else connectLive(body => serverCall(props.accountId, 'market', body), text => { if (!gone) setProblem(text); })
      .then(s => { if (gone) return; setSource(s); setState({ source: s }); })
      .catch(e => simulate(e instanceof Error ? e.message : 'could not reach the platform'));
    return () => { gone = true; setSource(); setInstruments(); };
  }, [props.accountId]);
  if (!state) return <div className="term-empty">Connecting to live prices…</div>;
  const note = !state.source ? `Simulation · made-up prices, no real orders${state.why ? ` · No live prices: ${state.why}` : ''}`
    : problem ? `Live prices paused: ${problem}` : null;
  return <Desk {...props} note={note} />;
}

function Desk({ accountId, name, balance, realRoom, note }: DeskProps & { note: string | null }) {
  const prices = source();
  // paper trades made at made-up prices are kept apart from ones made at real prices
  const key = `orbit.paper.${prices.live ? 'live.' : ''}${accountId}`;
  const [book, setBook] = useState<Book>(() => load(key));
  // the charted symbol is remembered per account, so a refresh comes back to it
  const symbolKey = `orbit.term.symbol.${accountId}`;
  const [symbol, setSymbol] = useState(() => { let s: string | null = null; try { s = localStorage.getItem(symbolKey); } catch { /* ignore */ } return s && known(s) ? s : prices.defaultSymbol; });
  const [tab, setTab] = useState<'positions' | 'pending' | 'history'>('positions');
  const [panel, setPanel] = useState<'chart' | 'list' | 'order'>('chart');
  const [prefill, setPrefill] = useState<Prefill | null>(null);
  const [listOpen, setListOpen] = useState(true);
  const [bookOpen, setBookOpen] = useState(true);
  const fav = useFavorites();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragDraft = (role: Drag['role'], value: number | null) => setDrag(d => ({ n: (d?.n ?? 0) + 1, role, value }));
  const [, setBeat] = useState(0);
  const host = useRef<HTMLDivElement>(null);
  const widget = useRef<Widget | null>(null);
  const dragging = useRef(false);
  const marks = useRef(new Map<string, ReturnType<Widget['chart']['addPriceLine']>>());   // our dashed lines and amount tags
  // real orders start off, and stay as chosen through a refresh of this browser tab only
  const realKey = `orbit.term.real.${accountId}`;
  const [realOn, setRealOn] = useState(false);
  const [real, setReal] = useState<RealState | null>(null);
  const [realProblem, setRealProblem] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [intent, setIntent] = useState<Intent | null>(null);
  const [placed, setPlaced] = useState(0);
  const view = realOn && real ? real.book : book;
  const levels = useRef({ book: view, draft: null as Draft | null });

  const refresh = async () => {
    try { setReal(toState(await serverCall(accountId, 'state', {}))); setRealProblem(null); return true; }
    catch (e) { setRealProblem(e instanceof Error ? e.message : 'Could not read the account'); return false; }
  };
  useEffect(() => {
    if (!realOn) return;
    const id = setInterval(() => { if (!document.hidden) void refresh(); }, 5000);
    return () => clearInterval(id);
  }, [realOn]);
  const switchReal = async () => {
    setAsking(false);
    if (await refresh()) { setRealOn(true); try { sessionStorage.setItem(realKey, '1'); } catch { /* ignore */ } }
  };
  const switchPaper = () => { setRealOn(false); setIntent(null); try { sessionStorage.removeItem(realKey); } catch { /* ignore */ } };
  useEffect(() => {
    let kept = false;
    try { kept = sessionStorage.getItem(realKey) === '1'; } catch { /* ignore */ }
    if (kept && prices.live) void switchReal();
  }, []);

  // every change to the real account is described here and only sent from the confirmation box
  const ask = (i: Intent) => setIntent(i);
  const refuse = (text: string) => setRealProblem(text);
  const describe = (symbol: string, side: Side, lots: number): [string, string][] => [['Symbol', symbol], ['Side', side], ['Volume', `${lots} lots`]];
  const actions = {
    order(o: NewOrder): string | null {
      if (!realOn) { setBook(b => place(b, o, quote(o.symbol))); setTab(o.kind === 'MARKET' ? 'positions' : 'pending'); return null; }
      const at = o.price ?? (o.side === 'BUY' ? quote(o.symbol).ask : quote(o.symbol).bid);
      const risk = o.sl === null ? null : Math.abs(profitUsd(o.symbol, o.side, o.lots, at, o.sl));
      ask({
        title: `Real ${o.side.toLowerCase()} ${o.kind.toLowerCase()} order`,
        lines: [...describe(o.symbol, o.side, o.lots), ['Price', o.kind === 'MARKET' ? `market, about ${px(o.symbol, at)}` : px(o.symbol, at)],
          ['Stop loss', o.sl === null ? 'none' : px(o.symbol, o.sl)], ['Take profit', o.tp === null ? 'none' : px(o.symbol, o.tp)], ['Loss at stop', risk === null ? 'not limited' : money(risk)]],
        warn: o.sl === null ? 'No stop loss: the loss on this order has no limit.' : realRoom !== null && risk! > realRoom ? `This risks more than the ${money(realRoom)} left under your drawdown rules.` : undefined,
        button: `${o.side === 'BUY' ? 'Buy' : 'Sell'} ${o.lots} ${o.symbol}`, body: orderBody(o)
      });
      return null;
    },
    closePosition(id: string) {
      if (!realOn) { setBook(b => { const p = b.positions.find(x => x.id === id); return p ? close(b, p.id, quote(p.symbol)) : b; }); return; }
      const p = view.positions.find(x => x.id === id);
      if (p) ask({ title: 'Close real position', lines: [...describe(p.symbol, p.side, p.lots), ['Profit now', money(openProfit(p, quote(p.symbol)), { sign: true })]], button: 'Close position', body: { op: 'close', id } });
    },
    stop(id: string, role: 'sl' | 'tp', value: number | null) {
      const word = role === 'sl' ? 'Stop loss' : 'Take profit';
      const open = view.positions.find(x => x.id === id), waiting = view.pending.find(x => x.id === id);
      const item = open ?? waiting;
      if (!item) return;
      const next = open ? setStop(view, id, role, value, quote(item.symbol)).positions.find(x => x.id === id)! : setPendingStop(view, id, role, value).pending.find(x => x.id === id)!;
      if (!realOn) { setBook(b => (b.positions.some(x => x.id === id) ? setStop(b, id, role, value, quote(item.symbol)) : setPendingStop(b, id, role, value))); return; }
      if (value !== null && next[role] === item[role]) { refuse(`${word} is on the wrong side of the price, so it was not changed`); return; }
      ask({
        title: `${value === null ? 'Remove' : 'Change'} ${word.toLowerCase()}`,
        lines: [...describe(item.symbol, item.side, item.lots), ['From', item[role] === null ? 'none' : px(item.symbol, item[role]!)], ['To', next[role] === null ? 'none' : px(item.symbol, next[role]!)]],
        warn: value === null && role === 'sl' ? 'Without a stop loss the loss has no limit.' : undefined,
        button: 'Change it', body: { op: open ? 'modify' : 'modifyPending', id, [role]: next[role] }
      });
    },
    movePendingTo(id: string, price: number) {
      const o = view.pending.find(x => x.id === id);
      if (!o) return;
      const moved = movePending(view, id, price, quote(o.symbol)).pending.find(x => x.id === id)!;
      if (!realOn) { setBook(b => movePending(b, id, price, quote(o.symbol))); return; }
      if (moved.kind !== o.kind) { refuse(`A ${o.kind.toLowerCase()} order cannot be dragged across the price. Cancel it and place a new one`); return; }
      ask({
        title: 'Move pending order', lines: [...describe(o.symbol, o.side, o.lots), ['From', px(o.symbol, o.price)], ['To', px(o.symbol, moved.price)],
          ['Stop loss', moved.sl === null ? 'none' : px(o.symbol, moved.sl)], ['Take profit', moved.tp === null ? 'none' : px(o.symbol, moved.tp)]],
        button: 'Move order', body: { op: 'modifyPending', id, price: moved.price, ...(moved.sl !== null ? { sl: moved.sl } : {}), ...(moved.tp !== null ? { tp: moved.tp } : {}) }
      });
    },
    cancel(id: string) {
      if (!realOn) { setBook(b => ({ ...b, pending: b.pending.filter(x => x.id !== id) })); return; }
      const o = view.pending.find(x => x.id === id);
      if (o) ask({ title: 'Cancel real order', lines: [...describe(o.symbol, o.side, o.lots), ['Price', px(o.symbol, o.price)]], button: 'Cancel order', body: { op: 'cancel', id } });
    }
  };
  // the chart's listeners are attached once, so they reach the current actions through this
  const act = useRef(actions);
  act.current = actions;

  useEffect(() => onTick(() => { setBook(b => step(b, quote)); setBeat(n => n + 1); }), []);
  useEffect(() => { try { localStorage.setItem(symbolKey, symbol); } catch { /* ignore */ } }, [symbolKey, symbol]);
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(book)); } catch { /* ignore */ } }, [key, book]);

  // right-click on the chart only fills in the ticket; the order is still confirmed with Buy or Sell
  const onChartOrder = useRef((_: { side: Side; type: string; price: number | null }) => {});
  onChartOrder.current = o => {
    setPrefill(p => ({ n: (p?.n ?? 0) + 1, pending: o.type !== 'MARKET', price: o.type === 'MARKET' ? null : o.price, side: o.side }));
    setPanel('order');
  };

  useEffect(() => {
    const first = symbol;
    const w = createWidget(host.current!, {
      feed: prices.feed, symbol: first, exchange: prices.exchange, interval: '5m', ...(prices.intervals ? { intervals: prices.intervals } : {}), theme: CHART_THEME, timezone: TZ, persist: 'orbit-terminal', mobile: 'auto',
      navigation: { mousePan: 'both' },   // drag the chart up and down as well as sideways
      onOrder: o => onChartOrder.current(o)
    });
    widget.current = w;
    // a layout saved earlier may still say horizontal only
    void w.ready.then(() => { if (!w.isDestroyed) w.chart.setNavigationOptions({ mousePan: 'both' }); });
    // restoring the saved chart layout can bring back another symbol; the remembered one wins
    let restored = false;
    void w.ready.then(() => { if (w.isDestroyed) return; restored = true; if (w.symbol() !== first) w.setSymbol(first, prices.exchange); setSymbol(first); });
    const offSymbol = w.on('symbol', s => { if (restored) setSymbol(s.symbol); });
    const t = w.chart;
    const offs = [
      t.on('trading:order_modify', (e: unknown) => {
        const { orderId, newPrice } = e as { orderId: string; newPrice: number };
        if (orderId === 'draft') { dragDraft('price', newPrice); return; }
        act.current.movePendingTo(orderId, newPrice);
      }),
      t.on('trading:bracket_modify', (e: unknown) => {
        const { parentId, bracketRole, newPrice } = e as { parentId: string; bracketRole: 'sl' | 'tp'; newPrice: number };
        if (parentId === 'draft') { dragDraft(bracketRole, newPrice); return; }
        act.current.stop(parentId, bracketRole, newPrice);
      }),
      t.on('trading:order_cancel', (e: unknown) => {
        const { orderId } = e as { orderId: string };
        const [id, role] = orderId.split(':');
        if (id === 'draft') { dragDraft((role as 'sl' | 'tp' | undefined) ?? 'price', null); return; }
        if (role) act.current.stop(id, role as 'sl' | 'tp', null);
        else act.current.cancel(id);
      }),
      t.on('trading:position_close', (e: unknown) => {
        const { positionId } = e as { positionId: string };
        act.current.closePosition(positionId);
      })
    ];

    // while a line is held, show a dashed guide with the price and what that level would win or lose
    let guide: ReturnType<typeof t.addPriceLine> | null = null;
    offs.push(t.subscribeDrag((externalId, price) => {
      const [id, role] = externalId.replace(/^ord:/, '').split(':');
      const { book: b, draft: d } = levels.current;
      const order = id === 'draft' ? d : b.pending.find(x => x.id === id);
      const position = b.positions.find(x => x.id === id);
      const symbol = w.symbol();
      const item = position ?? order;
      if (!externalId.startsWith('ord:') || !item) return;
      dragging.current = true;
      const entry = position ? position.entry : order!.price;
      const result = role ? ` · ${money(profitUsd(symbol, item.side, item.lots, entry, price), { sign: true })}` : '';
      const label = `${role === 'sl' ? 'Stop loss' : role === 'tp' ? 'Take profit' : 'Order price'} ${px(symbol, price)}${result}`;
      const color = role === 'sl' ? '#f0516a' : role === 'tp' ? '#17a89b' : '#5cb8ff';
      if (!guide) guide = t.addPriceLine({ id: 'drag-guide', price, color, dashed: true, lineWidth: 1, leftLabel: label });
      else { guide.setPrice(price); guide.setLeftLabel(label); }
    }, () => {
      dragging.current = false;
      if (guide) { t.removePrimitive(guide); guide = null; }
      setBeat(n => n + 1);
    }));
    return () => { offSymbol(); offs.forEach(f => f()); w.destroy(); widget.current = null; marks.current.clear(); };
  }, []);

  // draw positions, stops, targets and pending orders of the charted symbol
  useEffect(() => {
    levels.current = { book: view, draft };
    const trading = widget.current?.chart.trading;
    if (!trading || dragging.current) return;   // redrawing would snap a held line back to its old price
    const open = view.positions.filter(p => p.symbol === symbol);
    trading.setPositions(open.map(p => ({ id: p.id, side: p.side === 'BUY' ? 'long' as const : 'short' as const, entryPrice: p.entry, size: p.lots, color: tone(openProfit(p, quote(symbol))) })));
    trading.setOrders([
      ...open.flatMap(p => (['sl', 'tp'] as const).filter(r => p[r] !== null).map(r => ({
        id: `${p.id}:${r}`, type: r === 'sl' ? 'stop' as const : 'limit' as const, side: p.side === 'BUY' ? 'sell' as const : 'buy' as const,
        price: p[r]!, size: p.lots, parentId: p.id, bracketRole: r, draggable: true, lineStyle: 'dashed' as const
      }))),
      ...[...view.pending.filter(o => o.symbol === symbol), ...(draft ? [{ ...draft, id: 'draft' }] : [])].flatMap(o => [
        { id: o.id, type: o.kind === 'LIMIT' ? 'limit' as const : 'stop' as const, side: o.side === 'BUY' ? 'buy' as const : 'sell' as const, price: o.price, size: o.lots, draggable: true, ...(o.id === 'draft' ? { lineStyle: 'dashed' as const } : {}) },
        ...(['sl', 'tp'] as const).filter(r => o[r] !== null).map(r => ({
          id: `${o.id}:${r}`, type: r === 'sl' ? 'stop' as const : 'limit' as const, side: o.side === 'BUY' ? 'sell' as const : 'buy' as const,
          price: o[r]!, size: o.lots, parentId: o.id, bracketRole: r, draggable: true, lineStyle: 'dashed' as const
        }))
      ])
    ]);
    drawAmounts(open);
  });

  // Every stop and target keeps a dashed line across the chart, and each bar carries its amount in green or red.
  function drawAmounts(open: Book['positions']) {
    const chart = widget.current!.chart;
    const plot = Math.max(200, (host.current?.clientWidth ?? 800) - 90);
    const wanted = new Map<string, Parameters<typeof chart.addPriceLine>[0]>();
    // the amount tag sits just left of the chart's own bar, which starts 30% in from the right
    const tag = (id: string, price: number, amount: number) => {
      const badge = money(amount, { sign: true });
      wanted.set(`amt:${id}`, { id: `amt:${id}`, price, color: tone(amount), lineWidth: 1, badge, extentFromRight: Math.min(0.95, 0.3 + (badge.length * 7 + 20) / plot) });
    };
    const levelsOf = (o: { id: string; side: Side; lots: number; sl: number | null; tp: number | null }, entry: number) => {
      for (const r of ['sl', 'tp'] as const) {
        const at = o[r];
        if (at === null) continue;
        const amount = profitUsd(symbol, o.side, o.lots, entry, at) || 0;
        wanted.set(`dash:${o.id}:${r}`, { id: `dash:${o.id}:${r}`, price: at, color: tone(amount), lineWidth: 1, dashed: true });
        tag(`${o.id}:${r}`, at, amount);
      }
    };
    for (const p of open) { tag(p.id, p.entry, openProfit(p, quote(symbol))); levelsOf(p, p.entry); }
    for (const o of [...view.pending.filter(o => o.symbol === symbol), ...(draft ? [{ ...draft, id: 'draft' }] : [])]) levelsOf(o, o.price);
    for (const [id, line] of marks.current) if (!wanted.has(id)) { chart.removePrimitive(line); marks.current.delete(id); }
    for (const [id, options] of wanted) {
      const line = marks.current.get(id);
      if (line) { line.setPrice(options.price); line.setOptions(options); }
      else marks.current.set(id, chart.addPriceLine(options));
    }
  }

  const pick = (s: string) => { widget.current?.setSymbol(s, prices.exchange); setSymbol(s); setPrefill(null); setPanel('chart'); };

  const floating = view.positions.reduce((s, p) => s + openProfit(p, quote(p.symbol)), 0);
  const realised = book.closed.reduce((s, c) => s + c.net, 0);
  const onReal = realOn && real;
  const cash = onReal ? real.balance : balance + realised;
  const equity = onReal ? real.equity : balance + realised + floating;
  const used = view.positions.reduce((s, p) => s + marginUsd(p.symbol, p.lots, p.entry), 0);
  const free = onReal ? real.free : Math.max(0, equity - used);

  return (
    <div className="term" data-real={realOn} data-panel={panel} data-list={listOpen} data-book={bookOpen}>
      <header className="term-top">
        <Link to="/" className="term-back">← Overview</Link>
        <b className="term-name">{name}</b>
        <span className="term-sim">{note ?? (realOn ? 'REAL ORDERS · your broker account' : 'Live prices · paper orders, nothing is sent to your broker')}</span>
        {prices.live && <button type="button" role="switch" aria-checked={realOn} className="tm-toggle tm-real" onClick={() => (realOn ? switchPaper() : setAsking(true))}><i aria-hidden="true" />Real orders</button>}
        {realProblem && <span className="tm-problem" role="alert">{realProblem} <button type="button" aria-label="Dismiss" onClick={() => setRealProblem(null)}>✕</button></span>}
        <span className="term-stat">{realOn ? 'Balance' : 'Paper balance'} <b>{money(cash)}</b></span>
        <span className="term-stat">Equity <b>{money(equity)}</b></span>
        <span className="term-stat">Free funds <b>{money(free)}</b></span>
        <span className="term-stat">Open P/L <b className={floating < 0 ? 'neg' : floating > 0 ? 'pos' : ''}>{money(floating, { sign: true })}</b></span>
      </header>

      <aside className="term-list" aria-label="Instruments">
        <Watchlist symbol={symbol} favorites={fav.list} onPick={pick} onFav={fav.toggle} />
      </aside>

      <main className="term-chart">
        <div ref={host} className="term-host" />
        <button type="button" className="tm-handle tm-handle-list" aria-label={listOpen ? 'Hide instruments' : 'Show instruments'} onClick={() => setListOpen(!listOpen)}>{listOpen ? '‹' : '›'}</button>
        <button type="button" className="tm-handle tm-handle-book" aria-label={bookOpen ? 'Hide positions' : 'Show positions'} onClick={() => setBookOpen(!bookOpen)}>{bookOpen ? '⌄' : '⌃'}</button>
      </main>

      <aside className="term-ticket" aria-label="Order ticket">
        <Ticket symbol={symbol} free={free} equity={equity} realRoom={realRoom} favorite={fav.list.includes(symbol)} prefill={prefill} onFav={() => fav.toggle(symbol)} onOrder={actions.order} real={realOn} placed={placed} onDraft={setDraft} drag={drag} />
      </aside>

      <section className="term-book">
        <div className="term-tabs">
          <button type="button" aria-pressed={tab === 'positions'} onClick={() => setTab('positions')}>Positions ({view.positions.length})</button>
          <button type="button" aria-pressed={tab === 'pending'} onClick={() => setTab('pending')}>Pending ({view.pending.length})</button>
          <button type="button" aria-pressed={tab === 'history'} onClick={() => setTab('history')}>History{realOn ? '' : ` (${book.closed.length})`}</button>
          {!realOn && <button type="button" className="term-reset" onClick={() => { setBook(emptyBook()); }}>Reset paper trades</button>}
        </div>
        <div className="term-scroll">
          {tab === 'positions' && (view.positions.length === 0 ? <p>No open positions.</p> : (
            <table><thead><tr><th>Symbol</th><th>Side</th><th>Lots</th><th>Entry</th><th>Now</th><th>SL</th><th>TP</th><th>P/L</th><th /></tr></thead>
              <tbody>{view.positions.map(p => { const pq = quote(p.symbol), pl = openProfit(p, pq); return (
                <tr key={p.id}><td><button type="button" className="term-link" onClick={() => pick(p.symbol)}>{p.symbol}</button></td><td className={p.side === 'BUY' ? 'pos' : 'neg'}>{p.side}</td><td>{p.lots}</td><td>{px(p.symbol, p.entry)}</td><td>{px(p.symbol, exitPrice(p, pq))}</td>{(['sl', 'tp'] as const).map(r => <td key={r}>{p[r] === null ? <button type="button" className="term-close" onClick={() => { actions.stop(p.id, r, exitPrice(p, pq) + (r === 'sl' ? -20 : 40) * (p.side === 'BUY' ? 1 : -1) * instrument(p.symbol).pip); pick(p.symbol); }}>+ {r.toUpperCase()}</button> : px(p.symbol, p[r]!)}</td>)}<td className={pl < 0 ? 'neg' : 'pos'}>{money(pl, { sign: true })}</td>
                  <td><button type="button" className="term-close" onClick={() => actions.closePosition(p.id)}>Close</button></td></tr>); })}</tbody></table>
          ))}
          {tab === 'pending' && (view.pending.length === 0 ? <p>No pending orders.</p> : (
            <table><thead><tr><th>Symbol</th><th>Order</th><th>Lots</th><th>Price</th><th>SL</th><th>TP</th><th /></tr></thead>
              <tbody>{view.pending.map(o => <tr key={o.id}><td>{o.symbol}</td><td className={o.side === 'BUY' ? 'pos' : 'neg'}>{o.side} {o.kind}</td><td>{o.lots}</td><td>{px(o.symbol, o.price)}</td>{(['sl', 'tp'] as const).map(r => <td key={r}>{o[r] === null ? <button type="button" className="term-close" onClick={() => { actions.stop(o.id, r, o.price + (r === 'sl' ? -20 : 40) * (o.side === 'BUY' ? 1 : -1) * instrument(o.symbol).pip); pick(o.symbol); }}>+ {r.toUpperCase()}</button> : px(o.symbol, o[r]!)}</td>)}
                <td><button type="button" className="term-close" onClick={() => actions.cancel(o.id)}>Cancel</button></td></tr>)}</tbody></table>
          ))}
          {tab === 'history' && (realOn ? <p>Closed real trades appear in Orbit’s trade log after the next sync.</p> : book.closed.length === 0 ? <p>No closed paper trades.</p> : (
            <table><thead><tr><th>Symbol</th><th>Side</th><th>Lots</th><th>Entry</th><th>Exit</th><th>Closed by</th><th>P/L</th></tr></thead>
              <tbody>{book.closed.map(c => <tr key={c.id}><td>{c.symbol}</td><td>{c.side}</td><td>{c.lots}</td><td>{px(c.symbol, c.entry)}</td><td>{px(c.symbol, c.exit)}</td><td>{c.reason}</td><td className={c.net < 0 ? 'neg' : 'pos'}>{money(c.net, { sign: true })}</td></tr>)}</tbody></table>
          ))}
        </div>
      </section>

      {asking && (
        <div className="tm-modal"><div className="tm-dialog" role="alertdialog" aria-modal="true" aria-label="Turn on real orders">
          <h2>Turn on real orders?</h2>
          <p>Buy, Sell, Close and line changes will go to account {name} at your broker. Each one asks you to confirm first. Paper trades are hidden while this is on.</p>
          <div className="tm-dialog-row"><button type="button" className="term-close" autoFocus onClick={() => setAsking(false)}>Cancel</button><button type="button" className="tm-go" onClick={switchReal}>Turn on</button></div>
        </div></div>
      )}
      {intent && <Confirm intent={intent} send={body => serverCall(accountId, 'trade', body as TradeBody) as Promise<Result>} onCancel={() => setIntent(null)}
        onDone={() => { setIntent(null); setPlaced(n => n + 1); void refresh(); }} />}

      <nav className="term-nav" aria-label="Terminal sections">
        {([['list', 'Instruments'], ['chart', 'Chart'], ['order', 'Trade']] as const).map(([id, label]) => <button key={id} type="button" aria-pressed={panel === id} onClick={() => setPanel(id)}>{label}</button>)}
      </nav>
    </div>
  );
}
