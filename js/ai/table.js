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
At most 2 candidates per item, best first. Never guess a year or maker you can't see evidence for; leave it empty.
Use IDENTIFICATION NEEDED when you can't tell. Small items in a group photo are rarely certain: be honest.`;

export function buildTableRequest(image, hint) {
  return {
    model: RATES.model,
    max_tokens: 12000,
    system: SYSTEM,
    messages: [{ role: 'user', content: [
      { type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.base64 } },
      { type: 'text', text: `List every item in this photo.${hint ? ` Family notes: ${hint}` : ''}` },
    ] }],
  };
}

// Pull out each complete {...} toy object after "toys":[ — used when the answer was cut off.
function salvageToys(text) {
  const start = text.indexOf('"toys"');
  if (start < 0) return null;
  const open = text.indexOf('[', start);
  if (open < 0) return null;
  const toys = [];
  let depth = 0, from = -1, inStr = false, esc = false;
  for (let i = open + 1; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') { if (depth++ === 0) from = i; }
    else if (ch === '}' && --depth === 0) {
      try { toys.push(JSON.parse(text.slice(from, i + 1))); } catch { /* skip a broken one */ }
    } else if (ch === ']' && depth === 0) break;
  }
  return toys;
}

export function parseTable(resp) {
  const text = responseText(resp);
  let data = extractJson(text);
  if (!data || !Array.isArray(data.toys)) {
    const toys = salvageToys(text);
    data = toys?.length ? { toys } : null;
  }
  if (!data) return null;
  return {
    toys: data.toys.slice(0, MAX_TABLE_TOYS).map((t) => ({
      spot: String(t?.spot || '').trim(),
      candidates: normalizeCandidates(t?.candidates),
    })),
  };
}
