// Collection storage: one JSON file per item plus its photos, all in the Dropbox app folder.
//   /items/<id>.json
//   /photos/<id>/<n>.jpg
import * as dbx from './dropbox.js';

let cache = null;

export const newId = () =>
  new Date().toISOString().slice(0, 10).replace(/-/g, '') + '-' + Math.random().toString(36).slice(2, 8);

export async function loadAll(force = false) {
  if (cache && !force) return cache;
  const entries = (await dbx.listFolder('/items')).filter((e) => e['.tag'] === 'file' && e.name.endsWith('.json'));
  const items = await Promise.all(
    entries.map(async (e) => {
      try {
        return await (await dbx.download(e.path_lower)).json();
      } catch {
        return null;
      }
    }),
  );
  cache = items.filter(Boolean).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  return cache;
}

export const getCached = () => cache || [];

// Read one item fresh from Dropbox (and refresh the cache). null if it was deleted.
export async function fetchOne(id) {
  let item;
  try {
    item = await (await dbx.download(`/items/${id}.json`)).json();
  } catch (e) {
    if (e.status === 409) return null;
    throw e;
  }
  if (cache) {
    const idx = cache.findIndex((i) => i.id === id);
    if (idx >= 0) cache[idx] = item;
  }
  return item;
}
export const find = (id) => getCached().find((i) => i.id === id);

// Keep a dated point whenever the likely price changes (at most 50 points).
export function withPriceSnapshot(item, now = new Date()) {
  const v = valuation(item);
  if (!v.count) return item;
  // Only when the counted prices themselves change (not when an old sale ages out or another field is edited).
  const sig = (item.comps || [])
    .filter((c) => (c.type === 'sold' || c.type === 'auction') && Number(c.price) > 0)
    .map((c) => `${c.price}|${c.url || ''}|${c.date || ''}`)
    .sort()
    .join(';');
  const hist = item.priceHistory || [];
  const last = hist[hist.length - 1];
  if (last && (last.sig ? last.sig === sig : last.likely === v.likely)) return item;
  const point = { date: now.toISOString().slice(0, 10), likely: v.likely, low: v.low, high: v.high, count: v.count, sig };
  return { ...item, priceHistory: [...hist, point].slice(-50) };
}

export async function save(item) {
  const snap = withPriceSnapshot(item);
  if (snap.priceHistory !== item.priceHistory) item.priceHistory = snap.priceHistory;
  item.updatedAt = new Date().toISOString();
  item.history = item.history || [];
  await dbx.upload(`/items/${item.id}.json`, new Blob([JSON.stringify(item, null, 2)], { type: 'application/json' }));
  if (cache) {
    const idx = cache.findIndex((i) => i.id === item.id);
    if (idx >= 0) cache[idx] = item;
    else cache.unshift(item);
  }
  return item;
}

export async function addPhotos(item, files) {
  item.photos = item.photos || [];
  for (const file of files) {
    const blob = await compress(file);
    const n = item.photos.length + 1;
    const path = `/photos/${item.id}/${String(n).padStart(2, '0')}.jpg`;
    await dbx.upload(path, blob);
    item.photos.push(path);
  }
  return item;
}

// Shrink phone photos to ~1600px JPEG so storage and loading stay light.
export async function compress(file, max = 1600, quality = 0.82) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

export async function exportAll() {
  const items = await loadAll(true);
  return new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), items }, null, 2)], { type: 'application/json' });
}

export function toCsv(items) {
  const cols = ['id', 'name', 'category', 'year', 'status', 'keep', 'legacy', 'box', 'likely', 'low', 'high', 'soldCount', 'cost', 'soldPrice'];
  const esc = (v) => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const rows = items.map((i) => {
    const v = valuation(i);
    return [i.id, i.name, i.category, i.year, i.status, i.keep, i.legacy, i.box, v.likely, v.low, v.high, v.count, i.cost, i.sale?.price].map(esc).join(',');
  });
  return [cols.join(','), ...rows].join('\n');
}

// ---- Valuation from sold prices the user logged ----
const median = (s) => (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2);
function quantile(sorted, q) {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}
function roundNice(n) {
  const step = n < 100 ? 5 : n < 1000 ? 25 : 100;
  return Math.max(step, Math.round(n / step) * step);
}

export function valuation(item) {
  const yearAgo = Date.now() - 365 * 864e5;
  const prices = (item.comps || [])
    .filter((c) => c.type === 'sold' || c.type === 'auction')
    .filter((c) => !c.date || Date.parse(c.date) >= yearAgo)
    .map((c) => Number(c.price))
    .filter((p) => p > 0)
    .sort((a, b) => a - b);
  const count = prices.length;
  if (!count) return { count, quality: 'None' };
  const quality = count >= 6 ? 'Good' : count >= 3 ? 'Fair' : 'Thin';
  const likely = roundNice(median(prices));
  const low = roundNice(quantile(prices, 0.25));
  const high = roundNice(quantile(prices, 0.75));
  const quickSale = roundNice(quantile(prices, 0.25) * 0.85);
  const premium = roundNice(quantile(prices, 0.9));
  return { count, quality, likely, low, high, quickSale, premium };
}

export function totals(items) {
  const owned = items.filter((i) => i.status !== 'sold');
  const sold = items.filter((i) => i.status === 'sold');
  const value = owned.reduce((s, i) => s + (valuation(i).likely || 0) * Math.max(1, Math.floor(Number(i.qty)) || 1), 0);
  const realized = sold.reduce((s, i) => s + ((i.sale?.net ?? 0) - (Number(i.cost) || 0)), 0);
  const needPrice = owned.filter((i) => !valuation(i).count).length;
  return { owned: owned.length, sold: sold.length, value, realized, needPrice };
}
