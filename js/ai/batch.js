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
export async function runBatch(queue, { identify, priceFor, save, fresh, onProgress = () => {}, shouldStop = () => false }) {
  const out = { saved: 0, review: 0, skipped: 0, stopped: null };
  for (let n = 0; n < queue.length; n++) {
    if (shouldStop()) return { ...out, stopped: 'stopped' };
    const toy = queue[n];
    const progress = (stage) => onProgress({ index: n + 1, total: queue.length, stage, toy });
    // Save onto the toy as it is NOW (someone may have named or edited it meanwhile); skip if it's no longer a draft.
    const commit = async (make) => {
      const cur = fresh ? await fresh(toy.id) : toy;
      if (!cur || cur.status !== 'draft') {
        out.skipped++;
        return false;
      }
      await save(make(cur));
      return true;
    };
    const identified = (cur, cand) => {
      const done = applyCandidate(cur, cand);
      delete done.tableCands;
      return done;
    };
    let cands = toy.tableCands;
    try {
      if (!cands) {
        progress('look');
        const id = await identify(toy);
        if (id.declined) return { ...out, stopped: 'budget' };
        cands = id.cands;
      }
      if (!cands.length) {
        if (await commit((c) => markReview(c, 'unreadable', []))) out.review++;
        continue;
      }
      if (!shouldAutoPrice(cands[0])) {
        if (await commit((c) => markReview(c, 'unsure', cands))) out.review++;
        continue;
      }
      progress('price');
      const found = await priceFor(toy, cands[0]);
      if (found.declined) {
        if (await commit((c) => identified(c, cands[0]))) out.saved++;
        return { ...out, stopped: 'budget' };
      }
      progress('save');
      if (await commit((c) => applyFindings(identified(c, cands[0]), found))) out.saved++;
    } catch (e) {
      if (isKeyProblem(e)) return { ...out, stopped: 'nokey' };
      if (isOffline(e)) return { ...out, stopped: 'offline' };
      try {
        if (await commit((c) => markReview(c, 'error', cands || []))) out.review++; // keep any guesses already paid for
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
export async function runRecheck(list, { priceFor, save, fresh, onProgress = () => {}, shouldStop = () => false }) {
  const out = { saved: 0, review: 0, failed: 0, skipped: 0, stopped: null };
  for (let n = 0; n < list.length; n++) {
    if (shouldStop()) return { ...out, stopped: 'stopped' };
    const toy = list[n];
    try {
      onProgress({ index: n + 1, total: list.length, stage: 'price', toy });
      const found = await priceFor(toy, candOf(toy));
      if (found.declined) return { ...out, stopped: 'budget' };
      onProgress({ index: n + 1, total: list.length, stage: 'save', toy });
      // Re-read the toy so a sale or edit made during a long run is never overwritten.
      const cur = fresh ? await fresh(toy.id) : toy;
      if (!cur || !recheckEligible([cur]).length) {
        out.skipped++;
        continue;
      }
      await save(applyFindings(cur, found));
      out.saved++;
    } catch (e) {
      if (isKeyProblem(e)) return { ...out, stopped: 'nokey' };
      if (isOffline(e)) return { ...out, stopped: 'offline' };
      out.failed++;
    }
  }
  return out;
}
