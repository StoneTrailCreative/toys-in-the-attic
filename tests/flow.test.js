import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.location = { href: 'https://example.github.io/app/' };
const { shouldAutoPrice, keepComps, applyCandidate, previewRange } = await import('../js/ai/flow.js');

test('shouldAutoPrice only for MODERATE or better', () => {
  assert.equal(shouldAutoPrice({ confidence: 'VERY HIGH' }), true);
  assert.equal(shouldAutoPrice({ confidence: 'MODERATE' }), true);
  assert.equal(shouldAutoPrice({ confidence: 'LOW' }), false);
  assert.equal(shouldAutoPrice({ confidence: 'IDENTIFICATION NEEDED' }), false);
  assert.equal(shouldAutoPrice(undefined), false);
});
test('keepComps keeps sold and auction matches, keeps asking as reference, drops different items', () => {
  const kept = keepComps([
    { price: 80, type: 'sold', match: 'exact', url: 'https://a', title: 'A', date: '2026-11-01' },
    { price: 120, type: 'asking', match: 'close', url: 'https://b', title: 'B' },
    { price: 40, type: 'auction', match: 'different', url: 'https://c', title: 'C' },
  ]);
  assert.equal(kept.length, 2);
  assert.deepEqual(kept.map((c) => c.type), ['sold', 'asking']);
  assert.equal(kept[0].source, 'ai');
  assert.equal(kept[0].url, 'https://a');
});
test('applyCandidate fills the item and promotes a draft', () => {
  const out = applyCandidate({ id: 'x', name: 'New find', status: 'draft' }, { name: 'Robot', maker: 'Yonezawa', year: '1960s', line: 'Space series', variant: 'red', confidence: 'HIGH', clues: 'stamp' });
  assert.equal(out.status, 'owned');
  assert.equal(out.name, 'Robot');
  assert.equal(out.variant, 'Space series, red');
  assert.equal(out.aiId.confidence, 'HIGH');
});
test('previewRange uses the same math as the vault', () => {
  const d = new Date().toISOString().slice(0, 10);
  const r = previewRange([92, 74, 88, 78].map((p) => ({ price: p, type: 'sold', date: d })).concat([{ price: 500, type: 'asking', date: d }]));
  assert.deepEqual([r.count, r.low, r.high], [4, 75, 90]);
  assert.equal(previewRange([]).count, 0);
});
