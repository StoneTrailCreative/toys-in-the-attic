// Pure helpers for the Vault list, multiples, the Stats dashboard and shared listings.
import { valuation } from './store.js';

export function parseYear(s) {
  const str = String(s ?? '');
  const four = str.match(/\b(1[89]\d\d|20\d\d)/);
  if (four) return Number(four[1]);
  const two = str.match(/(?:^|[^\d])'?(\d\d)s?\b/);
  return two ? 1900 + Number(two[1]) : null;
}

export function qty(item) {
  const n = Math.floor(Number(item?.qty));
  return Number.isFinite(n) && n > 1 ? n : 1;
}

// Value of one entry: sale price when sold, otherwise likely price × how many. null when unpriced.
export function entryValue(item) {
  if (item.status === 'sold') return Number(item.sale?.price) || null;
  const v = valuation(item);
  return v.count ? v.likely * qty(item) : null;
}

const lastIfNull = (a, b, cmp) => (a == null && b == null ? 0 : a == null ? 1 : b == null ? -1 : cmp(a, b));

export function sortItems(items, key = 'value-desc') {
  const out = [...items];
  const byName = (a, b) => (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
  const cmp = {
    'value-desc': (a, b) => lastIfNull(entryValue(a), entryValue(b), (x, y) => y - x),
    'value-asc': (a, b) => lastIfNull(entryValue(a), entryValue(b), (x, y) => x - y),
    oldest: (a, b) => lastIfNull(parseYear(a.year), parseYear(b.year), (x, y) => x - y),
    newest: (a, b) => lastIfNull(parseYear(a.year), parseYear(b.year), (x, y) => y - x),
    recent: (a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''),
    name: byName,
  }[key] || (() => 0);
  return out.sort((a, b) => cmp(a, b) || byName(a, b));
}

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

export function multipleIds(items) {
  const owned = items.filter((i) => i.status !== 'sold' && i.status !== 'draft'); // drafts share placeholder names
  const byName = new Map();
  for (const i of owned) {
    const k = norm(i.name);
    if (k) byName.set(k, [...(byName.get(k) || []), i]);
  }
  const ids = new Set(owned.filter((i) => qty(i) > 1).map((i) => i.id));
  for (const group of byName.values()) if (group.length > 1) group.forEach((i) => ids.add(i.id));
  return ids;
}

// The AI's best guess, shown only while the toy has no counted sold prices. Never part of any value.
export function shownEstimate(item) {
  const e = item?.estimate;
  if (!e || !(e.low > 0) || !(e.high >= e.low) || valuation(item).count) return null;
  return e;
}

export function statsFor(items) {
  const owned = items.filter((i) => i.status !== 'sold');
  const sold = items.filter((i) => i.status === 'sold');
  const priced = owned.filter((i) => entryValue(i) != null);
  const decades = new Map();
  for (const i of priced) {
    const y = parseYear(i.year);
    if (y == null) continue;
    const d = Math.floor(y / 10) * 10;
    const cur = decades.get(d) || { decade: d, value: 0, count: 0 };
    cur.value += entryValue(i);
    cur.count += 1;
    decades.set(d, cur);
  }
  const ids = multipleIds(items);
  const names = new Set(owned.filter((i) => ids.has(i.id)).map((i) => norm(i.name) || i.id));
  return {
    value: priced.reduce((s, i) => s + entryValue(i), 0),
    owned: owned.length,
    pieces: owned.reduce((s, i) => s + qty(i), 0),
    legacy: owned.filter((i) => i.legacy).length,
    needPrice: owned.length - priced.length,
    drafts: owned.filter((i) => i.status === 'draft').length,
    sold: sold.length,
    received: sold.reduce((s, i) => s + (Number(i.sale?.price) || 0), 0),
    realized: sold.reduce((s, i) => s + ((i.sale?.net ?? 0) - (Number(i.cost) || 0)), 0),
    top3: sortItems(priced, 'value-desc').slice(0, 3),
    decades: [...decades.values()].sort((a, b) => a.decade - b.decade),
    multiples: names.size,
    review: owned.filter((i) => i.review).length,
    estimates: owned.reduce((acc, i) => {
      const e = shownEstimate(i);
      return e ? { count: acc.count + 1, low: acc.low + e.low * qty(i), high: acc.high + e.high * qty(i) } : acc;
    }, { count: 0, low: 0, high: 0 }),
  };
}

export function shareText(item, asking) {
  const price = Number(asking);
  return [
    `${item.year ? item.year + ' ' : ''}${item.name || 'Vintage toy'}${item.maker ? ' by ' + item.maker : ''}`,
    item.condition ? `Condition: ${item.condition}.` : '',
    item.notes || '',
    price > 0 ? `Asking $${price % 1 ? price.toFixed(2) : price}` : '',
    "From a family collection — Grandpa's Toy Shop.",
  ].filter(Boolean).join('\n');
}
