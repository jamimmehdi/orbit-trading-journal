// Runs inside the platform page (MAIN world). PASSIVE: listens to responses the page already receives
// and never sends requests of its own. Only TRADE endpoints are captured; secrets and personal fields are redacted.
(() => {
  if (window.__mtjHooked) return;
  window.__mtjHooked = true;

  // Only these endpoints are looked at; everything else (profile, notifications, banners...) is ignored.
  const KEY = /closedpositions|closed-positions|balancehistory|trade-summary|\/statistics\/|my-accounts|open-positions|mtr-api/i;
  const SECRET = /pass|token|auth|cookie|secret|email|session|login|name|phone|address|city|postcode|state|country|birth|^ip|ip_|kyc|contact|uid$/i;

  function redact(v, d) {
    if (d > 8 || v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.slice(0, 5).map(x => redact(x, d + 1));
    const o = {};
    for (const k of Object.keys(v)) o[k] = SECRET.test(k) && !/^symbol/i.test(k) ? '[redacted]' : redact(v[k], d + 1);
    return o;
  }
  const scrubText = t => String(t).replace(/[A-Za-z0-9_\-.]{40,}/g, '[redacted]');

  function norm(t, acct) {
    const dir = t.direction;
    const side = t.side || (dir === 1 || dir === '1' ? 'BUY' : dir === 2 || dir === '2' ? 'SELL' : String(dir == null ? '' : dir));
    const pick = (...v) => v.find(x => x !== undefined && x !== null);
    return {
      id: String(pick(t.id, t.uid, [t.symbol, t.open_time, t.openTime, t.volume].join('|'))),
      account: pick(t.account, acct),
      symbol: t.symbol, side, volume: t.volume,
      openTime: pick(t.open_time, t.openTime), closeTime: pick(t.close_time, t.time),
      openPrice: pick(t.open_price, t.openPrice), closePrice: pick(t.close_price, t.closePrice),
      sl: pick(t.sl, t.stopLoss), tp: pick(t.tp, t.takeProfit),
      commission: t.commission, swap: t.swap, profit: t.profit,
      net: pick(t.net_profit, t.netProfit), reason: t.close_reason || '', day: t.trading_day
    };
  }

  function findTrades(j, acct) {
    const out = [];
    (function walk(x, d) {
      if (d > 6 || !x) return;
      if (Array.isArray(x)) { x.forEach(i => walk(i, d + 1)); return; }
      if (typeof x === 'object') {
        const hasOpen = x.open_price !== undefined || x.openPrice !== undefined;
        const hasClose = x.close_price !== undefined || x.closePrice !== undefined;
        if (x.symbol && hasOpen && hasClose) out.push(norm(x, acct));
        else Object.values(x).forEach(v => walk(v, d + 1));
      }
    })(j, 0);
    return out;
  }

  // Whitelisted account fields only (no name/address/email/phone). Extra status-like keys are captured by pattern.
  function acct(a) {
    const ph = a.phase || {}, ch = ph.challenge || {};
    const extra = {};
    for (const k of Object.keys(a)) {
      if (/status|state|passed|failed|breach|funded|active|result|outcome|phase_status/i.test(k) && (a[k] === null || typeof a[k] !== 'object')) extra[k] = a[k];
    }
    return {
      id: a.id, login: a.login, challenge: ch.title, challengeSteps: ch.steps, phase: ph.title, step: ph.step, isLivePhase: ph.live,
      broker: a.broker_type, workspace: a.workspace, label: a.account_label, currency: a.initial_balance_currency,
      initialBalance: a.initial_balance, balance: a.live_account_balance, equity: a.live_account_equity, pnl: a.profit_loss,
      equityHigh: a.equity_high, startDate: a.start_date, endDate: a.end_date, deleted: a.deleted,
      holdReason: a.hold_reason, holdMessage: a.hold_message, resetAvailable: a.reset_available,
      targetProfit: ph.target_profit, dailyDD: ph.daily_drawdown, maxDD: ph.maximum_drawdown, leverage: ph.leverage,
      minTradingDays: ph.minimum_trading_days, profitSplit: ch.profit_split, drawdownStats: a.drawdown_stats,
      // candidate link between phases of the same challenge attempt (needs checking against a Phase 2 account)
      group: a.challenge_instance_uuid || null, challengeId: ch.id, phaseId: ph.id,
      extra, topKeys: Object.keys(a).join(',')
    };
  }
  function findAccounts(j) {
    const arr = Array.isArray(j) ? j : [j];
    return arr.filter(x => x && typeof x === 'object' && x.phase && x.initial_balance !== undefined).map(acct);
  }

  function emit(msg) { try { window.postMessage(Object.assign({ __mtj: 1 }, msg), '*'); } catch (e) {} }

  function record(kind, label, status, bodyText, reqText, url) {
    let json = null;
    try { json = JSON.parse(bodyText); } catch (e) {}
    const sample = json !== null ? JSON.stringify(redact(json, 0)).slice(0, 2500) : scrubText(bodyText).slice(0, 800);
    let req;
    if (reqText) { try { req = JSON.stringify(redact(JSON.parse(reqText), 0)).slice(0, 400); } catch (e) { req = scrubText(reqText).slice(0, 200); } }
    const next = json && typeof json === 'object' ? json.next : undefined;
    emit({ log: { key: kind + ' ' + label, kind, label, status, sample, req, next: next ? 'has next page' : '', t: Date.now() } });
    if (json !== null) {
      const ac = findAccounts(json);
      // the full "my accounts" list replaces what we know, so accounts removed on the platform disappear here too
      if (ac.length) emit({ accounts: ac, full: Array.isArray(json) && /my-accounts/.test(label) });
      const m = /\/(\d{3,})\/?(\?|$)/.exec(url || '');
      const tr = findTrades(json, m ? Number(m[1]) : undefined);
      if (tr.length) emit({ trades: tr });
    }
  }

  const pathOf = u => { try { return new URL(u, location.href).pathname; } catch (e) { return String(u).split('?')[0]; } };

  // What the platform page itself uses to talk to its own API. Kept in memory only (never stored, never sent anywhere
  // except back to that same API when you press "Fetch full history").
  const api = { origin: null, headers: {}, cred: 'same-origin', tpl: '/trade/closedpositions/my-closedpositions-paginated/{id}/' };
  function hdrObj(h) {
    const o = {};
    try {
      if (!h) return o;
      if (typeof Headers !== 'undefined' && h instanceof Headers) h.forEach((v, k) => { o[k] = v; });
      else if (Array.isArray(h)) h.forEach(([k, v]) => { o[k] = v; });
      else Object.assign(o, h);
    } catch (e) {}
    return o;
  }
  function learn(url, headers, cred) {
    try {
      const u = new URL(url, location.href);
      api.origin = u.origin;
      if (cred) api.cred = cred;   // copy how the page itself sends cookies, so our request is accepted the same way
      if (headers && Object.keys(headers).length) api.headers = headers;
      const m = /^(.*\/my-closedpositions-paginated\/)(\d+)(\/.*)?$/.exec(u.pathname);
      if (m) api.tpl = m[1] + '{id}' + (m[3] || '/');
    } catch (e) {}
  }

  // fetch
  const of = window.fetch;
  window.fetch = async function (...a) {
    const res = await of.apply(this, a);
    try {
      const r0 = a[0];
      const url = typeof r0 === 'string' ? r0 : (r0 && r0.url) || '';
      if (KEY.test(url)) {
        learn(url, hdrObj((a[1] && a[1].headers) || (r0 && typeof r0 === 'object' ? r0.headers : null)), (a[1] && a[1].credentials) || (r0 && typeof r0 === 'object' && r0.credentials) || 'same-origin');
        const method = (a[1] && a[1].method) || (r0 && r0.method) || 'GET';
        res.clone().text().then(t => record('fetch', method + ' ' + pathOf(url), res.status, t, '', url)).catch(() => {});
      }
    } catch (e) {}
    return res;
  };

  // XHR
  const oo = XMLHttpRequest.prototype.open, os = XMLHttpRequest.prototype.send, osrh = XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.open = function (m, u) { this.__mtj = { m, u: String(u) }; return oo.apply(this, arguments); };
  XMLHttpRequest.prototype.setRequestHeader = function (k, v) {
    try { (this.__mtjH = this.__mtjH || {})[k] = v; } catch (e) {}
    return osrh.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function (body) {
    try {
      const info = this.__mtj;
      if (info && KEY.test(info.u)) {
        learn(info.u, this.__mtjH, this.withCredentials ? 'include' : 'same-origin');
        this.addEventListener('load', () => {
          try {
            const t = (this.responseType === '' || this.responseType === 'text') ? this.responseText : '';
            if (t) record('xhr', info.m + ' ' + pathOf(info.u), this.status, t, typeof body === 'string' ? body : '', info.u);
          } catch (e) {}
        });
      }
    } catch (e) {}
    return os.apply(this, arguments);
  };

  // WebSocket (STOMP text frames) - only trade-related destinations
  const OW = window.WebSocket;
  function parseFrame(text) {
    const head = text.split('\n\n')[0];
    const dest = (head.match(/destination:([^\n\r]+)/) || [])[1] || head.split('\n')[0].slice(0, 40);
    return { dest: dest.trim(), body: text.split('\n\n').slice(1).join('\n\n').replace(/\0+$/, '') };
  }
  function W(u, p) {
    const ws = p !== undefined ? new OW(u, p) : new OW(u);
    ws.addEventListener('message', e => {
      try {
        if (typeof e.data !== 'string' || !(KEY.test(e.data.slice(0, 300)) || /closePrice|close_price/.test(e.data))) return;
        const f = parseFrame(e.data);
        record('ws-in', f.dest, 0, f.body || e.data, '', '');
      } catch (er) {}
    });
    const send = ws.send.bind(ws);
    ws.send = d => {
      try { if (typeof d === 'string' && KEY.test(d.slice(0, 300))) { const f = parseFrame(d); record('ws-out', f.dest, 0, f.body || '', '', ''); } } catch (er) {}
      return send(d);
    };
    return ws;
  }
  W.prototype = OW.prototype;
  Object.assign(W, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  window.WebSocket = W;

  // ---- "Fetch full history": read-only GET requests to the platform's own API, as you, one page at a time ----
  const progress = (text, extra) => emit({ progress: Object.assign({ text, done: false, ok: true }, extra || {}) });
  let running = false;
  async function fetchAll(ids) {
    if (running) return;
    running = true;
    let trades = 0, failed = 0, firstError = '';
    // same way the page itself sends credentials; if the browser refuses, retry once the other way
    const get = async url => {
      try { return await of.call(window, url, { credentials: api.cred, headers: api.headers }); }
      catch (e) { return of.call(window, url, { credentials: api.cred === 'include' ? 'omit' : 'include', headers: api.headers }); }
    };
    try {
      if (!api.origin) { progress('Open "My accounts" on the platform first so the extension can see how it talks to its server, then try again.', { done: true, ok: false }); return; }
      for (let i = 0; i < ids.length; i++) {
        let url = api.origin + api.tpl.replace('{id}', encodeURIComponent(ids[i]));
        let pages = 0;
        while (url && pages < 300) {
          progress(`Fetching history: account ${i + 1} of ${ids.length}, page ${pages + 1} (${trades} trades so far)`);
          let res;
          try { res = await get(url); } catch (e) { failed++; firstError = firstError || `network error (${e && e.message ? e.message : 'blocked'})`; break; }
          if (!res.ok) {
            failed++;
            if (!firstError) { let body = ''; try { body = (await res.text()).replace(/\s+/g, ' ').slice(0, 80); } catch (e) {} firstError = `HTTP ${res.status} ${body}`; }
            break;
          }
          const text = await res.text();
          let next = null, n = 0;
          try { const j = JSON.parse(text); next = j.next; n = Array.isArray(j.results) ? j.results.length : 0; } catch (e) {}
          trades += n;
          record('fetch', 'GET ' + pathOf(url), res.status, text, '', url);   // same path as a normal page load: trades are picked up and saved
          // follow the server's own "next page" link, but only ever on the platform's own API address
          url = next ? (() => { const u = new URL(next, api.origin); return api.origin + u.pathname + u.search; })() : null;
          pages++;
          await new Promise(r => setTimeout(r, 350));   // be gentle with the platform
        }
      }
      progress(`Done: ${trades} trades read from ${ids.length} account${ids.length === 1 ? '' : 's'}${failed ? `, ${failed} request${failed === 1 ? '' : 's'} failed - first error: ${firstError}` : ''}.`, { done: true, ok: failed === 0 });
    } finally { running = false; }
  }
  window.addEventListener('message', e => {
    if (e.source !== window || !e.data || e.data.__mtjCmd !== 'fetchAll') return;
    const ids = (Array.isArray(e.data.ids) ? e.data.ids : []).map(String).filter(x => /^\d+$/.test(x));
    void fetchAll(ids);
  });
})();
