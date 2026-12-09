import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractJson } from '../js/ai/claude.js';
import { buildIdentifyRequest, parseIdentify } from '../js/ai/identify.js';

test('extractJson pulls the first JSON object out of surrounding text', () => {
  assert.deepEqual(extractJson('Here you go: {"a":1} thanks'), { a: 1 });
});
test('extractJson handles braces inside strings and nesting', () => {
  assert.deepEqual(extractJson('x {"a":{"b":"}"}} y'), { a: { b: '}' } });
});
test('extractJson returns null when there is no JSON', () => {
  assert.equal(extractJson('no json'), null);
});
test('parseIdentify maps unknown confidence to IDENTIFICATION NEEDED', () => {
  const r = parseIdentify({ content: [{ type: 'text', text: '{"candidates":[{"name":"Robot","confidence":"SORT OF"}]}' }] });
  assert.equal(r.candidates[0].confidence, 'IDENTIFICATION NEEDED');
});
test('parseIdentify keeps at most three candidates', () => {
  const c = Array.from({ length: 5 }, (_, i) => ({ name: 'T' + i, confidence: 'HIGH' }));
  const r = parseIdentify({ content: [{ type: 'text', text: JSON.stringify({ candidates: c }) }] });
  assert.equal(r.candidates.length, 3);
});
test('parseIdentify returns null when the answer has no JSON', () => {
  assert.equal(parseIdentify({ content: [{ type: 'text', text: 'sorry' }] }), null);
});
test('buildIdentifyRequest sends images first, then the instructions', () => {
  const body = buildIdentifyRequest([{ mediaType: 'image/jpeg', base64: 'AAA' }], '');
  assert.equal(body.model, 'claude-sonnet-5-5');
  assert.equal(body.max_tokens, 1500);
  assert.equal(body.messages[0].content[0].type, 'image');
  assert.equal(body.messages[0].content[0].source.data, 'AAA');
  assert.equal(body.messages[0].content.at(-1).type, 'text');
});
