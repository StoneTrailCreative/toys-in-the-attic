import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.location = { href: 'https://example.github.io/app/' };
const { buildResearchRequest, parseComps } = await import('../js/ai/research.js');
const { keepComps, mergeComps, applyFindings } = await import('../js/ai/flow.js');
const { withPriceSnapshot, valuation, totals } = await import('../js/store.js');
const { shownEstimate, statsFor } = await import('../js/vault.js');
const { recheckEligible, runRecheck } = await import('../js/ai/batch.js');

const resp = (o) => ({ content: [{ type: 'text', text: JSON.stringify(o) }] });
const today = new Date().toISOString().slice(0, 10);
const sold = (price, url = 'https://ebay.com/x' + price) => ({ price, type: 'sold', date: today, url });

test('research prompt names the extra sold sources and asks for estimate and about', () => {
  const r = buildResearchRequest({ name: 'Tin robot' });
  for (const site of ["Wheeljack's Lab", 'Heritage', "Hake's", 'LiveAuctioneers', 'Mercari', 'Ruby Lane']) assert.match(r.system, new RegExp(site));
  assert.match(r.system, /"estimate"/);
  assert.match(r.system, /"about"/);
});

test('parseComps returns a cleaned estimate and about', () => {
  const out = parseComps(resp({ comps: [], summary: 's', estimate: { low: 30, high: 50, why: 'From asking prices' }, about: 'Made by Yonezawa in Japan.' }));
  assert.deepEqual(out.estimate, { low: 30, high: 50, why: 'From asking prices' });
  assert.equal(out.about, 'Made by Yonezawa in Japan.');
  for (const bad of [{ low: 50, high: 30 }, { low: 0, high: 10 }, { low: 'x', high: 5 }, null]) assert.equal(parseComps(resp({ comps: [], estimate: bad })).estimate, null);
});

test('keepComps records the site a price came from', () => {
  assert.equal(keepComps([{ price: 5, type: 'sold', url: 'https://www.heritage.com/item/1', match: 'exact' }])[0].site, 'heritage.com');
});

test('mergeComps never adds the same link twice and keeps hand-logged prices', () => {
  const mine = [{ price: 10, type: 'sold', note: 'garage sale' }, { price: 20, type: 'sold', url: 'https://a.com/1' }];
  const merged = mergeComps(mine, [{ price: 20, type: 'sold', url: 'https://a.com/1' }, { price: 30, type: 'sold', url: 'https://b.com/2' }]);
  assert.deepEqual(merged.map((c) => c.price), [10, 20, 30]);
});

test('applyFindings merges prices, sets estimate and about, keeps old about when none came back', () => {
  const item = { id: 'a', name: 'Robot', comps: [sold(40, 'https://a.com/1')], about: 'old' };
  const out = applyFindings(item, { comps: [{ ...sold(40, 'https://a.com/1'), match: 'exact' }, { ...sold(60, 'https://b.com/2'), match: 'exact' }], estimate: { low: 1, high: 2, why: 'w' }, about: '' });
  assert.equal(out.comps.length, 2);
  assert.equal(out.about, 'old');
  assert.equal(out.estimate.low, 1);
  assert.ok(out.estimate.at);
});

test('estimates never count in value', () => {
  const item = { id: 'a', status: 'owned', comps: [], estimate: { low: 100, high: 200, why: '' } };
  assert.equal(valuation(item).count, 0);
  assert.equal(totals([item]).value, 0);
  assert.equal(statsFor([item]).value, 0);
});

test('shownEstimate only when there are no counted sold prices', () => {
  const est = { low: 30, high: 50, why: '' };
  assert.deepEqual(shownEstimate({ comps: [], estimate: est }), est);
  assert.equal(shownEstimate({ comps: [sold(40)], estimate: est }), null);
  assert.equal(shownEstimate({ comps: [] }), null);
});

test('statsFor totals estimates separately, times how many', () => {
  const s = statsFor([{ id: 'a', status: 'owned', qty: 2, comps: [], estimate: { low: 30, high: 50 } }, { id: 'b', status: 'owned', comps: [sold(80)], estimate: { low: 1, high: 2 } }]);
  assert.deepEqual(s.estimates, { count: 1, low: 60, high: 100 });
  assert.equal(s.value, 80);
});

test('withPriceSnapshot adds a dated point only when the likely price changes, capped at 50', () => {
  let item = { comps: [sold(40)] };
  item = withPriceSnapshot(item, new Date('2026-12-01'));
  const { sig, ...point } = item.priceHistory[0];
  assert.deepEqual(point, { date: '2026-12-01', likely: 40, low: 40, high: 40, count: 1 });
  assert.ok(sig);
  item = withPriceSnapshot(item, new Date('2026-12-02'));
  assert.equal(item.priceHistory.length, 1);
  item = withPriceSnapshot({ ...item, comps: [...item.comps, sold(60)] }, new Date('2026-12-03'));
  assert.equal(item.priceHistory.length, 2);
  assert.equal(withPriceSnapshot({ comps: [] }).priceHistory, undefined);
  const many = { comps: [sold(40)], priceHistory: Array.from({ length: 50 }, (_, n) => ({ date: '2026-01-01', likely: n })) };
  assert.equal(withPriceSnapshot(many).priceHistory.length, 50);
});

test('recheckEligible: owned, named, not drafts, sold or under review', () => {
  const items = [{ id: 'a', status: 'owned', name: 'A' }, { id: 'b', status: 'draft', name: 'B' }, { id: 'c', status: 'sold', name: 'C' }, { id: 'd', status: 'owned', name: 'D', review: { reason: 'unsure' } }, { id: 'e', status: 'owned', name: '' }];
  assert.deepEqual(recheckEligible(items).map((i) => i.id), ['a']);
});

test('runRecheck merges new prices, stops at a declined cap, and stops offline', async () => {
  const saved = [];
  const deps = (priceFor) => ({ priceFor, save: async (t) => (saved.push(t), t) });
  let out = await runRecheck([{ id: 'a', name: 'A', status: 'owned', comps: [sold(40, 'https://a.com/1')] }], deps(async () => ({ comps: [{ ...sold(40, 'https://a.com/1'), match: 'exact' }, { ...sold(70, 'https://c.com/3'), match: 'exact' }], estimate: null, about: 'x' })));
  assert.deepEqual([out.saved, saved[0].comps.length, saved[0].about], [1, 2, 'x']);
  saved.length = 0;
  out = await runRecheck([{ id: 'a', name: 'A', comps: [] }, { id: 'b', name: 'B', comps: [] }], deps(async () => ({ declined: true })));
  assert.deepEqual([out.stopped, saved.length], ['budget', 0]);
  out = await runRecheck([{ id: 'a', name: 'A', comps: [] }], deps(async () => { throw new TypeError('Failed to fetch'); }));
  assert.equal(out.stopped, 'offline');
  out = await runRecheck([{ id: 'a', name: 'A', status: 'owned', comps: [] }, { id: 'b', name: 'B', status: 'owned', comps: [] }], deps(async (t) => { if (t.id === 'a') throw Object.assign(new Error('x'), { status: 500 }); return { comps: [], estimate: null, about: '' }; }));
  assert.deepEqual([out.stopped, out.failed, out.saved], [null, 1, 1]);
});

// ---- review fixes ----
test('runRecheck re-reads each toy before saving and skips one sold or changed meanwhile', async () => {
  const saved = [];
  const now = { a: { id: 'a', name: 'A', status: 'owned', comps: [], story: 'edited on the Mac' }, b: { id: 'b', name: 'B', status: 'sold', sale: { price: 9 }, comps: [] } };
  const out = await runRecheck([{ id: 'a', name: 'A', status: 'owned', comps: [] }, { id: 'b', name: 'B', status: 'owned', comps: [] }], {
    priceFor: async () => ({ comps: [], estimate: null, about: 'x' }),
    save: async (t) => (saved.push(t), t),
    fresh: async (id) => now[id],
  });
  assert.deepEqual(saved.map((t) => [t.id, t.story, t.about]), [['a', 'edited on the Mac', 'x']]);
  assert.equal(out.skipped, 1);
});

test('runBatch skips a draft that someone already named meanwhile', async () => {
  const { runBatch } = await import('../js/ai/batch.js');
  const saved = [];
  await runBatch([{ id: 'a', name: 'New find', status: 'draft', batch: 'b', photos: ['p'], comps: [] }], {
    identify: async () => ({ cands: [{ name: 'Robot', confidence: 'HIGH' }] }),
    priceFor: async () => ({ comps: [], estimate: null, about: '' }),
    save: async (t) => (saved.push(t), t),
    fresh: async (id) => ({ id, name: 'Typed by Mom', status: 'owned', comps: [] }),
  });
  assert.equal(saved.length, 0);
});

test('mergeComps treats the same listing with different tracking as one, and dedupes within one answer', () => {
  const merged = mergeComps([{ price: 20, url: 'https://www.ebay.com/itm/123?hash=abc&_trksid=1' }], [
    { price: 20, url: 'https://ebay.com/itm/123?_trksid=9' },
    { price: 30, url: 'https://b.com/lot/9' },
    { price: 30, url: 'https://b.com/lot/9?ref=x' },
    { price: 40, url: 'https://c.com/item?id=1' },
    { price: 45, url: 'https://c.com/item?id=2' },
  ]);
  assert.deepEqual(merged.map((c) => c.price), [20, 30, 40, 45]);
});

test('a price the family deleted does not come back on a re-check', () => {
  const merged = mergeComps([], [{ price: 20, url: 'https://e.com/itm/1' }], ['https://www.e.com/itm/1?x=1']);
  assert.equal(merged.length, 0);
  const item = applyFindings({ comps: [], removedUrls: ['https://e.com/itm/1'] }, { comps: [{ price: 20, type: 'sold', url: 'https://e.com/itm/1', match: 'exact' }] });
  assert.equal(item.comps.length, 0);
});

test('price history only adds a point when the prices themselves changed', () => {
  let item = withPriceSnapshot({ comps: [sold(40)] }, new Date('2026-12-01'));
  // an unrelated save later, with the same prices but the likely price recomputed differently, adds nothing
  item = withPriceSnapshot({ ...item, story: 'new story', priceHistory: [{ ...item.priceHistory[0], likely: 35 }] }, new Date('2026-12-05'));
  assert.equal(item.priceHistory.length, 1);
});

test('absurdly wide estimates are dropped', () => {
  assert.equal(parseComps(resp({ comps: [], estimate: { low: 1, high: 100000, why: '' } })).estimate, null);
  assert.ok(parseComps(resp({ comps: [], estimate: { low: 20, high: 200, why: '' } })).estimate);
});
