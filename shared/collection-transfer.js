(function (global) {
  'use strict';

  const CSV_FIELDS = [
    'item_id', 'series', 'name', 'group', 'franchise', 'code', 'bag', 'rarity',
    'owned', 'quantity', 'wishlist', 'closed', 'notes',
  ];

  function csvValue(value) {
    const text = value == null ? '' : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  function toCsv(rows) {
    return [
      CSV_FIELDS.join(','),
      ...rows.map(row => CSV_FIELDS.map(field => csvValue(row[field])).join(',')),
    ].join('\r\n') + '\r\n';
  }

  function parseCsv(text) {
    const input = text.replace(/^\uFEFF/, '');
    const matrix = [];
    let row = [];
    let field = '';
    let quoted = false;

    for (let i = 0; i < input.length; i++) {
      const ch = input[i];
      if (quoted) {
        if (ch === '"' && input[i + 1] === '"') {
          field += '"';
          i++;
        } else if (ch === '"') {
          quoted = false;
        } else {
          field += ch;
        }
      } else if (ch === '"' && field.length === 0) {
        quoted = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r' || ch === '\n') {
        row.push(field);
        if (row.some(value => value !== '')) matrix.push(row);
        row = [];
        field = '';
        if (ch === '\r' && input[i + 1] === '\n') i++;
      } else {
        field += ch;
      }
    }
    if (quoted) throw new Error('CSV contains an unterminated quoted field.');
    if (field.length || row.length) {
      row.push(field);
      if (row.some(value => value !== '')) matrix.push(row);
    }
    if (!matrix.length) throw new Error('CSV is empty.');

    const headers = matrix.shift().map(value => value.trim());
    if (new Set(headers).size !== headers.length) throw new Error('CSV has duplicate column names.');
    const required = ['item_id', 'series', 'name', 'owned', 'quantity', 'wishlist'];
    const missing = required.filter(name => !headers.includes(name));
    if (missing.length) throw new Error(`CSV is missing required columns: ${missing.join(', ')}.`);

    return matrix.map((values, index) => {
      if (values.length !== headers.length) {
        throw new Error(`CSV row ${index + 2} has ${values.length} values; expected ${headers.length}.`);
      }
      return Object.fromEntries(headers.map((name, column) => [name, values[column]]));
    });
  }

  function normalizeSeries(value) {
    let series = String(value || '').normalize('NFKC').trim().toLowerCase()
      .replace(/[’']/g, '').replace(/\s+/g, ' ');
    let match = series.match(/^main:\s*(\d+)$/);
    if (match) return `series ${match[1]}`;
    match = series.match(/^lets go:\s*(\d+)$/);
    if (match) return `lets go series ${match[1]}`;
    series = series.replace(/^lets go series\s+/, 'lets go series ');
    return series;
  }

  function normalized(value) {
    return String(value || '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function parseBoolean(value, field) {
    if (typeof value === 'boolean') return value;
    const text = normalized(value);
    if (['true', '1', 'yes'].includes(text)) return true;
    if (['false', '0', 'no', ''].includes(text)) return false;
    throw new Error(`Invalid ${field} value: ${value}`);
  }

  function parseQuantity(value) {
    const text = String(value ?? '').trim();
    if (!text) return 0;
    if (!/^\d+$/.test(text)) throw new Error(`Invalid quantity value: ${value}`);
    const quantity = Number(text);
    if (!Number.isSafeInteger(quantity)) {
      throw new Error(`Invalid quantity value: ${value}`);
    }
    return quantity;
  }

  function normalizeRow(row) {
    const state = row.state && typeof row.state === 'object' ? row.state : row;
    const owned = parseBoolean(state.owned ?? false, 'owned');
    const quantity = parseQuantity(state.quantity ?? state.qty ?? 0);
    return {
      item_id: String(row.item_id || row.id || row.sourceId || ''),
      series: String(row.series || ''),
      name: String(row.name || ''),
      group: String(row.group || ''),
      franchise: String(row.franchise || ''),
      code: String(row.code || ''),
      bag: String(row.bag || ''),
      rarity: String(row.rarity || ''),
      owned,
      quantity: Math.max(quantity, owned ? 1 : 0),
      wishlist: parseBoolean(state.wishlist ?? state.wish ?? false, 'wishlist'),
      closed: parseBoolean(state.closed ?? false, 'closed'),
      notes: String(state.notes || ''),
    };
  }

  function rowsFromJson(payload) {
    if (Array.isArray(payload)) return payload.map(normalizeRow);
    if (!payload || typeof payload !== 'object') throw new Error('JSON must contain collection data.');
    if (payload.format === 'doorables-collection' && payload.version === 1 &&
        Array.isArray(payload.items)) {
      return payload.items.map(normalizeRow);
    }
    const legacy = payload.inventory || payload.figures;
    if (legacy && typeof legacy === 'object' && !Array.isArray(legacy)) {
      return Object.entries(legacy).map(([itemId, state]) => normalizeRow({ item_id: itemId, state }));
    }
    throw new Error('Unrecognized collection JSON format.');
  }

  function mapRows(rows, items, describe) {
    const byId = new Map(items.map(item => [String(describe(item).id), item]));
    const proposals = [];
    const unmatched = [];
    const ambiguous = [];

    for (const row of rows) {
      let target = null;
      if (row.item_id && byId.has(row.item_id)) {
        target = byId.get(row.item_id);
      } else if (!row.series || !row.name) {
        unmatched.push(row.item_id || '(missing item identity)');
        continue;
      } else {
        const series = normalizeSeries(row.series);
        const name = normalized(row.name);
        let candidates = items.filter(item => {
          const metadata = describe(item);
          return normalizeSeries(metadata.series) === series && normalized(metadata.name) === name;
        });
        if (row.bag || row.code) {
          const bag = normalized(row.bag || row.code);
          candidates = candidates.filter(item => {
            const metadata = describe(item);
            return normalized(metadata.bag || metadata.code) === bag;
          });
        }
        if (row.rarity) {
          candidates = candidates.filter(item => normalized(describe(item).rarity) === normalized(row.rarity));
        }
        if (candidates.length === 1) {
          target = candidates[0];
        } else if (candidates.length > 1) {
          ambiguous.push(row.item_id || `${row.series} / ${row.name}`);
          continue;
        } else {
          unmatched.push(row.item_id || `${row.series} / ${row.name}`);
          continue;
        }
      }
      proposals.push({ item: target, state: row });
    }
    const byTarget = new Map();
    for (const proposal of proposals) {
      const key = String(proposal.item.id);
      if (!byTarget.has(key)) byTarget.set(key, []);
      byTarget.get(key).push(proposal);
    }
    const mapped = [];
    for (const group of byTarget.values()) {
      if (group.length === 1) mapped.push(group[0]);
      else for (const proposal of group) {
        ambiguous.push(proposal.state.item_id || String(proposal.item.id));
      }
    }
    return { mapped, unmatched, ambiguous };
  }

  function exportRows(items, getState, describe) {
    return items.map(item => {
      const meta = describe(item);
      const state = getState(item.id) || {};
      return normalizeRow({
        item_id: item.id,
        ...meta,
        owned: state.owned,
        quantity: state.quantity ?? state.qty ?? 0,
        wishlist: state.wishlist ?? state.wish ?? false,
        closed: state.closed ?? false,
        notes: state.notes || '',
      });
    });
  }

  function jsonPayload(sourceApp, rows) {
    return {
      format: 'doorables-collection',
      version: 1,
      sourceApp,
      exportedAt: new Date().toISOString(),
      items: rows,
    };
  }

  global.DoorablesTransfer = {
    csvFields: CSV_FIELDS,
    toCsv,
    parseCsv,
    rowsFromJson,
    mapRows,
    exportRows,
    jsonPayload,
  };
})(window);
