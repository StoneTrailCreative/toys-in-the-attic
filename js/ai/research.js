// Search the web for what an item actually sells for.
import { RATES } from './pricing.js';
import { extractJson, responseText } from './claude.js';

const SYSTEM = `You research the resale value of vintage toys and collectibles for a family.
Use web search to find SOLD listings and AUCTION results for the exact item described. Look in this order:
eBay sold listings; Wheeljack's Lab (free 1960s–90s toy sales); Heritage Auctions; Hake's; LiveAuctioneers;
Mercari sold; Ruby Lane; WorthPoint previews; any other auction archive you find.
Reply with JSON only:
{"comps":[{"price":0,"currency":"USD","date":"YYYY-MM-DD or null","type":"sold|auction|asking","title":"","url":"","match":"exact|close|different","note":""}],"summary":"",
"estimate":{"low":0,"high":0,"why":""} or null,"about":""}
Rules: US dollar prices only. Every comp needs the source URL you actually found it at. Never invent or estimate a price. Current listings that haven't sold are "asking".
"match" compares to the family's item (variant, completeness, loose vs boxed, condition). Up to 12 comps, most recent first. "summary" is one or two plain sentences on what you found, including if results were thin.
"estimate": ONLY when you found no usable sold or auction prices for this item, give a cautious US dollar range and one
sentence on how you got it (asking prices, similar items). Otherwise null. It is shown to the family as a guess, never as a value.
"about": 2–4 plain sentences a child can read: who made it, when, and what makes it collectible or rare. No prices. Empty if unsure.`;

export function buildResearchRequest(item) {
  const details = [
    `Item: ${item.name}`,
    item.maker && `Maker: ${item.maker}`,
    item.year && `Year or era: ${item.year}`,
    item.variant && `Variant: ${item.variant}`,
    item.condition && `Condition: ${item.condition}`,
    item.story && `Family notes: ${item.story}`,
  ].filter(Boolean).join('\n');
  return {
    model: RATES.model,
    max_tokens: 3500,
    system: SYSTEM,
    tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 5 }],
    messages: [{ role: 'user', content: `Find recent sold prices for this item.\n${details}` }],
  };
}

export function parseComps(resp) {
  const data = extractJson(responseText(resp));
  if (!data || !Array.isArray(data.comps)) return null;
  const comps = data.comps
    .map((c) => ({
      price: Number(c.price),
      currency: c.currency || 'USD',
      date: /^\d{4}-\d{2}-\d{2}$/.test(c.date || '') ? c.date : null,
      type: c.type === 'sold' || c.type === 'auction' ? c.type : 'asking',
      title: String(c.title || '').trim(),
      url: String(c.url || '').trim(),
      match: ['exact', 'close', 'different'].includes(c.match) ? c.match : 'close',
      note: String(c.note || '').trim(),
    }))
    .filter((c) => c.price > 0 && /^https?:\/\//.test(c.url) && c.currency.toUpperCase() === 'USD')
    .slice(0, 12);
  return { comps, summary: String(data.summary || '').trim(), estimate: cleanEstimate(data.estimate), about: String(data.about || '').trim().slice(0, 800) };
}

function cleanEstimate(e) {
  const low = Number(e?.low);
  const high = Number(e?.high);
  if (!Number.isFinite(low) || !Number.isFinite(high) || low <= 0 || high < low || high > low * 20) return null; // too wide to help
  return { low: Math.round(low), high: Math.round(high), why: String(e.why || '').trim().slice(0, 300) };
}
