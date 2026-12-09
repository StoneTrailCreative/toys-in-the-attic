import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGuard } from '../js/ai/guard.js';

function setup({ key = 'sk-ant-test', ledger = { month: '2026-12', spent: 0, cap: 25, extra: 0, flagged: [] }, answer = null } = {}) {
  const state = { ledger: { ...ledger }, saves: 0, flags: [], asked: 0 };
  const guard = makeGuard({
    loadSettings: async () => ({ key }),
    loadLedger: async () => ({ ...state.ledger }),
    saveLedger: async (l) => { state.ledger = l; state.saves++; },
    askOverCap: async () => { state.asked++; return answer; },
    showFlag: (amount) => state.flags.push(amount),
  });
  return { guard, state };
}
const usage = { input_tokens: 8500, output_tokens: 1500 }; // $0.032

test('no key: refuses before calling and records nothing', async () => {
  const { guard, state } = setup({ key: null });
  let ran = false;
  await assert.rejects(guard('identify', 'x', async () => { ran = true; }), /AI key/);
  assert.equal(ran, false);
  assert.equal(state.saves, 0);
});
test('under budget: runs with the key and records the real cost', async () => {
  const { guard, state } = setup();
  let gotKey;
  const resp = await guard('identify', 'x', async (k) => { gotKey = k; return { usage }; });
  assert.equal(gotKey, 'sk-ant-test');
  assert.deepEqual(resp, { usage });
  assert.ok(Math.abs(state.ledger.spent - 0.032) < 1e-9);
});
test('over cap and the user declines: no call, nothing recorded', async () => {
  const { guard, state } = setup({ ledger: { month: '2026-12', spent: 24.99, cap: 25, extra: 0, flagged: [10, 20] }, answer: null });
  let ran = false;
  const r = await guard('research', 'Tin robot', async () => { ran = true; });
  assert.equal(r, null);
  assert.equal(ran, false);
  assert.equal(state.saves, 0);
  assert.equal(state.asked, 1);
});
test('over cap and the user allows $10 more: extra is saved and the call runs', async () => {
  const { guard, state } = setup({ ledger: { month: '2026-12', spent: 24.99, cap: 25, extra: 0, flagged: [10, 20] }, answer: 10 });
  await guard('research', 'Tin robot', async () => ({ usage }));
  assert.equal(state.ledger.extra, 10);
  assert.ok(Math.abs(state.ledger.spent - 25.022) < 1e-9);
});
test('a bad key (401) records no charge', async () => {
  const { guard, state } = setup();
  const err = Object.assign(new Error('Check your AI key in Settings.'), { status: 401, sent: false });
  await assert.rejects(guard('identify', 'x', async () => { throw err; }), /AI key/);
  assert.equal(state.ledger.spent, 0);
});
test('a failure after sending records the estimate', async () => {
  const { guard, state } = setup();
  const err = Object.assign(new Error('Could not reach'), { status: 0, sent: true });
  await assert.rejects(guard('research', 'x', async () => { throw err; }));
  assert.ok(Math.abs(state.ledger.spent - 0.25) < 1e-9);
});
test('crossing $10 shows the flag once', async () => {
  const { guard, state } = setup({ ledger: { month: '2026-12', spent: 9.99, cap: 25, extra: 0, flagged: [] } });
  await guard('identify', 'x', async () => ({ usage }));
  assert.deepEqual(state.flags, [10]);
  assert.deepEqual(state.ledger.flagged, [10]);
});
