// Isolated-world bridge: receives redacted records from hook.js and stores them in extension storage.
let log = {}, trades = {}, accounts = {}, dirty = false;

chrome.storage.local.get(['log', 'trades', 'accounts'], r => { log = r.log || {}; trades = r.trades || {}; accounts = r.accounts || {}; });

window.addEventListener('message', e => {
  if (e.source !== window || !e.data || e.data.__mtj !== 1) return;
  const d = e.data;
  if (d.log && typeof d.log.key === 'string') {
    const prev = log[d.log.key];
    log[d.log.key] = Object.assign({}, d.log, { count: (prev ? prev.count : 0) + 1 });
    dirty = true;
  }
  if (Array.isArray(d.accounts)) {
    if (d.full) accounts = {};           // a complete account list: forget accounts that are no longer in it
    for (const a of d.accounts) if (a && a.id) { accounts[a.id] = Object.assign(accounts[a.id] || {}, a); dirty = true; }
    dirty = true;
  }
  if (Array.isArray(d.trades)) {
    for (const t of d.trades) {
      if (t && t.id) trades[t.account + ':' + t.id] = t;   // already normalised by hook.js
    }
    dirty = true;
  }
  if (d.progress && typeof d.progress.text === 'string') {
    chrome.storage.local.set({ fetchStatus: { text: String(d.progress.text).slice(0, 300), done: !!d.progress.done, ok: d.progress.ok !== false, t: Date.now() } });
  }
});

// the popup asks this tab to fetch the full history of every known account
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg && msg.type === 'fetchAll') {
    // fetch the accounts the popup asked for (validated against the accounts we know), or all of them
    const known = Object.values(accounts).filter(a => a && !a.deleted).map(a => String(a.id));
    const want = Array.isArray(msg.ids) && msg.ids.length ? msg.ids.map(String).filter(id => known.includes(id)) : known;
    const ids = want;
    if (ids.length === 0) {
      chrome.storage.local.set({ fetchStatus: { text: 'No accounts known yet. Open "My accounts" on the platform first.', done: true, ok: false, t: Date.now() } });
    } else {
      window.postMessage({ __mtjCmd: 'fetchAll', ids }, '*');
    }
    reply({ ok: true });
  }
  return false;
});

setInterval(() => {
  if (!dirty) return;
  dirty = false;
  // keep storage bounded
  const keys = Object.keys(log);
  if (keys.length > 150) keys.sort((a, b) => log[a].t - log[b].t).slice(0, keys.length - 150).forEach(k => delete log[k]);
  chrome.storage.local.set({ log, trades, accounts }).then(() => {
    try { chrome.runtime.sendMessage({ type: 'captured' }); } catch (e) { /* extension reloaded */ }
  });
}, 1000);
