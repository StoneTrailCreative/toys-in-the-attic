// Monthly AI spending rules. Pure functions: the ledger is a plain object
// { month: 'YYYY-MM', spent, cap, extra, flagged: [10, 20, ...] } stored in Dropbox.

export const monthKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

export const DEFAULT_LEDGER = (now) => ({ month: monthKey(now), spent: 0, cap: 25, extra: 0, flagged: [] });

export function rollMonth(ledger, now) {
  const month = monthKey(now);
  if (ledger.month === month) return ledger;
  return { month, spent: 0, cap: ledger.cap ?? 25, extra: 0, flagged: [] };
}

export function checkBudget(ledger, estimate) {
  const limit = (ledger.cap || 0) + (ledger.extra || 0);
  const remaining = limit - (ledger.spent || 0);
  return { ok: (ledger.spent || 0) + estimate <= limit + 1e-9, remaining };
}

export const allowExtra = (ledger, amount) => ({ ...ledger, extra: (ledger.extra || 0) + amount });

export function recordCharge(ledger, cost) {
  const before = ledger.spent || 0;
  const spent = Math.round((before + cost) * 1e6) / 1e6;
  const already = ledger.flagged || [];
  const newFlags = [];
  for (let mark = 10; mark <= spent; mark += 10) {
    if (mark > before && !already.includes(mark)) newFlags.push(mark);
  }
  return { ledger: { ...ledger, spent, flagged: [...already, ...newFlags] }, newFlags };
}
