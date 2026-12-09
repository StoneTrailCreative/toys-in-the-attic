import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthKey, rollMonth, checkBudget, allowExtra, recordCharge, DEFAULT_LEDGER } from '../js/ai/budget.js';

test('monthKey uses local year and month', () => {
  assert.equal(monthKey(new Date(2026, 11, 2)), '2026-12');
  assert.equal(monthKey(new Date(2026, 0, 31)), '2026-01');
});
test('rollMonth resets spending, extra and flags in a new month but keeps the cap', () => {
  assert.deepEqual(rollMonth({ month: '2026-11', spent: 9, cap: 25, extra: 5, flagged: [] }, new Date(2026, 11, 2)),
    { month: '2026-12', spent: 0, cap: 25, extra: 0, flagged: [] });
});
test('rollMonth leaves the same month alone', () => {
  const l = { month: '2026-12', spent: 9, cap: 30, extra: 5, flagged: [] };
  assert.deepEqual(rollMonth(l, new Date(2026, 11, 20)), l);
});
test('checkBudget blocks a call that would pass cap plus extra', () => {
  assert.equal(checkBudget({ spent: 24.9, cap: 25, extra: 0 }, 0.25).ok, false);
  assert.equal(checkBudget({ spent: 24.9, cap: 25, extra: 10 }, 0.25).ok, true);
});
test('allowExtra adds to the extra allowance', () => {
  assert.equal(allowExtra({ spent: 25, cap: 25, extra: 5, flagged: [] }, 10).extra, 15);
});
test('recordCharge flags the first $10 boundary crossed', () => {
  const r = recordCharge({ spent: 9.9, flagged: [], cap: 25, extra: 0 }, 0.2);
  assert.deepEqual(r.newFlags, [10]);
  assert.ok(Math.abs(r.ledger.spent - 10.1) < 1e-9);
  assert.deepEqual(r.ledger.flagged, [10]);
});
test('recordCharge flags only boundaries not already flagged', () => {
  assert.deepEqual(recordCharge({ spent: 19.95, flagged: [10] }, 0.1).newFlags, [20]);
  assert.deepEqual(recordCharge({ spent: 9, flagged: [10] }, 2).newFlags, []);
  assert.deepEqual(recordCharge({ spent: 9, flagged: [] }, 12).newFlags, [10, 20]);
});
test('DEFAULT_LEDGER starts at zero with a $25 cap for the current month', () => {
  assert.deepEqual(DEFAULT_LEDGER(new Date(2026, 11, 9)), { month: '2026-12', spent: 0, cap: 25, extra: 0, flagged: [] });
});
