// One photo of several toys: the AI lists each toy, where it is in the photo, and up to 3 guesses.
import { RATES } from './pricing.js';
import { extractJson, responseText } from './claude.js';
import { normalizeCandidates } from './identify.js';

export const MAX_TABLE_TOYS = 40;

const SYSTEM = `You catalog vintage toys, comics and collectibles from ONE photo showing several items, for a family
cataloging an inherited collection. Reply with JSON only, in this shape:
{"toys":[{"spot":"","candidates":[{"name":"","maker":"","year":"","line":"","variant":"","confidence":"VERY HIGH|HIGH|MODERATE|LOW|IDENTIFICATION NEEDED","clues":"","reproductionRisk":"none seen|possible|likely"}]}]}
Rules: one entry per separate item, in reading order (top left to bottom right), at most ${MAX_TABLE_TOYS}.
"spot" is a short note a child could use to find it in the photo, e.g. "top left, red tin robot".
At most 3 candidates per item, best first. Never guess a year or maker you can't see evidence for; leave it empty.
Use IDENTIFICATION NEEDED when you can't tell. Small items in a group photo are rarely certain: be honest.`;

export function buildTableRequest(image, hint) {
  return {
    model: RATES.model,
    max_tokens: 6000,
    system: SYSTEM,
    messages: [{ role: 'user', content: [
      { type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.base64 } },
      { type: 'text', text: `List every item in this photo.${hint ? ` Family notes: ${hint}` : ''}` },
    ] }],
  };
}

export function parseTable(resp) {
  const data = extractJson(responseText(resp));
  if (!data || !Array.isArray(data.toys)) return null;
  return {
    toys: data.toys.slice(0, MAX_TABLE_TOYS).map((t) => ({
      spot: String(t?.spot || '').trim(),
      candidates: normalizeCandidates(t?.candidates),
    })),
  };
}
