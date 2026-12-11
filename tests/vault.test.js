import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.location = { href: 'https://example.github.io/app/' };
const { parseYear, qty, sortItems, multipleIds, statsFor, shareText } = await import('../js/vault.js');
const { totals } = await import('../js/store.js');

const sold = (p, date = new Date().toISOString().slice(0, 10)) => ({ price: p, type: 'sold', date });
const mk = (id, extra = {}) => ({ id, name: id, status: 'owned', comps: [], createdAt: `2026-01-0${id.length}T00:00:00Z`, ...extra });

test('parseYear reads loose years', () => {
  assert.equal(parseYear('1960s'), 1960);
  assert.equal(parseYear('c. 1978'), 1978);
  assert.equal(parseYear('late 70s'), 1970);
  assert.equal(parseYear("'85"), 1985);
  assert.equal(parseYear(''), null);
  assert.equal(parseYear(undefined), null);
  assert.equal(parseYear('unknown'), null);
});

test('qty treats junk as 1', () => {
  for (const v of [undefined, '', 0, -2, 'abc', null]) assert.equal(qty({ qty: v }), 1);
  assert.equal(qty({ qty: '3' }), 3);
});

test('sortItems value orders put unpriced last both ways', () => {
  const a = mk('a', { comps: [sold(10)] }), b = mk('b', { comps: [sold(50)] }), c = mk('c');
  assert.deepEqual(sortItems([a, c, b], 'value-desc').map((i) => i.id), ['b', 'a', 'c']);
  assert.deepEqual(sortItems([a, c, b], 'value-asc').map((i) => i.id), ['a', 'b', 'c']);
});

test('sortItems by year, recent and name; no year last', () => {
  const a = mk('a', { year: '1980s', name: 'Zed' }), b = mk('bb', { year: 'c. 1965', name: 'alpha' }), c = mk('ccc', { name: 'Mid' });
  assert.deepEqual(sortItems([a, b, c], 'oldest').map((i) => i.id), ['bb', 'a', 'ccc']);
  assert.deepEqual(sortItems([a, b, c], 'newest').map((i) => i.id), ['a', 'bb', 'ccc']);
  assert.deepEqual(sortItems([a, b, c], 'recent').map((i) => i.id), ['ccc', 'bb', 'a']);
  assert.deepEqual(sortItems([a, b, c], 'name').map((i) => i.id), ['bb', 'ccc', 'a']);
});

test('sold items sort by sale price', () => {
  const a = mk('a', { status: 'sold', sale: { price: 5 } }), b = mk('b', { status: 'sold', sale: { price: 90 } });
  assert.deepEqual(sortItems([a, b], 'value-desc').map((i) => i.id), ['b', 'a']);
});

test('multipleIds finds qty>1 and same-name owned entries, not sold', () => {
  const items = [mk('a', { name: 'Tin Robot' }), mk('b', { name: ' tin  robot ' }), mk('c', { name: 'Tin Robot', status: 'sold' }), mk('d', { qty: 2 }), mk('e')];
  assert.deepEqual([...multipleIds(items)].sort(), ['a', 'b', 'd']);
});

test('totals value counts how many', () => {
  assert.equal(totals([mk('a', { qty: 3, comps: [sold(20)] })]).value, 60);
});

test('statsFor sums the dashboard numbers', () => {
  const items = [
    mk('a', { year: '1965', legacy: true, comps: [sold(100)] }),
    mk('b', { year: '1972', qty: 2, comps: [sold(40)] }),
    mk('c', { status: 'draft' }),
    mk('d', { status: 'sold', sale: { price: 30, net: 25 }, cost: 0 }),
  ];
  const s = statsFor(items);
  assert.equal(s.value, 180);
  assert.equal(s.owned, 3);
  assert.equal(s.pieces, 4);
  assert.equal(s.legacy, 1);
  assert.equal(s.needPrice, 1);
  assert.equal(s.drafts, 1);
  assert.equal(s.sold, 1);
  assert.equal(s.received, 30);
  assert.equal(s.realized, 25);
  assert.deepEqual(s.top3.map((i) => i.id), ['a', 'b']);
  assert.deepEqual(s.decades, [{ decade: 1960, value: 100, count: 1 }, { decade: 1970, value: 80, count: 1 }]);
  assert.equal(s.multiples, 1);
});

test('shareText has asking price, no private pricing notes', () => {
  const t = shareText({ name: 'Tin Robot', year: '1960s', maker: 'Yonezawa', condition: 'Good', comps: [sold(80)] }, 95);
  assert.match(t, /1960s Tin Robot by Yonezawa/);
  assert.match(t, /Asking \$95/);
  assert.match(t, /Grandpa's Toy Shop/);
  assert.doesNotMatch(t, /pricing guide|likely/i);
  assert.doesNotMatch(shareText({ name: 'X' }, null), /Asking/);
});

test('drafts never count as multiples', () => {
  const items = [mk('a', { name: 'New find', status: 'draft' }), mk('b', { name: 'New find', status: 'draft' }), mk('c', { name: 'Draft 1 of 3', status: 'draft', qty: 2 })];
  assert.equal(multipleIds(items).size, 0);
  assert.equal(statsFor(items).multiples, 0);
});

test('statsFor counts toys needing review', () => {
  assert.equal(statsFor([mk('a', { review: { reason: 'unsure', cands: [] } }), mk('b'), mk('c', { status: 'sold', review: { reason: 'x', cands: [] } })]).review, 1);
});
