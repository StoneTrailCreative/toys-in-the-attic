// "Identify all": run the batch drafts one at a time, saving each as it finishes.
import { shouldAutoPrice, applyFindings, applyCandidate } from './flow.js';

export const PER_TOY = { photo: 0.18, table: 0.15 };

const isOldGroupDraft = (i) => /^Draft \d+ of \d+$/.test(i.name || '') && !i.batch;

// Drafts waiting to be identified: not old shared-photo group drafts, not already marked for review.
export function batchQueue(items) {
  return items.filter((i) => i.status === 'draft' && !i.review && !isOldGroupDraft(i) && (i.tableCands || i.photos?.length));
}

export const estimateBatch = (queue) => queue.reduce((s, t) => s + (t.tableCands ? PER_TOY.table : PER_TOY.photo), 0);

export function markReview(item, reason, cands = []) {
  const out = { ...item, review: { reason, cands }, status: 'owned' };
  if (cands[0]?.name) out.name = cands[0].name;
  delete out.tableCands;
  return out;
}

// Only a failed network request counts as offline; a TypeError from a bug must not stop the run.
const isOffline = (e) =>
  (e instanceof TypeError && /fetch|network|load failed/i.test(e.message)) ||
  (e?.status === 0 && e?.code !== 'nokey') ||
  (typeof navigator !== 'undefined' && navigator.onLine === false);
const isKeyProblem = (e) => e?.code === 'nokey' || e?.status === 401 || e?.status === 403;

// deps: identify(toy)→{cands}|{declined}, priceFor(toy,cand)→{comps}|{declined}, save(toy)→toy,
// onProgress({index,total,stage,toy}), shouldStop()→bool. Returns {saved, review, stopped}.
export async function runBatch(queue, { identify, priceFor, save, onProgress = () => {}, shouldStop = () => false }) {
  const out = { saved: 0, review: 0, stopped: null };
  for (let n = 0; n < queue.length; n++) {
    if (shouldStop()) return { ...out, stopped: 'stopped' };
    const toy = queue[n];
    const progress = (stage) => onProgress({ index: n + 1, total: queue.length, stage, toy });
    let cands = toy.tableCands;
    try {
      if (!cands) {
        progress('look');
        const id = await identify(toy);
        if (id.declined) return { ...out, stopped: 'budget' };
        cands = id.cands;
      }
      if (!cands.length) {
        await save(markReview(toy, 'unreadable', []));
        out.review++;
        continue;
      }
      if (!shouldAutoPrice(cands[0])) {
        await save(markReview(toy, 'unsure', cands));
        out.review++;
        continue;
      }
      progress('price');
      const found = await priceFor(toy, cands[0]);
      const done = applyCandidate(toy, cands[0]);
      delete done.tableCands;
      if (found.declined) {
        await save(done);
        out.saved++;
        return { ...out, stopped: 'budget' };
      }
      progress('save');
      await save(applyFindings(done, found));
      out.saved++;
    } catch (e) {
      if (isKeyProblem(e)) return { ...out, stopped: 'nokey' };
      if (isOffline(e)) return { ...out, stopped: 'offline' };
      try {
        await save(markReview(toy, 'error', cands || [])); // keep any guesses already paid for
        out.review++;
      } catch {
        return { ...out, stopped: 'offline' };
      }
    }
  }
  return out;
}

// ---- Check prices again, for many toys ----
export const PER_RECHECK = 0.15;

export const recheckEligible = (items) => items.filter((i) => i.status === 'owned' && (i.name || '').trim() && !i.review);

export const candOf = (i) => ({ name: i.name, maker: i.maker || '', year: i.year || '', line: '', variant: i.variant || '', confidence: 'HIGH' });

// deps: priceFor(toy,cand)→{comps,estimate,about}|{declined}, save(toy), onProgress({index,total,stage,toy}), shouldStop().
export async function runRecheck(list, { priceFor, save, onProgress = () => {}, shouldStop = () => false }) {
  const out = { saved: 0, review: 0, failed: 0, stopped: null };
  for (let n = 0; n < list.length; n++) {
    if (shouldStop()) return { ...out, stopped: 'stopped' };
    const toy = list[n];
    try {
      onProgress({ index: n + 1, total: list.length, stage: 'price', toy });
      const found = await priceFor(toy, candOf(toy));
      if (found.declined) return { ...out, stopped: 'budget' };
      onProgress({ index: n + 1, total: list.length, stage: 'save', toy });
      await save(applyFindings(toy, found));
      out.saved++;
    } catch (e) {
      if (isKeyProblem(e)) return { ...out, stopped: 'nokey' };
      if (isOffline(e)) return { ...out, stopped: 'offline' };
      out.failed++;
    }
  }
  return out;
}
