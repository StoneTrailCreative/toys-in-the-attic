// AI prices used to track spending. Update here if Anthropic's rates change.
export const RATES = { model: 'claude-sonnet-5-5', inPerM: 2, outPerM: 10, perSearch: 0.01 };

// What a call is assumed to cost before it runs (used for the cap check).
export const ESTIMATE = { identify: 0.05, research: 0.25, table: 0.15 };

export function costFromUsage(usage = {}) {
  const input = usage.input_tokens || 0;
  const output = usage.output_tokens || 0;
  const searches = usage.server_tool_use?.web_search_requests || 0;
  return (input * RATES.inPerM + output * RATES.outPerM) / 1e6 + searches * RATES.perSearch;
}

export function formatCents(dollars) {
  if (dollars < 1) return `~${Math.round(dollars * 100)}¢`;
  return `$${dollars.toFixed(2)}`;
}
