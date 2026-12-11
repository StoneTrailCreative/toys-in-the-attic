import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.location = { href: 'https://example.github.io/app/' };
const { buildTableRequest, parseTable } = await import('../js/ai/table.js');
const { batchQueue, estimateBatch, runBatch, markReview } = await import('../js/ai/batch.js');
const { applyCandidate } = await import('../js/ai/flow.js');

const resp = (text) => ({ content: [{ type: 'text', text }] });
const cand = (name, confidence = 'HIGH') => ({ name, confidence });

test('table request sends one image and asks for a list of toys', () => {
  const r = buildTableRequest({ mediaType: 'image/jpeg', base64: 'AAA' });
  assert.equal(r.messages[0].content.filter((c) => c.type === 'image').length, 1);
  assert.match(r.system, /"toys"/);
  assert.match(r.system, /spot/);
});

test('parseTable keeps spot and up to 3 guesses, caps at 40, null when unreadable', () => {
  const toys = Array.from({ length: 45 }, (_, n) => ({ spot: `spot ${n}`, candidates: [cand('a'), cand('b'), cand('c'), cand('d')] }));
  const out = parseTable(resp(JSON.stringify({ toys })));
  assert.equal(out.toys.length, 40);
  assert.equal(out.toys[0].spot, 'spot 0');
  assert.equal(out.toys[0].candidates.length, 3);
  assert.equal(parseTable(resp('no idea')), null);
  assert.deepEqual(parseTable(resp('{"toys":[]}')).toys, []);
  assert.equal(parseTable(resp('{"toys":[{"spot":"x","candidates":[{"name":"q","confidence":"WILD"}]}]}')).toys[0].candidates[0].confidence, 'IDENTIFICATION NEEDED');
});

const draft = (id, extra = {}) => ({ id, name: 'New find', status: 'draft', batch: 'b1', photos: [`/photos/${id}/01.jpg`], comps: [], ...extra });

test('batchQueue takes batch drafts, skips old group drafts, reviewed and owned toys', () => {
  const items = [draft('a'), draft('b', { review: { reason: 'unsure', cands: [] } }), { id: 'g-1', name: 'Draft 1 of 4', status: 'draft', photos: ['/photos/group-x/01.jpg'] }, draft('c', { status: 'owned' }), draft('d', { batch: undefined })];
  assert.deepEqual(batchQueue(items).map((i) => i.id), ['a', 'd']);
});

test('estimateBatch: 18c per photo toy, 15c per table toy', () => {
  assert.equal(estimateBatch([draft('a'), draft('b'), draft('t', { tableCands: [cand('x')] })]).toFixed(2), '0.51');
});

test('markReview keeps guesses and names the toy after the best guess', () => {
  const r = markReview(draft('a'), 'unsure', [cand('Tin robot', 'LOW')]);
  assert.equal(r.name, 'Tin robot');
  assert.equal(r.status, 'owned');
  assert.deepEqual(r.review, { reason: 'unsure', cands: [cand('Tin robot', 'LOW')] });
  assert.equal(markReview(draft('a'), 'unreadable', []).name, 'New find');
});

test('confirming a guess clears the review marker', () => {
  const r = applyCandidate(markReview(draft('a'), 'unsure', [cand('x', 'LOW')]), cand('Tin robot'));
  assert.equal(r.review, undefined);
});

const fakes = (over = {}) => {
  const saved = [];
  const calls = [];
  return {
    saved, calls,
    deps: {
      identify: async (t) => (calls.push(['id', t.id]), { cands: [cand('Robot ' + t.id)] }),
      priceFor: async (t) => (calls.push(['price', t.id]), { comps: [{ price: 50, type: 'sold', date: '2026-11-01', url: 'https://e.com', match: 'exact' }], summary: '' }),
      save: async (t) => (saved.push(t), t),
      onProgress: () => {},
      shouldStop: () => false,
      ...over,
    },
  };
};

test('runBatch saves sure toys with prices and marks unsure ones for review', async () => {
  const f = fakes({ identify: async (t) => ({ cands: [cand('Robot ' + t.id, t.id === 'b' ? 'LOW' : 'HIGH')] }) });
  const out = await runBatch([draft('a'), draft('b')], f.deps);
  assert.deepEqual([out.saved, out.review, out.stopped], [1, 1, null]);
  assert.equal(f.saved[0].name, 'Robot a');
  assert.equal(f.saved[0].status, 'owned');
  assert.equal(f.saved[0].comps.length, 1);
  assert.equal(f.saved[1].review.reason, 'unsure');
});

test('runBatch: table toys skip identify; unreadable goes to review', async () => {
  const f = fakes({ identify: async () => ({ cands: [] }) });
  const out = await runBatch([draft('t', { tableCands: [cand('Car')] }), draft('u')], f.deps);
  assert.deepEqual(f.calls.filter((c) => c[0] === 'id'), []);
  assert.equal(f.saved[0].name, 'Car');
  assert.equal(f.saved[0].tableCands, undefined);
  assert.equal(f.saved[1].review.reason, 'unreadable');
  assert.equal(out.review, 1);
});

test('runBatch stops on a declined cap and leaves the rest as drafts', async () => {
  const f = fakes({ identify: async (t) => (t.id === 'b' ? { declined: true } : { cands: [cand('R')] }) });
  const out = await runBatch([draft('a'), draft('b'), draft('c')], f.deps);
  assert.equal(out.stopped, 'budget');
  assert.deepEqual(f.saved.map((t) => t.id), ['a']);
});

test('runBatch: declined at pricing saves the identification, then stops', async () => {
  const f = fakes({ priceFor: async () => ({ declined: true }) });
  const out = await runBatch([draft('a'), draft('b')], f.deps);
  assert.equal(out.stopped, 'budget');
  assert.deepEqual(f.saved.map((t) => [t.id, t.name, t.comps.length]), [['a', 'Robot a', 0]]);
});

test('runBatch: offline stops with the toy left a draft; other errors mark review and continue', async () => {
  const off = Object.assign(new TypeError('Failed to fetch'), {});
  let f = fakes({ identify: async () => { throw off; } });
  let out = await runBatch([draft('a'), draft('b')], f.deps);
  assert.equal(out.stopped, 'offline');
  assert.equal(f.saved.length, 0);
  f = fakes({ identify: async (t) => { if (t.id === 'a') throw Object.assign(new Error('Bad answer'), { status: 500 }); return { cands: [cand('R')] }; } });
  out = await runBatch([draft('a'), draft('b')], f.deps);
  assert.equal(out.stopped, null);
  assert.equal(f.saved[0].review.reason, 'error');
  assert.equal(f.saved[1].name, 'R');
});

test('runBatch honours Stop between toys and reports progress', async () => {
  const seen = [];
  let stop = false;
  const f = fakes({ onProgress: (p) => { seen.push([p.index, p.total, p.stage]); if (p.index === 1 && p.stage === 'price') stop = true; }, shouldStop: () => stop });
  const out = await runBatch([draft('a'), draft('b'), draft('c')], f.deps);
  assert.equal(out.stopped, 'stopped');
  assert.deepEqual(f.saved.map((t) => t.id), ['a']);
  assert.deepEqual(seen[0], [1, 3, 'look']);
});

test('runBatch: the AI service unreachable (status 0) stops as offline', async () => {
  const f = fakes({ identify: async () => { throw Object.assign(new Error('Could not reach the AI service.'), { status: 0, sent: true }); } });
  const out = await runBatch([draft('a'), draft('b')], f.deps);
  assert.equal(out.stopped, 'offline');
  assert.equal(f.saved.length, 0);
});

test('runBatch: a missing or rejected AI key stops the run instead of marking every toy', async () => {
  for (const err of [Object.assign(new Error('Add your AI key in Settings first.'), { status: 0, sent: false, code: 'nokey' }), Object.assign(new Error('Check your AI key'), { status: 401, sent: false })]) {
    const f = fakes({ identify: async () => { throw err; } });
    const out = await runBatch([draft('a'), draft('b')], f.deps);
    assert.equal(out.stopped, 'nokey');
    assert.equal(f.saved.length, 0);
  }
});

test('runBatch: a TypeError from our own code is not "offline" — the toy is marked, guesses kept', async () => {
  const f = fakes({ onProgress: (p) => { if (p.stage === 'price') throw new TypeError("Cannot read properties of null (reading 'querySelector')"); } });
  const out = await runBatch([draft('a'), draft('b')], f.deps);
  assert.equal(out.stopped, null);
  assert.equal(f.saved[0].review.reason, 'error');
  assert.equal(f.saved[0].review.cands[0].name, 'Robot a');
});

test('runBatch: a network TypeError ("Failed to fetch") still stops as offline', async () => {
  const f = fakes({ identify: async () => { throw new TypeError('Failed to fetch'); } });
  assert.equal((await runBatch([draft('a')], f.deps)).stopped, 'offline');
});

test('runBatch: an AI error after identify keeps the paid-for guesses', async () => {
  const f = fakes({ priceFor: async () => { throw Object.assign(new Error('Overloaded'), { status: 529, sent: true }); } });
  await runBatch([draft('a')], f.deps);
  assert.equal(f.saved[0].review.reason, 'error');
  assert.equal(f.saved[0].review.cands[0].name, 'Robot a');
});

test('parseTable keeps the complete toys from a cut-off answer', () => {
  const full = JSON.stringify({ toys: [{ spot: 'a', candidates: [cand('One')] }, { spot: 'b', candidates: [cand('Two')] }, { spot: 'c', candidates: [cand('Three')] }] });
  const cut = full.slice(0, full.indexOf('Three') + 2);
  const out = parseTable(resp('```json\n' + cut));
  assert.deepEqual(out.toys.map((t) => t.spot), ['a', 'b']);
});

test('table request asks for at most 2 guesses per toy and has room for 40 toys', () => {
  const r = buildTableRequest({ mediaType: 'image/jpeg', base64: 'AAA' });
  assert.match(r.system, /At most 2 candidates/);
  assert.ok(r.max_tokens >= 12000);
});
