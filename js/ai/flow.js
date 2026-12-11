// Rules for the three-step "add a toy" flow.
import { valuation } from '../store.js';

const SURE_ENOUGH = ['VERY HIGH', 'HIGH', 'MODERATE'];

// Only spend on price research when the AI is reasonably sure what the toy is.
export const shouldAutoPrice = (cand) => SURE_ENOUGH.includes(cand?.confidence);

// Which researched prices to keep when the family taps "Yes, that's it".
export function keepComps(comps = []) {
  const added = new Date().toISOString();
  return comps
    .filter((c) => c.match !== 'different')
    .map((c) => ({
      price: c.price,
      type: c.type,
      date: c.date || null,
      note: [c.title, c.match === 'close' ? 'close match' : ''].filter(Boolean).join(' · '),
      url: c.url,
      source: 'ai',
      added,
    }));
}

export function applyCandidate(item, cand) {
  const out = { ...item, name: cand.name || item.name };
  if (cand.maker) out.maker = cand.maker;
  if (cand.year) out.year = cand.year;
  if (cand.line || cand.variant) out.variant = [cand.line, cand.variant].filter(Boolean).join(', ');
  out.aiId = { at: new Date().toISOString(), confidence: cand.confidence, clues: cand.clues || '' };
  delete out.review; // the family confirmed it
  if (out.status === 'draft') out.status = 'owned';
  return out;
}

// The price range a set of comps would give, using the vault's own math.
export function previewRange(comps = []) {
  const v = valuation({ comps });
  return v.count ? { count: v.count, low: v.low, high: v.high } : { count: 0 };
}
