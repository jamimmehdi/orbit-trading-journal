const $ = id => document.getElementById(id);
const esc = v => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SITES = ['https://*.aquafunded.com/*', 'https://*.match-trader.com/*'];
const DOT = { active: '#60a5fa', passed: '#4ade80', failed: '#fb7185', funded: '#fbbf24' };

let accounts = [];                 // normalised, newest first
let sel = { label: 'All accounts', ids: null };   // ids null = every account
let state = {};                    // cfg, auth, syncStatus, fetchStatus

// ---------- accounts ----------
function normalise(a) {
  const raw = String((a.extra && a.extra.status) || '').toUpperCase();
  const status = a.isLivePhase ? 'funded' : /^(PASSED|PAYMENT|PAID|COMPLETE)/.test(raw) ? 'passed' : /FAIL|BREACH|BLOCK|TERMINAT|CLOSED/.test(raw) ? 'failed' : 'active';
  const phase = a.isLivePhase ? 'Funded' : `Phase ${a.step || '?'}`;
  return { id: String(a.id), login: String(a.login || a.id), challenge: a.challenge || 'Account', group: a.group || null, step: Number(a.step) || 0, phase, status };
}
const text = a => `${a.login} ${a.challenge} ${a.phase} ${a.status}`.toLowerCase();

function groupUp(list) {
  const m = new Map();
  for (const a of list) if (a.group) m.set(a.group, [...(m.get(a.group) || []), a]);
  const journeys = [...m.values()].filter(v => v.length > 1).map(v => v.sort((x, y) => x.step - y.step));
  const used = new Set(journeys.flat().map(a => a.id));
  return { journeys, singles: list.filter(a => !used.has(a.id)) };
}

function opt(a, child) {
  return `<button type="button" class="opt ${child ? 'child' : ''}" data-ids="${esc(a.id)}" data-label="${esc(a.login + ' - ' + a.phase)}">
    <span class="dot" style="background:${DOT[a.status]}"></span>${esc(a.login)}<small>${esc(a.challenge)} - ${esc(a.phase)}</small></button>`;
}

function renderList() {
  const q = $('q').value.trim().toLowerCase();
  const hit = a => !q || text(a).includes(q);
  const { journeys, singles } = groupUp(accounts);
  let html = '';
  if (!q) html += `<button type="button" class="opt" data-ids="" data-label="All accounts"><b>All accounts</b><small>${accounts.length}</small></button>`;
  for (const j of journeys) {
    const shown = j.filter(hit);
    if (!shown.length) continue;
    const ids = j.map(a => a.id).join(',');
    html += `<div class="grp"><button type="button" class="opt" data-ids="${ids}" data-label="${esc(j[0].challenge)} journey (${j.length})"><b>${esc(j[0].challenge)} journey</b><small>${j.map(a => a.login).join(' → ')}</small></button>${shown.map(a => opt(a, true)).join('')}</div>`;
  }
  const s = singles.filter(hit);
  if (s.length) html += (journeys.length && !q ? '<div class="head">Single accounts</div>' : '') + s.map(a => opt(a, false)).join('');
  $('list').innerHTML = html || '<div class="empty">No account matches your search.</div>';
}

function setSel(ids, label) {
  sel = { ids: ids ? ids.split(',').filter(Boolean) : null, label };
  $('ddLabel').textContent = label;
}
function togglePop(open) {
  $('pop').hidden = !open;
  $('ddBtn').setAttribute('aria-expanded', String(open));
  if (open) { $('q').value = ''; renderList(); $('q').focus(); }
}
$('ddBtn').onclick = () => togglePop($('pop').hidden);
$('list').onclick = e => {
  const b = e.target.closest('.opt');
  if (!b) return;
  setSel(b.dataset.ids, b.dataset.label);
  togglePop(false);
};
$('q').oninput = renderList;
document.addEventListener('mousedown', e => { if (!$('dd').contains(e.target)) togglePop(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') togglePop(false); });

// ---------- actions ----------
$('go').onclick = async () => {
  const tabs = await chrome.tabs.query({ url: SITES });
  const tab = tabs.find(t => t.active) || tabs[0];
  const fl = $('fetchLine');
  if (!tab) { fl.textContent = 'Open your platform in a tab and log in first.'; fl.className = 'msg err'; return; }
  fl.className = 'msg'; fl.textContent = 'Starting...';
  chrome.tabs.sendMessage(tab.id, { type: 'fetchAll', ids: sel.ids }, () => {
    if (chrome.runtime.lastError) { fl.textContent = 'Reload the platform tab once, then try again.'; fl.className = 'msg err'; }
  });
};
$('connect').onclick = () => {
  $('connMsg').className = 'msg'; $('connMsg').textContent = 'Connecting...';
  chrome.runtime.sendMessage({ type: 'signin', url: $('surl').value, key: $('skey').value, email: $('semail').value, password: $('spw').value }, r => {
    $('spw').value = '';
    if (r && r.ok === false) { $('connMsg').className = 'msg err'; $('connMsg').textContent = r.error || 'Could not connect.'; }
    load();
  });
};
$('disc').onclick = () => chrome.runtime.sendMessage({ type: 'signout' }, load);

// ---------- render ----------
function render() {
  const connected = !!(state.cfg && state.auth);
  $('conn').className = 'pill' + (connected ? ' on' : '');
  $('connText').textContent = connected ? 'Connected' : 'Not connected';
  $('connectBox').hidden = connected;
  $('mainBox').hidden = !connected;
  if (!connected) {
    if (state.cfg) { $('surl').value = $('surl').value || state.cfg.url || ''; $('skey').value = $('skey').value || state.cfg.key || ''; $('semail').value = $('semail').value || state.cfg.email || ''; }
    return;
  }
  $('who').textContent = state.cfg.email;

  const none = accounts.length === 0;
  const f = state.fetchStatus, s = state.syncStatus;
  const running = !!f && !f.done && Date.now() - f.t < 90000;
  $('go').disabled = none || running;
  $('go').textContent = running ? 'Fetching...' : none ? 'Open "My accounts" on the platform first' : 'Fetch & sync';

  const fl = $('fetchLine');
  if (f) { fl.textContent = f.text; fl.className = 'msg' + (f.ok ? (f.done ? ' ok' : '') : ' err'); } else { fl.textContent = ''; }

  const sl = $('syncLine');
  if (f && f.done && f.ok && (!s || s.t < f.t)) { sl.textContent = 'Sending to your journal...'; sl.className = 'msg'; }
  else if (s) { sl.textContent = s.text; sl.className = 'msg' + (s.ok ? ' ok' : ' err'); }
  else sl.textContent = '';
}

function load() {
  chrome.storage.local.get(['cfg', 'auth', 'accounts', 'syncStatus', 'fetchStatus'], r => {
    state = r;
    accounts = Object.values(r.accounts || {}).filter(a => a && !a.deleted).map(normalise).sort((a, b) => Number(b.login) - Number(a.login));
    // keep the choice valid if accounts changed
    if (sel.ids && !sel.ids.every(id => accounts.some(a => a.id === id))) setSel('', 'All accounts');
    render();
    if (!$('pop').hidden) renderList();
  });
}
chrome.storage.onChanged.addListener(load);
load();
