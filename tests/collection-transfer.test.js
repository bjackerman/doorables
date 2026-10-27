const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const context = { window: {} };
vm.runInNewContext(
  fs.readFileSync(path.join(__dirname, '..', 'shared', 'collection-transfer.js'), 'utf8'),
  context,
);
const transfer = context.window.DoorablesTransfer;

test('CSV export and parser round-trip commas, quotes, and newlines', () => {
  const rows = [{
    item_id: 'Series 11|A',
    series: 'Series 11',
    name: 'A, "quoted"\nfigure',
    group: 'A group',
    franchise: '',
    code: '',
    bag: '01',
    rarity: 'Common',
    owned: true,
    quantity: 2,
    wishlist: false,
    closed: false,
    notes: 'line one\nline two',
  }];
  const [parsed] = transfer.parseCsv(transfer.toCsv(rows));
  assert.equal(parsed.name, rows[0].name);
  assert.equal(parsed.notes, rows[0].notes);
  assert.equal(parsed.quantity, '2');
});

test('versioned JSON export retains collection state for import', () => {
  const items = [{ id: 'id-1' }];
  const rows = transfer.exportRows(items, () => ({
    owned: true, quantity: 2, wishlist: true, closed: false, notes: 'saved',
  }), item => ({
    id: item.id, series: 'Series 11', name: 'Figure', group: 'Group',
    franchise: '', code: '', bag: '01', rarity: 'Common',
  }));
  const payload = transfer.jsonPayload('test', rows);
  const [imported] = transfer.rowsFromJson(JSON.parse(JSON.stringify(payload)));
  assert.equal(imported.item_id, 'id-1');
  assert.equal(imported.owned, true);
  assert.equal(imported.quantity, 2);
  assert.equal(imported.wishlist, true);
  assert.equal(imported.notes, 'saved');
});

test('cross-app matching maps a unique figure across series labels and bag codes', () => {
  const source = transfer.rowsFromJson([{
    item_id: 'Main: 11::Figure',
    series: 'Main: 11',
    name: 'Figure',
    code: '07',
    rarity: 'Rare',
    owned: true,
    quantity: 1,
    wishlist: true,
  }]);
  const targets = [{
    id: 'Series 11|Figure',
    series: 'Series 11',
    name: 'Figure',
    bag: '07',
    rarity: 'Rare',
  }];
  const result = transfer.mapRows(source, targets, item => item);
  assert.equal(result.mapped.length, 1);
  assert.equal(result.mapped[0].item.id, targets[0].id);
  assert.equal(result.mapped[0].state.wishlist, true);
});

test('ambiguous cross-app matches are not guessed', () => {
  const source = transfer.rowsFromJson([{
    series: 'Series 11',
    name: 'Figure',
    owned: true,
    quantity: 1,
    wishlist: false,
  }]);
  const targets = [
    { id: 'a', series: 'Series 11', name: 'Figure', bag: '01', rarity: 'Common' },
    { id: 'b', series: 'Series 11', name: 'Figure', bag: '02', rarity: 'Rare' },
  ];
  const result = transfer.mapRows(source, targets, item => item);
  assert.equal(result.mapped.length, 0);
  assert.equal(result.ambiguous.length, 1);
});

test('conflicting bag or rarity does not map to a lone same-name item', () => {
  const source = transfer.rowsFromJson([{
    series: 'Series 12',
    name: 'Cinderella',
    bag: 'EX',
    rarity: 'Exclusive',
    owned: true,
    quantity: 1,
    wishlist: false,
  }]);
  const targets = [{
    id: 'Main: 12::Cinderella',
    series: 'Main: 12',
    name: 'Cinderella',
    code: '32',
    rarity: 'Common',
  }];
  const result = transfer.mapRows(source, targets, item => item);
  assert.equal(result.mapped.length, 0);
  assert.equal(result.unmatched.length, 1);
});

test('repository catalogs have safe cross-app matches without target collisions', () => {
  const rootItems = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'doorables_data.json'), 'utf8'));
  const trackerItems = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'collection-tracker', 'data', 'doorables_data.json'), 'utf8'));
  const rootDescription = item => ({
    id: item.id, series: item.series, name: item.name, group: item.group || '',
    code: item.code || '', bag: item.code || '', rarity: item.rarity || '',
  });
  const trackerDescription = item => ({
    id: item.id, series: item.series, name: item.name, group: item.group || '',
    franchise: item.franchise || '', code: '', bag: item.bag || '', rarity: item.rarity || '',
  });
  const rows = rootItems.map(item => ({
    item_id: item.id, series: item.series, name: item.name, code: item.code || '',
    bag: item.code || '', rarity: item.rarity || '', owned: false, quantity: 0, wishlist: false,
  }));
  const result = transfer.mapRows(rows, trackerItems, trackerDescription);
  assert.ok(result.mapped.length > 0);
  assert.equal(result.ambiguous.length, 0);
  assert.equal(new Set(result.mapped.map(match => match.item.id)).size, result.mapped.length);
});

test('root catalog uses only uniquely matched wiki-scraped images', () => {
  const rootItems = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'doorables_data.json'), 'utf8'));
  const trackerItems = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'collection-tracker', 'data', 'doorables_data.json'), 'utf8'));
  const rootDescription = item => ({
    id: item.id, series: item.series, name: item.name, group: item.group || '',
    code: item.code || '', bag: item.code || '', rarity: item.rarity || '',
  });
  const wikiRows = trackerItems.map(item => ({
    item_id: item.id, series: item.series, name: item.name, bag: item.bag,
    rarity: item.rarity, image: item.img,
  }));
  const result = transfer.mapRows(wikiRows, rootItems, rootDescription);
  assert.ok(result.mapped.length > 0);
  assert.equal(result.ambiguous.length, 0);
  assert.equal(new Set(result.mapped.map(match => match.item.id)).size, result.mapped.length);
  for (const { state } of result.mapped) {
    assert.match(state.image, /^images\/[^/]+\.webp$/i);
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'collection-tracker', state.image)));
  }
});

test('wiki image manifest maps verified main-series figures to local wiki files', () => {
  const rootItems = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'doorables_data.json'), 'utf8'));
  const imageMap = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'wiki_images.json'), 'utf8'));
  const itemsById = new Map(rootItems.map(item => [item.id, item]));
  const mappedIds = new Set();
  assert.ok(imageMap.length >= 400, 'expected broad coverage from main series 1–12');

  for (const entry of imageMap) {
    const item = itemsById.get(entry.id);
    assert.ok(item, `manifest item exists: ${entry.id}`);
    assert.equal(item.series, entry.series);
    assert.equal(item.name, entry.name);
    assert.ok(!mappedIds.has(entry.id), `unique image mapping: ${entry.id}`);
    mappedIds.add(entry.id);
    assert.match(entry.source_page, /^https:\/\/disney-doorables\.fandom\.com\/wiki\/(?:Series_\d+|Academy)$/);
    assert.ok(entry.source_image);
    assert.match(entry.image, /^wiki-images\/main-series\/[^/]+\.(?:jpe?g|png|webp|gif)$/i);
    assert.ok(fs.existsSync(path.join(__dirname, '..', entry.image)), `local image exists: ${entry.image}`);
  }
});

test('every In Full Bloom and Ticket to Fun figure transfers safely in both directions', () => {
  const rootItems = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'doorables_data.json'), 'utf8'));
  const trackerItems = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'collection-tracker', 'data', 'doorables_data.json'), 'utf8'));
  const collected = rootItems.filter(item => item.source_tracker_id);
  assert.equal(collected.length, 80);
  const describeRoot = item => ({ ...item, bag: item.code });
  const rows = transfer.exportRows(collected,
    () => ({ owned: true, quantity: 2, wishlist: true, notes: 'my collection' }),
    describeRoot);
  const outbound = transfer.mapRows(rows, trackerItems, item => item);
  assert.equal(outbound.mapped.length, 80);
  assert.equal(outbound.unmatched.length, 0);
  assert.equal(outbound.ambiguous.length, 0);
  const trackerRows = transfer.exportRows(outbound.mapped.map(match => match.item),
    () => ({ owned: true, qty: 2, wish: true, notes: 'my collection' }),
    item => item);
  const inbound = transfer.mapRows(trackerRows, rootItems, describeRoot);
  assert.equal(inbound.mapped.length, 80);
  assert.equal(inbound.unmatched.length, 0);
  assert.equal(inbound.ambiguous.length, 0);
  for (const { item, state } of inbound.mapped) {
    assert.ok(item.source_tracker_id);
    assert.equal(state.owned, true);
    assert.equal(state.quantity, 2);
    assert.equal(state.notes, 'my collection');
  }
});

test('main app finds collected series by title and loads all their wiki images', async () => {
  const values = {
    search: { value: '' }, groupFilter: { value: '' }, seriesFilter: { value: '' },
    rarityFilter: { value: '' }, ownedOnly: { checked: false },
    needOnly: { checked: false }, wishlistOnly: { checked: false },
  };
  const stored = new Map();
  const appContext = vm.createContext({
    console,
    window: {},
    document: { getElementById: id => values[id] },
    localStorage: {
      getItem: key => stored.get(key) || null,
      setItem: (key, value) => stored.set(key, value),
    },
    fetch: async url => ({
      ok: true,
      json: async () => JSON.parse(fs.readFileSync(path.join(__dirname, '..', url), 'utf8')),
    }),
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'shared', 'collection-transfer.js'), 'utf8'), appContext);
  appContext.DoorablesTransfer = appContext.window.DoorablesTransfer;
  const appCode = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8')
    .replace(/\ninit\(\);\s*$/, '');
  vm.runInContext(appCode, appContext);
  await vm.runInContext(
    'fetch(DATA_URL).then(response => response.json()).then(items => { allItems = items; }).then(loadWikiImages)',
    appContext,
  );
  for (const [query, count, series] of [
    ['Ticket to Fun', 50, 'Main: 16'], ['In Full Bloom', 30, 'Main: 15'],
  ]) {
    values.search.value = query;
    const matches = vm.runInContext('getFilteredItems()', appContext);
    assert.equal(matches.length, count);
    assert.ok(matches.every(item => item.series === series));
    const images = vm.runInContext('getFilteredItems().map(pickImage)', appContext);
    assert.equal(images.length, count);
    assert.ok(images.every(image => image.startsWith('collection-tracker/images/')));
  }
  for (const [series, label] of [
    ['Main: 1', 'Series 1'],
    ['Main: 10', 'Series 10 — Celebrate 100 Years'],
    ['Main: 11', 'Series 11 — Technicolor'],
    ['Main: 12', 'Series 12 — Pixel Perfect'],
    ['Main: 15', 'Series 15 — In Full Bloom'],
    ['Main: 16', 'Series 16 — Ticket to Fun'],
    ['Academy: 1', 'Academy: 1'],
  ]) {
    appContext.labelItem = { series };
    assert.equal(vm.runInContext('collectionLabel(labelItem)', appContext), label);
  }
  values.search.value = 'Technicolor';
  const technicolor = vm.runInContext('getFilteredItems()', appContext);
  assert.equal(technicolor.length, 60);
  assert.ok(technicolor.every(item => item.series === 'Main: 11'));
  vm.runInContext(
    `inventory['Main: 16::Rapunzel'] = {owned: true, quantity: 3, wishlist: false, notes: 'saved'};
     saveInventory(); inventory = loadInventory();`,
    appContext,
  );
  const saved = vm.runInContext("getState('Main: 16::Rapunzel')", appContext);
  assert.equal(saved.owned, true);
  assert.equal(saved.quantity, 3);
  assert.equal(saved.notes, 'saved');
});

test('bulk ownership snapshots filtered results and preserves unrelated collection state', () => {
  const values = {
    search: { value: 'Ticket to Fun' }, groupFilter: { value: '' },
    seriesFilter: { value: '' }, rarityFilter: { value: '' },
    ownedOnly: { checked: false }, needOnly: { checked: true },
    wishlistOnly: { checked: false },
  };
  const stored = new Map();
  let saves = 0;
  const context = vm.createContext({
    document: { getElementById: id => values[id] },
    localStorage: {
      getItem: key => stored.get(key) || null,
      setItem: (key, value) => { saves++; stored.set(key, value); },
    },
  });
  const appCode = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8')
    .replace(/\ninit\(\);\s*$/, '');
  vm.runInContext(appCode, context);
  context.items = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'doorables_data.json'), 'utf8'));
  vm.runInContext(`
    allItems = items;
    renderGroupSummary = () => {};
    render = () => {};
    inventory['Main: 16::Rapunzel'] = { owned: false, quantity: 3, wishlist: true, notes: 'keep' };
    inventory['Main: 15::Tiana'] = { owned: true, quantity: 2, wishlist: false, notes: 'other series' };
    markFilteredOwned();
  `, context);
  assert.equal(saves, 1);
  assert.equal(vm.runInContext("allItems.filter(item => item.series === 'Main: 16' && getState(item.id).owned).length", context), 50);
  assert.equal(vm.runInContext('getFilteredItems().length', context), 0);
  assert.equal(vm.runInContext("getState('Main: 16::Rapunzel').quantity", context), 3);
  assert.equal(vm.runInContext("getState('Main: 16::Rapunzel').notes", context), 'keep');
  assert.equal(vm.runInContext("getState('Main: 16::Rapunzel').wishlist", context), true);
  assert.equal(vm.runInContext("getState('Main: 15::Tiana').quantity", context), 2);
  vm.runInContext('markFilteredOwned()', context);
  assert.equal(saves, 1, 'no matches must not write state');
  vm.runInContext('inventory = loadInventory()', context);
  assert.equal(vm.runInContext("getState('Main: 16::Rapunzel').owned", context), true);
});

test('legacy local JSON exports remain importable by stable ID', () => {
  const rows = transfer.rowsFromJson({
    inventory: {
      'Series: 1::Figure': { owned: true, quantity: 3, wishlist: false, notes: 'owned' },
    },
    timestamp: '2026-01-01T00:00:00Z',
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].item_id, 'Series: 1::Figure');
  assert.equal(rows[0].quantity, 3);
  assert.equal(rows[0].notes, 'owned');
});

test('duplicate source rows are rejected rather than applying state arbitrarily', () => {
  const rows = transfer.rowsFromJson([
    { item_id: 'a', owned: true, quantity: 1, wishlist: false },
    { series: 'Series 11', name: 'Figure', owned: false, quantity: 0, wishlist: false },
  ]);
  const targets = [{ id: 'a', series: 'Series 11', name: 'Figure', bag: '', rarity: '' }];
  const result = transfer.mapRows(rows, targets, item => item);
  assert.equal(result.mapped.length, 0);
  assert.equal(result.ambiguous.length, 2);
});
