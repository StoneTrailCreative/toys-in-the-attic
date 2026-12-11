// The family's three-step flow: photos are in, then "Find out what it is"
// (AI identify, then AI prices when it's sure enough), then one result card to save.
import { progressBar, driveProgress } from './progress.js';
import { guardedAiCall } from './sheets.js';
import { callClaude } from '../ai/claude.js';
import { buildIdentifyRequest, parseIdentify } from '../ai/identify.js';
import { buildResearchRequest, parseComps } from '../ai/research.js';
import { photoForAi } from '../ai/images.js';
import { shouldAutoPrice, keepComps, applyCandidate, previewRange } from '../ai/flow.js';
import * as store from '../store.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const dollars = (n) => '$' + Math.round(n).toLocaleString('en-US');
const BAR = { 'VERY HIGH': 5, HIGH: 4, MODERATE: 3, LOW: 2, 'IDENTIFICATION NEEDED': 1 };

// Returns { cands } or { declined: true }.
export async function identify(item) {
  const images = await Promise.all((item.photos || []).slice(0, 4).map((p) => photoForAi(p)));
  const resp = await guardedAiCall('identify', item.name, (key) => callClaude(key, buildIdentifyRequest(images, item.story || '')));
  if (!resp) return { declined: true };
  return { cands: parseIdentify(resp)?.candidates || [] };
}

// Returns { comps, summary } or { declined: true }.
export async function priceFor(item, cand) {
  const probe = applyCandidate(item, cand);
  const resp = await guardedAiCall('research', probe.name, (key) => callClaude(key, buildResearchRequest(probe)));
  if (!resp) return { declined: true };
  return parseComps(resp) || { comps: [], summary: '' };
}

// Step 2. Returns null if the family declined the cap sheet at identify.
export async function findOut(item, { onStep = () => {} } = {}) {
  onStep('look');
  const id = await identify(item);
  if (id.declined) return null;
  const result = { cands: id.cands, pick: 0, found: null, declinedPrice: false };
  if (id.cands.length && shouldAutoPrice(id.cands[0])) {
    onStep('price');
    const f = await priceFor(item, id.cands[0]);
    if (f.declined) result.declinedPrice = true;
    else result.found = f;
  }
  return result;
}

// Step 3: one card to check and save. Errors surface through onError (e.g. offline).
export function mountResultCard(el, item, result, { onSaved, onError, photoUrl }) {
  const state = { ...result, showAlts: !result.cands.length || !shouldAutoPrice(result.cands[0]), busy: '' };

  const priceBlock = () => {
    if (state.busy) return progressBar(esc(state.busy));
    if (state.found) {
      const r = previewRange(state.found.comps.filter((c) => c.match !== 'different'));
      return r.count
        ? `<div class="price-line"><span class="label">SELLS FOR ABOUT</span><b class="mono">${r.low === r.high ? dollars(r.low) : `${dollars(r.low)}–${dollars(r.high).slice(1)}`}</b><small class="muted">from ${r.count} sold price${r.count > 1 ? 's' : ''}</small></div>`
        : `<p class="muted">No sold prices found yet. You can still save it.</p>`;
    }
    if (state.declinedPrice) return `<p class="muted">Prices weren't looked up (AI budget). You can save it and price it later.</p>`;
    return `<p class="muted">Not sure enough to look up prices yet. Pick the right one below or type the name.</p>`;
  };

  const render = () => {
    const c = state.cands[state.pick];
    const bars = c ? [1, 2, 3, 4, 5].map((n) => `<span class="${n <= BAR[c.confidence] ? 'on' : ''}"></span>`).join('') : '';
    const canSave = !!c && !state.busy;
    const primary = !c ? '' : state.found || state.declinedPrice
      ? `<button type="button" class="btn mint big" data-yes ${canSave ? '' : 'disabled'}>Yes, that's it</button>`
      : `<button type="button" class="btn ai big" data-price ${state.busy ? 'disabled' : ''}>Yes, find its price <span class="cost">~15¢</span></button>`;
    el.innerHTML = `<div class="result">
      <div class="result-top">${photoUrl ? `<img class="result-photo" src="${esc(photoUrl)}" alt="">` : ''}
        <div>${c ? `<div class="label">${state.pick === 0 && !c.typed ? 'BEST GUESS' : 'YOUR PICK'}</div><h3>${esc(c.name || 'Unknown')}</h3>
          <p class="muted">${[c.maker, c.year, c.line, c.variant].filter(Boolean).map(esc).join(' · ')}</p>
          ${c.typed ? '' : `<div class="conf"><span class="bars">${bars}</span> ${esc(c.confidence)}</div>`}`
          : `<div class="label">HMM</div><h3>We couldn't tell what this is</h3><p class="muted">Type the name below and we'll find its price.</p>`}</div></div>
      ${c ? priceBlock() : ''}
      ${primary}
      ${c ? `<button type="button" class="btn ghost" data-notquite ${state.busy ? 'disabled' : ''}>${state.showAlts ? 'Hide other guesses' : 'Not quite'}</button>` : ''}
      ${state.showAlts || !c ? `<div class="alts">
        ${state.cands.map((x, i) => (i === state.pick ? '' : `<button type="button" class="alt" data-i="${i}" ${state.busy ? 'disabled' : ''}>${esc(x.name)}<small>${esc(x.confidence || '')}</small></button>`)).join('')}
        <form class="typename"><input name="n" placeholder="Type the name, e.g. tin wind-up robot" aria-label="Type the toy's name" ${state.busy ? 'disabled' : ''}><button class="btn primary" ${state.busy ? 'disabled' : ''}>Find</button></form>
      </div>` : ''}
      ${c && !state.busy && !state.found && !state.declinedPrice ? `<button type="button" class="link" data-saveonly>Save without a price</button>` : ''}
      <label class="his-toggle"><input type="checkbox" data-his ${item.legacy !== false ? 'checked' : ''}> From his collection</label>
      <details class="story-box"><summary>Add a story</summary><textarea data-story rows="2" placeholder="Where it came from, a memory…">${esc(item.story || '')}</textarea></details>
    </div>`;
    wire();
  };

  const repriceFor = async (cand) => {
    if (state.busy) return;
    state.busy = 'Checking what it sells for…';
    state.found = null;
    state.declinedPrice = false;
    render();
    driveProgress(el).stage('price');
    try {
      const f = await priceFor(item, cand);
      if (state.cands[state.pick] !== cand) return; // a newer pick replaced this one
      if (f.declined) state.declinedPrice = true;
      else state.found = f;
    } catch (e) {
      onError(e);
    } finally {
      state.busy = '';
      render();
    }
  };

  const save = async (withPrices) => {
    if (state.busy) return;
    const c = state.cands[state.pick];
    let updated = applyCandidate(item, c);
    updated.legacy = el.querySelector('[data-his]').checked;
    const story = el.querySelector('[data-story]').value.trim();
    if (story) updated.story = story;
    if (withPrices && state.found) updated.comps = [...(item.comps || []), ...keepComps(state.found.comps)];
    state.busy = 'Saving…';
    render();
    driveProgress(el).stage('saving');
    try {
      updated = await store.save(updated);
      onSaved(updated);
    } catch (e) {
      state.busy = '';
      render();
      onError(e);
    }
  };

  const wire = () => {
    el.querySelector('[data-yes]')?.addEventListener('click', () => save(true));
    el.querySelector('[data-saveonly]')?.addEventListener('click', () => save(false));
    el.querySelector('[data-price]')?.addEventListener('click', () => repriceFor(state.cands[state.pick]));
    el.querySelector('[data-notquite]')?.addEventListener('click', () => {
      state.showAlts = !state.showAlts;
      render();
    });
    el.querySelectorAll('.alt[data-i]').forEach((b) =>
      b.addEventListener('click', () => {
        state.pick = Number(b.dataset.i);
        state.showAlts = false;
        repriceFor(state.cands[state.pick]);
      }),
    );
    el.querySelector('.typename')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = new FormData(e.target).get('n').trim();
      if (!name) return;
      state.cands = [{ name, confidence: 'TYPED BY FAMILY', typed: true }, ...state.cands];
      state.pick = 0;
      state.showAlts = false;
      repriceFor(state.cands[0]);
    });
  };

  render();
}
