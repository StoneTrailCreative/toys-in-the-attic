// The budget gate every AI call goes through: key check, cap check (with the
// go-over prompt), the call itself, then recording what it cost and any $10 flags.
import { ESTIMATE, costFromUsage } from './pricing.js';
import { checkBudget, allowExtra, recordCharge } from './budget.js';

export function makeGuard({ loadSettings, loadLedger, saveLedger, askOverCap, showFlag }) {
  return async function guardedAiCall(kind, label, run) {
    const { key } = await loadSettings();
    if (!key) throw Object.assign(new Error('Add your AI key in Settings first.'), { status: 0, sent: false, code: 'nokey' });

    const estimate = ESTIMATE[kind];
    let ledger = await loadLedger();
    let allowed = false;
    while (!checkBudget(ledger, estimate).ok) {
      const extra = await askOverCap({ ledger, estimate, label });
      if (extra == null || !(extra > 0)) return null;
      ledger = allowExtra(ledger, extra);
      allowed = true;
    }
    if (allowed) await saveLedger(ledger);

    let resp;
    let cost;
    let failure;
    try {
      resp = await run(key);
      cost = costFromUsage(resp?.usage);
    } catch (e) {
      failure = e;
      cost = e.sent === false ? 0 : estimate;
    }

    if (cost > 0) {
      const latest = await loadLedger();
      const { ledger: next, newFlags } = recordCharge({ ...latest, extra: Math.max(latest.extra || 0, ledger.extra || 0) }, cost);
      await saveLedger(next);
      newFlags.forEach((amount) => showFlag(amount, next));
    }
    if (failure) throw failure;
    return resp;
  };
}
