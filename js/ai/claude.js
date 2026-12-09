// Direct browser calls to Anthropic's Messages API with the family's key.
const URL_MESSAGES = 'https://api.anthropic.com/v1/messages';

export async function callClaude(key, body) {
  let res;
  try {
    res = await fetch(URL_MESSAGES, {
      method: 'POST',
      headers: {
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify(body),
    });
  } catch (e) {
    const err = new Error('Could not reach the AI service. Check your connection.');
    err.status = 0;
    err.sent = true; // the request may have reached the server
    throw err;
  }
  if (!res.ok) {
    let detail = '';
    try {
      detail = (await res.json())?.error?.message || '';
    } catch {}
    const msg = res.status === 401 || res.status === 403 ? 'Check your AI key in Settings.' : `AI service error (${res.status}). ${detail}`.trim();
    const err = new Error(msg);
    err.status = res.status;
    err.sent = !(res.status === 401 || res.status === 403);
    throw err;
  }
  return res.json();
}

// All text blocks of a Messages API response, joined with nothing in between:
// with web search, one answer is split into several blocks around citations.
export const responseText = (resp) => (resp?.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');

// First balanced {...} in the text, parsed; null if none parses.
export function extractJson(text) {
  if (!text) return null;
  for (let start = text.indexOf('{'); start !== -1; start = text.indexOf('{', start + 1)) {
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
      } else if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}' && --depth === 0) {
        try {
          return JSON.parse(text.slice(start, i + 1));
        } catch {
          break;
        }
      }
    }
  }
  return null;
}
