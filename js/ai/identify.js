// Identify a toy or collectible from photos.
import { RATES } from './pricing.js';
import { extractJson, responseText } from './claude.js';

const LEVELS = ['VERY HIGH', 'HIGH', 'MODERATE', 'LOW', 'IDENTIFICATION NEEDED'];

const SYSTEM = `You identify vintage toys, comics and collectibles from photos for a family cataloging an inherited collection.
Reply with JSON only, in this shape:
{"candidates":[{"name":"","maker":"","year":"","line":"","variant":"","confidence":"VERY HIGH|HIGH|MODERATE|LOW|IDENTIFICATION NEEDED","clues":"","reproductionRisk":"none seen|possible|likely"}]}
Rules: at most 3 candidates, best first. Never guess a year or maker you can't see evidence for; leave the field empty instead.
"clues" names the visible evidence (stamps, markings, packaging, construction). Use IDENTIFICATION NEEDED when you can't tell.`;

export function buildIdentifyRequest(images, hint) {
  const content = images.map((img) => ({ type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.base64 } }));
  content.push({ type: 'text', text: `Identify this item.${hint ? ` Family notes: ${hint}` : ''}` });
  return { model: RATES.model, max_tokens: 1500, system: SYSTEM, messages: [{ role: 'user', content }] };
}

export function parseIdentify(resp) {
  const data = extractJson(responseText(resp));
  if (!data || !Array.isArray(data.candidates)) return null;
  const candidates = normalizeCandidates(data.candidates);
  return { candidates };
}

// Clean up to 3 guesses from any AI answer into the app's shape.
export function normalizeCandidates(list) {
  return (Array.isArray(list) ? list : []).slice(0, 3).map((c) => ({
    name: String(c?.name || '').trim(),
    maker: String(c?.maker || '').trim(),
    year: String(c?.year || '').trim(),
    line: String(c?.line || '').trim(),
    variant: String(c?.variant || '').trim(),
    confidence: LEVELS.includes(c?.confidence) ? c.confidence : 'IDENTIFICATION NEEDED',
    clues: String(c?.clues || '').trim(),
    reproductionRisk: ['none seen', 'possible', 'likely'].includes(c?.reproductionRisk) ? c.reproductionRisk : 'possible',
  }));
}
