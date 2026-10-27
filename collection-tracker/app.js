/* Doorables Collection Tracker — static, localStorage-backed */
'use strict';

const LS_KEY = 'doorables.tracker.v1';
let ITEMS = [];
let state = {};                    // id -> {owned, qty, wish, notes}
let ui = { series: 'ALL', mode: 'group', search: '', rarity: 'All',
           hideOwned: false, wishOnly: false, showClosed: false };

const $ = (sel, root) => (root || document).querySelector(sel);
const el = (tag, attrs, ...children) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') n.className = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  for (const c of children) {
    if (c == null) continue;
    n.append(c.nodeType ? c : document.createTextNode(c));
  }
  return n;
};
const esc = s => String(s).replace(/[&<>"']/g,
  c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const RARE_CLASS = { 'Common':'r-Common', 'Rare':'r-Rare', 'Ultra Rare':'r-UltraRare',
  'Special Edition':'r-SpecialEdition', 'Limited Edition':'r-LimitedEdition',
  'Exclusive':'r-Exclusive' };

/* ---------- state ---------- */
function loadState() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
    if (raw && raw.v === 1 && raw.figures) state = raw.figures;
  } catch (e) { console.warn('state load failed', e); state = {}; }
}
function saveState() {
  localStorage.setItem(LS_KEY, JSON.stringify({ v: 1, savedAt: new Date().toISOString(), figures: state }));
  $('#save-state').textContent = 'saved ' + new Date().toLocaleTimeString();
}
function getSt(id) {
  return state[id] || (state[id] = { owned: false, qty: 0, wish: false, closed: false, notes: '' });
}

/* ---------- data ---------- */
async function loadData() {
  const r = await fetch('data/doorables_data.json');
  if (!r.ok) throw new Error('data fetch ' + r.status);
  ITEMS = await r.json();
}

/* ---------- helpers ---------- */
function itemSub(item, mode) {
  if (mode === 'group') return item.group || '(no group)';
  if (mode === 'franchise') return item.franchise || '(none listed)';
  return item.rarity;
}
function matches(item) {
  const st = state[item.id] || {};
  if (st.closed && !ui.showClosed) return false;   // closed exclusives leave the checklist
  if (ui.rarity !== 'All' && item.rarity !== ui.rarity) return false;
  if (ui.hideOwned && st.owned) return false;
  if (ui.wishOnly && !st.wish) return false;
  if (ui.search) {
    const q = ui.search.toLowerCase();
    const hay = [item.name, item.franchise, item.group, item.bag, item.rarity, item.series]
      .join(' ').toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}
function stats(list) {
  let owned = 0, qty = 0, wish = 0, total = 0;
  for (const it of list) {
    const st = state[it.id];
    if (st && st.closed) continue;      // closed exclusives count nowhere
    total++;
    if (st && st.owned) { owned++; qty += Math.max(1, st.qty || 1); }
    if (st && st.wish) wish++;
  }
  return { total, owned, qty, wish, pct: total ? Math.round(100 * owned / total) : 0 };
}
function closedCount(list) {
  let n = 0;
  for (const it of list) { const st = state[it.id]; if (st && st.closed) n++; }
  return n;
}

/* ---------- rendering ---------- */
function render() {
  renderNav();
  renderStats();
  renderMain();
}

function renderNav() {
  const nav = $('#series-nav');
  nav.textContent = '';
  const all = el('div', { class: 'tab' + (ui.series === 'ALL' ? ' active' : ''),
    role: 'button', tabindex: '0', onclick: () => { ui.series = 'ALL'; render(); } },
    'All series');
  nav.append(all);
  const bySeries = new Map();
  for (const it of ITEMS) {
    if (!bySeries.has(it.series)) bySeries.set(it.series, []);
    bySeries.get(it.series).push(it);
  }
  const ordered = [...bySeries.entries()].sort((a, b) => a[1][0].seriesSort - b[1][0].seriesSort);
  for (const [name, list] of ordered) {
    const s = stats(list);
    nav.append(el('div', { class: 'tab' + (ui.series === name ? ' active' : ''),
      role: 'button', tabindex: '0', onclick: () => { ui.series = name; render(); } },
      name, el('span', { class: 'mini' }, `${s.owned}/${s.total}`)));
  }
}

function renderStats() {
  const s = stats(ITEMS);
  const closed = closedCount(ITEMS);
  $('#global-stats').innerHTML =
    `<b>${s.owned}</b>/${s.total} owned · qty ${s.qty} · ` +
    `<span style="color:var(--wish)">${s.wish} ★</span> · ${s.total - s.owned} needed` +
    (closed ? ` · <span title="closed exclusives, excluded from all totals">${closed} closed</span>` : '');
  // reveal the Include-closed control only while something is closed
  const wrap = $('#closed-wrap');
  if (closed === 0) {
    $('#show-closed').checked = false;
    ui.showClosed = false;
    wrap.hidden = true;
  } else if (wrap.hidden) {
    wrap.hidden = false;
  }
}

function renderMain() {
  const root = $('#app');
  root.textContent = '';
  const seriesOrder = [...new Set(ITEMS.map(i => i.series))]
    .sort((a, b) => ITEMS.find(i => i.series === a).seriesSort -
                     ITEMS.find(i => i.series === b).seriesSort);
  const wanted = ui.series === 'ALL' ? seriesOrder : [ui.series];

  let anyShown = false;
  for (const sn of wanted) {
    const sItems = ITEMS.filter(i => i.series === sn);
    const sVis = sItems.filter(matches);
    if (!sVis.length) continue;
    anyShown = true;
    const sSt = stats(sItems);

    const head = el('div', { class: 'series-head' });
    head.append(el('h2', {}, sn),
      el('span', { class: 'pct' }, `${sSt.owned}/${sSt.total} owned (${sSt.pct}%) · ${sSt.qty} figures · ${sSt.total - sSt.owned} needed · ${sSt.wish} ★`
        + (closedCount(sItems) ? ` · ${closedCount(sItems)} closed` : '')));
    const prog = el('div', { class: 'progress' });
    prog.append(el('div', { style: `width:${sSt.pct}%` }));
    root.append(head, prog);

    // sub-collection grouping
    const groups = new Map();
    for (const it of sVis) {
      const g = itemSub(it, ui.mode);
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(it);
    }
    const gnames = [...groups.keys()].sort((a, b) => {
      const A = groups.get(a)[0], B = groups.get(b)[0];
      if (ui.mode === 'rarity') return (A.rarityRank - B.rarityRank) || a.localeCompare(b);
      return a.localeCompare(b);
    });

    for (const g of gnames) {
      const list = groups.get(g).slice()
        .sort((a, b) => (a.bagSort - b.bagSort) || a.name.localeCompare(b.name));
      const st = stats(list);
      const sh = el('div', { class: 'sub-head' });
      sh.append(el('h3', {}, g),
        el('span', { class: 'pct' }, `${st.owned}/${st.total} · ${st.total - st.owned} needed`));
      root.append(sh);

      const grid = el('div', { class: 'grid' });
      for (const it of list) grid.append(renderCard(it));
      root.append(grid);
    }
  }
  if (!anyShown) {
    const nClosed = closedCount(ITEMS);
    const empty = el('div', { class: 'empty' },
      nClosed ? `${nClosed} closed exclusive${nClosed === 1 ? '' : 's'} hidden in this view — check "Include closed" to see them.`
              : 'Nothing matches — clear the search or filters.');
    root.append(empty);
  }
}

function renderCard(it) {
  const st = getSt(it.id);
  const card = el('div', { class: 'card' + (st.owned ? ' owned' : '') + (st.wish ? ' wished' : '')
    + (st.closed ? ' closed' : ''), 'data-id': it.id });
  const thumb = el('div', { class: 'thumb', title: 'click to toggle owned', onclick: () => toggleOwned(it.id) });
  if (it.img) {
    const img = el('img', { src: it.img, alt: it.name, loading: 'lazy' });
    thumb.append(img);
  } else {
    thumb.append(el('div', { class: 'nopic' }, it.name));
  }
  const rare = el('span', { class: 'rare ' + (RARE_CLASS[it.rarity] || '') }, it.rarity);
  const meta = el('div', { class: 'meta' },
    el('div', { class: 'nm' }, it.name),
    el('div', { class: 'sub' },
      it.bag ? el('span', {}, 'Bag#' + it.bag) : null,
      rare));
  if (st.owned && st.qty > 1) card.append(el('div', { class: 'qty' }, '×' + st.qty));
  const actions = el('div', { class: 'actions' });
  const ownBtn = el('button', { class: 'btn small', onclick: () => toggleOwned(it.id) }, st.owned ? '✓ Owned' : 'Own');
  if (st.owned) ownBtn.style.borderColor = 'var(--own)';
  const qtyIn = el('input', { class: 'qty-input', type: 'number', min: '1', max: '99',
    value: String(Math.max(1, st.qty || 1)), disabled: st.owned ? null : 'true',
    title: 'quantity owned', onchange: (e) => {
      const v = Math.max(1, Math.min(99, parseInt(e.target.value, 10) || 1));
      st.qty = v; e.target.value = String(v); saveState(); renderStats();
    } });
  const wishBtn = el('button', { class: 'btn small', onclick: () => toggleWish(it.id) },
    st.wish ? '★ Wish' : '☆ Wish');
  if (st.wish) wishBtn.style.borderColor = 'var(--wish)';
  actions.append(ownBtn, qtyIn, wishBtn);
  if (it.rarity === 'Exclusive') {
    actions.append(el('button', {
      class: 'btn small close-btn', title: st.closed
        ? 'Reopen: put this exclusive back in the totals'
        : 'Close: not collecting — excluded from all totals',
      onclick: (e) => { e.stopPropagation(); toggleClosed(it.id); }
    }, st.closed ? '＋ Reopen' : '✕ Close'));
  }
  card.append(thumb, meta, actions);
  return card;
}

/* ---------- mutations (in-place DOM update, no full re-render) ---------- */
function toggleOwned(id) {
  const st = getSt(id);
  st.owned = !st.owned;
  if (st.owned && !st.qty) st.qty = 1;
  if (!st.owned) st.qty = 0;
  saveState();
  const card = $(`.card[data-id="${CSS.escape(id)}"]`);
  if (card) {
    const fresh = renderCard(ITEMS.find(i => i.id === id));
    card.replaceWith(fresh);
    renderNav(); renderStats();
    if (ui.hideOwned) renderMain();   // needed-list must drop it immediately
  } else { render(); }
}
function toggleWish(id) {
  const st = getSt(id);
  st.wish = !st.wish;
  saveState();
  const card = $(`.card[data-id="${CSS.escape(id)}"]`);
  if (card) {
    const fresh = renderCard(ITEMS.find(i => i.id === id));
    card.replaceWith(fresh);
    renderNav(); renderStats();
    if (ui.wishOnly) renderMain();
  } else { render(); }
}
function toggleClosed(id) {
  const st = getSt(id);
  st.closed = !st.closed;
  saveState();
  // closed items leave the checklist entirely -> full re-render (keep scroll position)
  const y = window.scrollY;
  render();
  window.scrollTo(0, y);
}

/* ---------- import / export ---------- */
function exportData() {
  const rows = DoorablesTransfer.exportRows(ITEMS, id => state[id] || {}, describeTransferItem);
  const payload = DoorablesTransfer.jsonPayload('collection-tracker', rows);
  downloadTransferFile('doorables_collection.json', JSON.stringify(payload, null, 2),
    'application/json');
  toast('Exported ' + rows.length + ' figures');
}

function describeTransferItem(item) {
  return {
    id: item.id,
    series: item.series,
    name: item.name,
    group: item.group || '',
    franchise: item.franchise || '',
    code: '',
    bag: item.bag || '',
    rarity: item.rarity || '',
  };
}

function downloadTransferFile(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = el('a', { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportCsv() {
  const rows = DoorablesTransfer.exportRows(ITEMS, id => state[id] || {}, describeTransferItem);
  downloadTransferFile('doorables_collection.csv', DoorablesTransfer.toCsv(rows), 'text/csv');
  toast('Exported ' + rows.length + ' figures');
}

function applyImportedRows(rows) {
  const result = DoorablesTransfer.mapRows(rows, ITEMS, describeTransferItem);
  for (const { item, state: imported } of result.mapped) {
    state[item.id] = {
      owned: imported.owned,
      qty: imported.quantity,
      wish: imported.wishlist,
      closed: imported.closed,
      notes: imported.notes,
    };
  }
  saveState();
  render();
  const details = [
    `Imported ${result.mapped.length} figure(s).`,
    result.unmatched.length ? `Unmatched: ${result.unmatched.length}.` : '',
    result.ambiguous.length ? `Ambiguous: ${result.ambiguous.length}.` : '',
  ].filter(Boolean).join(' ');
  toast(details);
}

function importData(file) {
  const rd = new FileReader();
  rd.onload = () => {
    try {
      applyImportedRows(DoorablesTransfer.rowsFromJson(JSON.parse(rd.result)));
    } catch (e) { toast('Import failed: ' + e.message); }
  };
  rd.readAsText(file);
}

function importCsv(file) {
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const rows = DoorablesTransfer.parseCsv(rd.result)
        .map(row => DoorablesTransfer.rowsFromJson([row])[0]);
      applyImportedRows(rows);
    } catch (e) { toast('CSV import failed: ' + e.message); }
  };
  rd.readAsText(file);
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

/* ---------- init ---------- */
function wireToolbar() {
  $('#search').addEventListener('input', e => { ui.search = e.target.value.trim(); renderMain(); renderNav(); });
  document.querySelectorAll('input[name=mode]').forEach(r =>
    r.addEventListener('change', e => { if (e.target.checked) { ui.mode = e.target.value; renderMain(); } }));
  const rf = $('#rarity-filter');
  [...new Set(ITEMS.map(i => i.rarity))].sort((a, b) =>
    (ITEMS.find(i => i.rarity === a).rarityRank - ITEMS.find(i => i.rarity === b).rarityRank))
    .forEach(rn => rf.append(el('option', { value: rn }, rn)));
  rf.addEventListener('change', e => { ui.rarity = e.target.value; renderMain(); });
  $('#hide-owned').addEventListener('change', e => { ui.hideOwned = e.target.checked; renderMain(); });
  $('#show-closed').addEventListener('change', e => { ui.showClosed = e.target.checked; render(); });
  // the control only matters once something is closed
  const syncClosedWrap = () => { $('#closed-wrap').hidden = closedCount(ITEMS) === 0; };
  syncClosedWrap();
  $('#wish-only').addEventListener('change', e => { ui.wishOnly = e.target.checked; renderMain(); });
  $('#btn-export').addEventListener('click', exportData);
  $('#btn-import').addEventListener('click', () => $('#import-file').click());
  $('#btn-export-csv').addEventListener('click', exportCsv);
  $('#btn-import-csv').addEventListener('click', () => $('#import-csv-file').click());
  $('#import-file').addEventListener('change', e => {
    if (e.target.files[0]) importData(e.target.files[0]);
    e.target.value = '';
  });
  $('#import-csv-file').addEventListener('change', e => {
    if (e.target.files[0]) importCsv(e.target.files[0]);
    e.target.value = '';
  });
  document.addEventListener('keydown', e => {
    if (e.target.matches('input,textarea,select')) return;
    if (e.key === '/') { e.preventDefault(); $('#search').focus(); }
  });
}

(async function init() {
  loadState();
  try {
    await loadData();
  } catch (e) {
    document.getElementById('app').append(el('div', { class: 'empty' },
      'Failed to load data/doorables_data.json — serve this folder over http://localhost (run start.bat).'));
    throw e;
  }
  // drop state entries whose id matches no current figure (id drift, typos in old exports)
  const ids = new Set(ITEMS.map(i => i.id));
  for (const k of Object.keys(state)) if (!ids.has(k)) delete state[k];
  wireToolbar();
  render();
})();