const DATA_URL = 'data/doorables_data.json';
const WIKI_IMAGE_MAP_URL = 'data/wiki_images.json';
const WIKI_DATA_URL = 'collection-tracker/data/doorables_data.json';

let allItems = [];
let wikiImagesByItemId = new Map();
let inventory = loadInventory();

async function init() {
  try {
    const res = await fetch(DATA_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    allItems = await res.json();
  } catch (e) {
    console.error('Failed to load data', e);
    document.getElementById('gallery').innerHTML = '<p>Could not load Doorables data.</p>';
    return;
  }
  await loadWikiImages();

  populateFilters();
  renderGroupSummary();
  render();
  wireEvents();
}

function populateFilters() {
  const groups = [...new Set(allItems.map(i => i.group))].sort();
  const series = [...new Set(allItems.map(i => i.series))].sort();
  const rarities = [...new Set(allItems.map(i => i.rarity).filter(Boolean))].sort();

  fillSelect('groupFilter', groups);
  fillSelect('seriesFilter', series);
  fillSelect('rarityFilter', rarities);
}

function collectionLabel(item) {
  const match = /^Main:\s*(\d+)$/.exec(item.series);
  if (!match) return item.series;
  const titles = {
    10: 'Celebrate 100 Years',
    11: 'Technicolor',
    12: 'Pixel Perfect',
    15: 'In Full Bloom',
    16: 'Ticket to Fun',
  };
  const title = item.collection_title || titles[match[1]];
  return `Series ${match[1]}${title ? ` — ${title}` : ''}`;
}

function fillSelect(id, values) {
  const sel = document.getElementById(id);
  const current = sel.value;
  sel.innerHTML = '<option value="">' + (id === 'groupFilter' ? 'All Groups' : id === 'seriesFilter' ? 'All Series' : 'All Rarities') + '</option>';
  values.forEach(v => {
    const item = allItems.find(item => item[id === 'seriesFilter' ? 'series' : 'group'] === v);
    const label = id !== 'rarityFilter' && item && /^Main:\s*\d+$/.test(item.series)
      ? collectionLabel(item) : v;
    sel.add(new Option(label, v));
  });
  sel.value = current;
}

function loadInventory() {
  try {
    return JSON.parse(localStorage.getItem('doorables_inventory') || '{}');
  } catch (e) { return {}; }
}

function saveInventory() {
  localStorage.setItem('doorables_inventory', JSON.stringify(inventory));
}

function getState(id) {
  return inventory[id] || { owned: false, wishlist: false, quantity: 0, notes: '' };
}

function setState(id, patch) {
  inventory[id] = { ...getState(id), ...patch };
  saveInventory();
  renderGroupSummary();
  render();
}

function isNeeded(item) {
  return !getState(item.id).owned;
}

function markFilteredOwned() {
  const filtered = getFilteredItems();
  if (!filtered.length) return;
  for (const item of filtered) {
    const current = getState(item.id);
    inventory[item.id] = {
      ...current,
      owned: true,
      quantity: Math.max(current.quantity, 1),
    };
  }
  saveInventory();
  renderGroupSummary();
  render();
}

async function loadWikiImages() {
  try {
    const mapResponse = await fetch(WIKI_IMAGE_MAP_URL);
    if (!mapResponse.ok) throw new Error(`HTTP ${mapResponse.status}`);
    const imageMap = await mapResponse.json();
    const catalogById = new Map(allItems.map(item => [item.id, item]));
    for (const entry of imageMap) {
      const item = catalogById.get(entry.id);
      if (item && item.series === entry.series && item.name === entry.name &&
          /^wiki-images\/main-series\/[^/]+\.(?:jpe?g|png|webp|gif)$/i.test(entry.image || '')) {
        wikiImagesByItemId.set(item.id, entry.image);
      }
    }
  } catch (error) {
    console.error('Failed to load the wiki image manifest.', error);
  }

  try {
    const response = await fetch(WIKI_DATA_URL);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const wikiItems = await response.json();
    const rows = wikiItems.map(item => ({
      item_id: item.id,
      series: item.series,
      name: item.name,
      bag: item.bag,
      rarity: item.rarity,
      image: item.img,
    }));
    const { mapped, ambiguous } = DoorablesTransfer.mapRows(
      rows, allItems, describeTransferItem,
    );
    for (const { item, state } of mapped) {
      if (!wikiImagesByItemId.has(item.id) && /^images\/[^/]+\.webp$/i.test(state.image || '')) {
        wikiImagesByItemId.set(item.id, `collection-tracker/${state.image}`);
      }
    }
    if (ambiguous.length) {
      console.warn(`Skipped ${ambiguous.length} ambiguous wiki image matches.`);
    }
  } catch (error) {
    console.error('Failed to load wiki-sourced figure images.', error);
  }
}

function pickImage(item) {
  return wikiImagesByItemId.get(item.id) || '';
}

function rarityClass(rarity) {
  const r = (rarity || '').toLowerCase();
  if (r.includes('limited')) return 'limited';
  if (r.includes('special')) return 'special';
  if (r.includes('ultra')) return 'ultra';
  if (r.includes('rare')) return 'rare';
  return 'common';
}

function getFilteredItems() {
  const q = document.getElementById('search').value.toLowerCase().trim();
  const group = document.getElementById('groupFilter').value;
  const series = document.getElementById('seriesFilter').value;
  const rarity = document.getElementById('rarityFilter').value;
  const ownedOnly = document.getElementById('ownedOnly').checked;
  const needOnly = document.getElementById('needOnly').checked;
  const wishOnly = document.getElementById('wishlistOnly').checked;

  const terms = q.split(/[\s,]+/).filter(Boolean);

  return allItems.filter(item => {
    const st = getState(item.id);
    const text = `${item.name} ${item.series} ${collectionLabel(item)} ${item.group || ''} ${item.code || ''} ${item.rarity} ${item.collection_title || ''} ${item.collection_group || ''} ${item.franchise || ''}`.toLowerCase();
    const matchesSearch = !q || terms.every(t => text.includes(t));
    return matchesSearch &&
           (!group || item.group === group) &&
           (!series || item.series === series) &&
           (!rarity || item.rarity === rarity) &&
           (!ownedOnly || st.owned) &&
           (!needOnly || !st.owned) &&
           (!wishOnly || st.wishlist);
  });
}

function renderGroupSummary() {
  const summary = document.getElementById('groupSummary');
  const groups = {};
  allItems.forEach(item => {
    const g = item.group || item.series;
    if (!groups[g]) groups[g] = {
      total: 0, owned: 0,
      label: /^Main:\s*\d+$/.test(item.series) ? collectionLabel(item) : g,
    };
    groups[g].total++;
    if (getState(item.id).owned) groups[g].owned++;
  });

  summary.innerHTML = '';
  Object.entries(groups).sort((a, b) => b[1].total - a[1].total).forEach(([name, counts]) => {
    const pct = counts.total ? Math.round((counts.owned / counts.total) * 100) : 0;
    const div = document.createElement('div');
    div.className = 'group-card';
    div.innerHTML = `
      <h3>${counts.label}</h3>
      <div class="counts">${counts.owned} / ${counts.total} owned • ${counts.total - counts.owned} needed</div>
      <div class="bar"><div class="bar-inner" style="width: ${pct}%"></div></div>
    `;
    div.onclick = () => {
      document.getElementById('groupFilter').value = name;
      const overview = document.getElementById('collectionOverview');
      overview.open = false;
      overview.querySelector('summary').focus();
      render();
    };
    summary.appendChild(div);
  });
}

function render() {
  const filtered = getFilteredItems();
  updateStats();
  const ownFilteredBtn = document.getElementById('ownFilteredBtn');
  ownFilteredBtn.textContent = `Mark all filtered owned (${filtered.length})`;
  ownFilteredBtn.disabled = filtered.length === 0 || filtered.every(item => getState(item.id).owned);

  const gallery = document.getElementById('gallery');
  gallery.innerHTML = '';

  filtered.forEach(item => {
    const st = getState(item.id);
    const card = document.createElement('div');
    card.className = `card ${st.owned ? 'owned' : ''} ${st.wishlist ? 'wishlist' : ''}`;
    const img = pickImage(item);
    card.innerHTML = `
      ${img
        ? `<img src="${img}" alt="${item.name}" loading="lazy" onerror="this.style.display='none'" />`
        : '<div class="image-placeholder" aria-label="No wiki image available">Wiki image unavailable</div>'}
      <div class="info">
        <div class="name">${item.name}</div>
        <div class="series">${collectionLabel(item)}</div>
        ${item.collection_group ? `<div class="group">${item.collection_group}</div>` : ''}
        ${item.group && item.group !== item.series ? `<div class="group">${item.group}</div>` : ''}
        ${item.code ? `<div class="code">Bag #${item.code}</div>` : ''}
        <div class="rarity ${rarityClass(item.rarity)}">${item.rarity || 'Unknown'}</div>
        <div class="qty">
          Qty:
          <input type="number" min="0" value="${st.quantity}" data-id="${item.id}" class="qty-input" />
        </div>
        <div class="actions">
          <button class="btn-owned ${st.owned ? 'active' : ''}" data-id="${item.id}">${st.owned ? 'Owned ✓' : 'Mark Owned'}</button>
          <button class="btn-wish ${st.wishlist ? 'active' : ''}" data-id="${item.id}">${st.wishlist ? 'Wish ✓' : 'Wishlist'}</button>
        </div>
      </div>
    `;
    gallery.appendChild(card);
  });

  gallery.querySelectorAll('.btn-owned').forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.id;
      const cur = getState(id);
      setState(id, { owned: !cur.owned, quantity: cur.owned ? 0 : Math.max(cur.quantity, 1) });
    };
  });
  gallery.querySelectorAll('.btn-wish').forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.id;
      const cur = getState(id);
      setState(id, { wishlist: !cur.wishlist });
    };
  });
  gallery.querySelectorAll('.qty-input').forEach(inp => {
    inp.onchange = () => {
      const id = inp.dataset.id;
      const val = parseInt(inp.value, 10) || 0;
      setState(id, { quantity: val, owned: val > 0 });
    };
  });
}

function updateStats() {
  const total = allItems.length;
  const owned = allItems.filter(i => getState(i.id).owned).length;
  const wish = allItems.filter(i => getState(i.id).wishlist).length;
  document.getElementById('totalStat').textContent = `Total: ${total}`;
  document.getElementById('ownedStat').textContent = `Owned: ${owned}`;
  document.getElementById('needStat').textContent = `Need: ${total - owned}`;
  document.getElementById('wishStat').textContent = `Wishlist: ${wish}`;
}

function describeTransferItem(item) {
  return {
    id: item.id,
    series: item.series,
    name: item.name,
    group: item.group || '',
    franchise: item.franchise || '',
    code: item.code || '',
    bag: item.code || '',
    rarity: item.rarity || '',
  };
}

function downloadTransferFile(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function applyImportedRows(rows) {
  const result = DoorablesTransfer.mapRows(rows, allItems, describeTransferItem);
  for (const { item, state } of result.mapped) {
    inventory[item.id] = {
      owned: state.owned,
      wishlist: state.wishlist,
      quantity: state.quantity,
      notes: state.notes,
    };
  }
  saveInventory();
  renderGroupSummary();
  render();
  const details = [
    `Imported ${result.mapped.length} figure(s).`,
    result.unmatched.length ? `Unmatched: ${result.unmatched.length}.` : '',
    result.ambiguous.length ? `Ambiguous: ${result.ambiguous.length}.` : '',
  ].filter(Boolean).join(' ');
  alert(details);
}

function wireEvents() {
  document.getElementById('ownFilteredBtn').onclick = markFilteredOwned;
  ['search', 'groupFilter', 'seriesFilter', 'rarityFilter'].forEach(id => {
    document.getElementById(id).addEventListener('input', render);
  });
  document.getElementById('ownedOnly').addEventListener('change', render);
  document.getElementById('needOnly').addEventListener('change', render);
  document.getElementById('wishlistOnly').addEventListener('change', render);

  document.getElementById('exportBtn').onclick = () => {
    const rows = DoorablesTransfer.exportRows(allItems, getState, describeTransferItem);
    const payload = DoorablesTransfer.jsonPayload('root-catalog', rows);
    downloadTransferFile('doorables_collection.json', JSON.stringify(payload, null, 2),
      'application/json');
  };
  document.getElementById('exportCsvBtn').onclick = () => {
    const rows = DoorablesTransfer.exportRows(allItems, getState, describeTransferItem);
    downloadTransferFile('doorables_collection.csv', DoorablesTransfer.toCsv(rows), 'text/csv');
  };

  const importBtn = document.getElementById('importBtn');
  const importFile = document.getElementById('importFile');
  importBtn.onclick = () => importFile.click();
  importFile.onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      applyImportedRows(DoorablesTransfer.rowsFromJson(JSON.parse(text)));
    } catch (err) {
      alert(`Import failed: ${err.message}`);
    }
    importFile.value = '';
  };
  const importCsvFile = document.getElementById('importCsvFile');
  document.getElementById('importCsvBtn').onclick = () => importCsvFile.click();
  importCsvFile.onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      applyImportedRows(DoorablesTransfer.parseCsv(await file.text()).map(row =>
        DoorablesTransfer.rowsFromJson([row])[0]));
    } catch (err) {
      alert(`CSV import failed: ${err.message}`);
    }
    importCsvFile.value = '';
  };

  // Code finder modal
  const modal = document.getElementById('codeModal');
  document.getElementById('showCodesBtn').onclick = () => modal.classList.remove('hidden');
  document.getElementById('closeCodeModal').onclick = () => modal.classList.add('hidden');
  modal.onclick = (e) => { if (e.target === modal) modal.classList.add('hidden'); };
  document.getElementById('runCodeSearch').onclick = runCodeSearch;
  document.getElementById('codeInput').addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') runCodeSearch();
  });
}

function runCodeSearch() {
  const raw = document.getElementById('codeInput').value;
  const terms = raw.toLowerCase().split(/[\s,;\n]+/).filter(Boolean);
  const needOnly = document.getElementById('codeNeedOnly').checked;
  const out = document.getElementById('codeResults');

  if (!terms.length) {
    out.innerHTML = '<p>Enter at least one code or name.</p>';
    return;
  }

  const matches = allItems.filter(item => {
    const searchText = `${item.name} ${item.code || ''} ${item.uid || ''}`.toLowerCase();
    return terms.some(t => searchText.includes(t));
  }).filter(item => !needOnly || !getState(item.id).owned);

  if (!matches.length) {
    out.innerHTML = '<p>No matching figures found.</p>';
    return;
  }

  const table = document.createElement('table');
  table.innerHTML = `
    <thead><tr><th>Series / Group</th><th>Name</th><th>Code</th><th>Rarity</th><th>Status</th></tr></thead>
    <tbody></tbody>
  `;
  const tbody = table.querySelector('tbody');
  matches.forEach(item => {
    const st = getState(item.id);
    const tr = document.createElement('tr');
    tr.className = st.owned ? 'owned' : 'need';
    tr.innerHTML = `
      <td>${/^Main:\s*\d+$/.test(item.series) ? collectionLabel(item) : item.group || item.series}</td>
      <td>${item.name}</td>
      <td>${item.code || '-'}</td>
      <td>${item.rarity || 'Unknown'}</td>
      <td>${st.owned ? 'Owned' : 'Needed'}</td>
    `;
    tbody.appendChild(tr);
  });
  out.innerHTML = `<p><strong>${matches.length}</strong> result(s)</p>`;
  out.appendChild(table);
}

init();
