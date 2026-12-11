import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costFromUsage, formatCents, RATES, ESTIMATE } from '../js/ai/pricing.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('costFromUsage prices input and output tokens', () => {
  near(costFromUsage({ input_tokens: 8500, output_tokens: 1500 }), 0.032);
});
test('costFromUsage adds one cent per web search', () => {
  near(costFromUsage({ input_tokens: 30000, output_tokens: 2000, server_tool_use: { web_search_requests: 5 } }), 0.13);
});
test('costFromUsage of empty usage is zero', () => {
  assert.equal(costFromUsage({}), 0);
});
test('formatCents shows cents under a dollar and dollars above', () => {
  assert.equal(formatCents(0.032), '~3¢');
  assert.equal(formatCents(0.25), '~25¢');
  assert.equal(formatCents(1.2), '$1.20');
});
test('rates and estimates match the spec', () => {
  assert.deepEqual(RATES, { model: 'claude-sonnet-5-5', inPerM: 2, outPerM: 10, perSearch: 0.01 });
  assert.deepEqual(ESTIMATE, { identify: 0.05, research: 0.25, table: 0.15 });
});
