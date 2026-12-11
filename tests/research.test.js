import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildResearchRequest, parseComps } from '../js/ai/research.js';

const resp = (obj) => ({ content: [{ type: 'server_tool_use' }, { type: 'text', text: 'Found these: ' + JSON.stringify(obj) }] });

test('parseComps drops comps without a link or with no price', () => {
  const r = parseComps(resp({ comps: [
    { price: 80, type: 'sold', url: 'https://x', date: '2026-11-01' },
    { price: 0, type: 'sold', url: 'https://y' },
    { price: 50, type: 'asking' },
  ], summary: 's' }));
  assert.equal(r.comps.length, 1);
  assert.equal(r.comps[0].price, 80);
  assert.equal(r.summary, 's');
});
test('parseComps keeps at most 12 and normalizes types', () => {
  const comps = Array.from({ length: 20 }, (_, i) => ({ price: 10 + i, type: i === 0 ? 'Sold listing' : 'auction', url: 'https://e/' + i }));
  const r = parseComps(resp({ comps }));
  assert.equal(r.comps.length, 12);
  assert.equal(r.comps[0].type, 'asking'); // anything not clearly sold or auction is treated as asking
});
test('parseComps returns null when no JSON is found', () => {
  assert.equal(parseComps({ content: [{ type: 'text', text: 'none found' }] }), null);
});
test('buildResearchRequest enables web search and describes the item', () => {
  const body = buildResearchRequest({ name: 'Tin robot', maker: 'Yonezawa', year: '1960s' });
  assert.equal(body.tools[0].name, 'web_search');
  assert.equal(body.tools[0].type, 'web_search_20250305');
  assert.equal(body.tools[0].max_uses, 5);
  assert.equal(body.max_tokens, 3500); // room for the estimate and About text
  assert.match(body.messages[0].content, /Tin robot/);
  assert.match(body.messages[0].content, /Yonezawa/);
});

test('parseComps reads JSON split across several text blocks (web search citations)', () => {
  const full = JSON.stringify({ comps: [{ price: 80, type: 'sold', url: 'https://x', title: 'Tin robot, works' }], summary: 'One sold result found.' });
  const cut = full.indexOf('robot') + 2;
  const resp = { content: [{ type: 'text', text: full.slice(0, cut) }, { type: 'web_search_tool_result' }, { type: 'text', text: full.slice(cut) }] };
  const r = parseComps(resp);
  assert.ok(r, 'should parse');
  assert.equal(r.comps[0].title, 'Tin robot, works');
});
test('parseComps drops prices that are not in US dollars', () => {
  const r = parseComps({ content: [{ type: 'text', text: JSON.stringify({ comps: [
    { price: 15000, currency: 'JPY', type: 'sold', url: 'https://jp' },
    { price: 90, currency: 'USD', type: 'sold', url: 'https://us' },
    { price: 70, type: 'sold', url: 'https://nocurrency' },
  ] }) }] });
  assert.deepEqual(r.comps.map((c) => c.price), [90, 70]);
});
