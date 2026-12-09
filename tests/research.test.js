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
  assert.equal(body.max_tokens, 2500);
  assert.match(body.messages[0].content, /Tin robot/);
  assert.match(body.messages[0].content, /Yonezawa/);
});
