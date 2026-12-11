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
      site: siteOf(c.url),
      source: 'ai',
      added,
    }));
}

const siteOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

// The same listing can come back with different tracking: compare site + path (+ id-like query values).
const ID_PARAMS = ['id', 'item', 'itemid', 'itm', 'lot', 'lotid'];
export function listingKey(url) {
  try {
    const u = new URL(url);
    const keep = ID_PARAMS.filter((k) => u.searchParams.has(k)).map((k) => `${k}=${u.searchParams.get(k)}`).join('&');
    return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}${keep ? '?' + keep : ''}`.toLowerCase();
  } catch {
    return String(url || '');
  }
}

// Add researched prices without repeating a listing already logged or one the family deleted.
// Hand-logged prices are kept as they are.
export function mergeComps(existing = [], incoming = [], removed = []) {
  const seen = new Set([...existing.map((c) => c.url), ...removed].filter(Boolean).map(listingKey));
  const out = [...existing];
  for (const c of incoming) {
    if (c.url) {
      const k = listingKey(c.url);
      if (seen.has(k)) continue;
      seen.add(k);
    }
    out.push(c);
  }
  return out;
}

// Apply a price lookup's findings: new prices (deduped), the estimate and the About text.
export function applyFindings(item, found) {
  const out = { ...item, comps: mergeComps(item.comps, keepComps(found.comps), item.removedUrls) };
  if (found.estimate) out.estimate = { ...found.estimate, at: new Date().toISOString() };
  if (found.about) out.about = found.about;
  return out;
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
