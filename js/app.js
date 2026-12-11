import { BRAND } from './config.js';
import { progressBar, driveProgress } from './ui/progress.js';
import { sortItems, multipleIds, statsFor, shareText, qty, shownEstimate } from './vault.js';
import { icon as phIcon, tile } from './ui/icons.js';
import * as dbx from './dropbox.js';
import * as store from './store.js';
import { loadAiSettings, saveAiSettings, loadLedger, saveLedger } from './ai/settings.js';
import { findOut, mountResultCard, priceFor } from './ui/addflow.js';
import { applyFindings } from './ai/flow.js';
import { screenBatch, screenRun, screenRecheck, setRecheckList, isRunning, aboutDollars } from './ui/batchui.js';
import { batchQueue, estimateBatch, recheckEligible, candOf, PER_RECHECK } from './ai/batch.js';

const $app = document.getElementById('app');
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const money = (n) => (n == null || isNaN(n) ? '—' : '$' + Math.round(n).toLocaleString('en-US'));
const range = (v) => (!v.count ? 'Needs price' : v.low === v.high ? money(v.low) : `${money(v.low)}–${money(v.high).slice(1)}`);
const CONDITIONS = ['Mint', 'Near Mint', 'Excellent', 'Very Good', 'Good', 'Fair', 'Poor', 'Parts Only'];
const RARITY = ['Common', 'Uncommon', 'Rare', 'Grail'];

// ---------- icons ----------
const ICON_MAP = { home: 'house', vault: 'vault', scan: 'scan', market: 'trend-up', stats: 'chart-bar', share: 'share-network', copy: 'copy', sell: 'tag', back: 'caret-left', toy: 'robot', search: 'magnifying-glass', gear: 'gear' };
const icon = (name, size = 24) => phIcon(ICON_MAP[name] || name, size);

// ---------- toast ----------
let toastTimer;
function toast(msg) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

// ---------- layout ----------
function nav(active) {
  const tab = (route, name, label) =>
    `<a href="#/${route}" class="tab ${active === route ? 'on' : ''}">${icon(name)}<span>${label}</span></a>`;
  return `<nav class="tabs" aria-label="Main">
    ${tab('home', 'home', 'Home')}${tab('vault', 'vault', 'Vault')}
    <a href="#/scan" class="scan-btn" aria-label="Scan">${icon('scan', 28, 2.2)}</a>
    ${tab('stats', 'stats', 'Stats')}${tab('sell', 'sell', 'Sell')}
  </nav>`;
}
const page = (active, body) => `<main class="screen">${body}</main>${nav(active)}`;

// Load Dropbox photos into <img data-photo>
async function hydratePhotos(root = document) {
  for (const img of root.querySelectorAll('img[data-photo]')) {
    const path = img.dataset.photo;
    img.removeAttribute('data-photo');
    dbx.tempLink(path).then((url) => (img.src = url)).catch(() => {});
  }
}

function photoBox(item, cls = 'thumb') {
  return item.photos?.length
    ? `<img class="${cls}" data-photo="${esc(item.photos[0])}" alt="${esc(item.name)}">`
    : `<div class="${cls} ph">${icon('toy', 30, 1.6)}</div>`;
}

// ---------- recommendation (plain rules, explainable) ----------
function advise(item) {
  const v = store.valuation(item);
  if (item.status === 'sold') return { action: 'SOLD', why: 'Recorded as sold.' };
  if (item.keep) return { action: 'KEEP', why: 'You marked this to keep. Value is shown, never flagged to sell.' };
  if (!v.count) return { action: 'RESEARCH', why: 'No sold prices logged yet. Tap “Check eBay sold” and add 3–5.' };
  if (v.quality === 'Thin') return { action: 'WATCH', why: `Only ${v.count} sold price${v.count > 1 ? 's' : ''}. Add more before deciding.` };
  const comps = (item.comps || []).filter((c) => c.date && (c.type === 'sold' || c.type === 'auction')).sort((a, b) => a.date.localeCompare(b.date));
  if (comps.length >= 4) {
    const half = Math.floor(comps.length / 2);
    const avg = (a) => a.reduce((s, c) => s + Number(c.price), 0) / a.length;
    const older = avg(comps.slice(0, half));
    const newer = avg(comps.slice(half));
    const change = (newer - older) / older;
    if (change > 0.1) return { action: 'HOLD', why: `Recent sales are about ${Math.round(change * 100)}% higher than earlier ones. Review in 90 days.` };
    if (change < -0.1) return { action: 'SELL SOON', why: `Recent sales are about ${Math.round(-change * 100)}% lower than earlier ones.` };
  }
  return { action: 'WATCH', why: `${v.quality} data, prices steady. Review in 90 days.` };
}
const actionColor = { KEEP: 'purple', RESEARCH: 'orange', WATCH: 'teal', HOLD: 'teal', 'SELL SOON': 'orange', SOLD: 'muted' };

// ---------- screens ----------
function screenSetup() {
  $app.innerHTML = `<main class="screen center">
    <div class="logo">${esc(BRAND.name)}</div>
    <p class="muted">${esc(BRAND.tagline)}</p>
    <div class="card"><h2>Almost ready</h2><p>The Dropbox connection is being set up. Once the app key is added, this screen becomes the sign-in.</p></div>
  </main>`;
}

function screenSignIn() {
  $app.innerHTML = `<main class="screen center">
    <div class="logo big">${esc(BRAND.name)}</div>
    <p class="muted">${esc(BRAND.tagline)}</p>
    <div class="card">
      <p>Your collection lives in your own Dropbox, in a folder only this app uses. Sign in once on each device.</p>
      <button class="btn primary" id="signin">Connect Dropbox</button>
    </div>
  </main>`;
  document.getElementById('signin').onclick = () => dbx.signIn();
}

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
async function screenHome() {
  const [items, ledger] = await Promise.all([store.loadAll(), loadLedger().catch(() => null)]);
  const t = store.totals(items);
  const limit = ledger ? ledger.cap + ledger.extra : 0;
  const chip = ledger
    ? `<a class="budget ${ledger.spent >= limit ? 'over' : ''}" href="#/settings" aria-label="AI budget this month">${phIcon('sparkle', 18, '#D9D4FF')}AI $${Math.floor(ledger.spent)} / $${Math.round(limit)}</a>`
    : '';
  const owned = items.filter((i) => i.status !== 'sold');
  const noStory = owned.filter((i) => i.legacy && !i.story).length;
  const queue = batchQueue(items);
  const queued = new Set(queue.map((i) => i.id));
  const drafts = owned.filter((i) => i.status === 'draft' && !queued.has(i.id)).length;
  const toCheck = owned.filter((i) => i.review).length;
  const recent = owned.slice(0, 6);
  const TILE = { orange: ['magnifying-glass', 'amber'], purple: ['pencil-simple', 'pink'], yellow: ['scan', 'violet'], sky: ['package', 'sky'] };
  const move = (href, kind, title, sub) =>
    `<a class="move" href="${href}">${tile(TILE[kind][0], TILE[kind][1])}<span class="grow"><b>${title}</b><small>${sub}</small></span><span class="chev">${phIcon('caret-right', 18)}</span></a>`;
  const moves = [
    queue.length ? move('#/batch', 'yellow', `Identify ${queue.length} toy${queue.length > 1 ? 's' : ''}`, `Snapped and waiting · ${aboutDollars(estimateBatch(queue))}`) : '',
    toCheck ? move('#/vault?f=review', 'orange', `Check ${toCheck} toy${toCheck > 1 ? 's' : ''}`, "The AI wasn't sure what they are") : '',
    drafts ? move('#/vault?f=draft', 'sky', 'Finish older drafts', `${drafts} item${drafts > 1 ? 's' : ''} waiting for a name`) : '',
    t.needPrice ? move('#/vault?f=needprice', 'orange', 'Log sold prices', `${t.needPrice} item${t.needPrice > 1 ? 's have' : ' has'} no price yet`) : '',
    noStory ? move('#/vault?f=legacy', 'purple', 'Add a story', `${noStory} item${noStory > 1 ? 's' : ''} from the original collection`) : '',
    !items.length ? move('#/scan', 'yellow', 'Scan your first toy', 'Tap the white Scan button below') : '',
  ].join('');
  $app.innerHTML = page(
    'home',
    `<header class="top"><div><div class="label">${esc(BRAND.name)}</div><h1>${greeting()}</h1></div><div style="display:flex;gap:8px">${chip}<a class="icon-btn" href="#/settings" aria-label="Settings">${icon('gear', 22)}</a></div></header>
    <section class="card value">
      <div class="label">VAULT VALUE</div>
      <div class="big-num">${money(t.value)}</div>
      <small class="muted">${t.owned} item${t.owned === 1 ? '' : 's'} · from the sold prices you've logged</small>
      <div class="stats">
        <div><small>Realized profit</small><b class="teal-t">${money(t.realized)}</b></div>
        <div><small>Sold</small><b>${t.sold}</b></div>
        <div><small>Need prices</small><b class="orange-t">${t.needPrice}</b></div>
      </div>
    </section>
    ${moves ? `<section><div class="label">TODAY'S MOVES</div><div class="stack">${moves}</div></section>` : ''}
    ${recent.length ? `<section><div class="label">RECENT FINDS</div><div class="hscroll">${recent
      .map((i) => `<a class="mini" href="#/item/${i.id}">${photoBox(i)}<b>${esc(i.name || 'Untitled')}</b><span class="mono">${range(store.valuation(i))}</span></a>`)
      .join('')}</div></section>` : ''}`,
  );
  hydratePhotos();
}

const SORTS = [
  ['value-desc', 'Value: high to low'],
  ['value-asc', 'Value: low to high'],
  ['oldest', 'Oldest first'],
  ['newest', 'Newest first'],
  ['recent', 'Recently added'],
  ['name', 'Name A to Z'],
];
const FILTERS = [
  ['all', 'All'],
  ['toy', 'Toys'],
  ['comic', 'Comics'],
  ['legacy', 'His collection'],
  ['needprice', 'Needs price'],
  ['review', 'Needs review'],
  ['keep', 'Keep'],
  ['draft', 'Drafts'],
  ['multi', 'Multiples'],
  ['sold', 'Sold'],
];
function applyFilter(items, f, q) {
  let out = items;
  if (f === 'sold') out = out.filter((i) => i.status === 'sold');
  else {
    out = out.filter((i) => i.status !== 'sold');
    if (f === 'toy' || f === 'comic') out = out.filter((i) => i.category === f);
    if (f === 'legacy') out = out.filter((i) => i.legacy);
    if (f === 'needprice') out = out.filter((i) => !store.valuation(i).count);
    if (f === 'keep') out = out.filter((i) => i.keep);
    if (f === 'review') out = out.filter((i) => i.review);
    if (f === 'draft') out = out.filter((i) => i.status === 'draft');
    if (f === 'multi') {
      const ids = multipleIds(items);
      out = out.filter((i) => ids.has(i.id));
    }
  }
  if (q) {
    const s = q.toLowerCase();
    out = out.filter((i) => [i.name, i.year, i.box, i.notes, i.story, i.maker].join(' ').toLowerCase().includes(s));
  }
  return out;
}

const picked = new Set(); // toys chosen in Select mode
const rechecking = new Set(); // toys with a single price check in flight
async function screenVault(params) {
  const items = await store.loadAll();
  const f = params.get('f') || 'all';
  const q = params.get('q') || '';
  const sk = SORTS.some(([k]) => k === params.get('s')) ? params.get('s') : 'value-desc';
  const list = sortItems(applyFilter(items, f, q), sk);
  const sel = params.get('sel') === '1';
  if (!sel) picked.clear();
  else for (const id of [...picked]) if (!list.some((i) => i.id === id)) picked.delete(id); // only what's on screen counts
  const href = (ff, ss = sk, ssel = sel) => `#/vault?f=${ff}&s=${ss}${q ? '&q=' + encodeURIComponent(q) : ''}${ssel ? '&sel=1' : ''}`;
  const eligible = new Set(recheckEligible(list).map((i) => i.id));
  $app.innerHTML = page(
    'vault',
    `<header class="top"><h1 class="display">The Vault</h1><span class="vault-actions"><span class="mono muted">${items.filter((i) => i.status !== 'sold').length} items</span><a class="chip" href="${href(f, sk, !sel)}">${sel ? 'Cancel' : 'Select'}</a></span></header>
    <label class="search">${icon('search', 18)}<span class="sr">Search the vault</span><input id="q" value="${esc(q)}" placeholder="Search name, year, box…"></label>
    <div class="chips" role="group" aria-label="Filter">${FILTERS.map(([k, l]) => `<a class="chip ${f === k ? 'on' : ''} ${k === 'legacy' ? 'legacy' : ''}" href="${href(k)}">${l}</a>`).join('')}</div>
    ${f === 'draft' && batchQueue(items).length ? `<a class="move" href="#/batch">${tile('sparkle', 'violet')}<span class="grow"><b>Identify all ${batchQueue(items).length}</b><small>${aboutDollars(estimateBatch(batchQueue(items)))}</small></span></a>` : ''}
    ${sel ? `<div class="selrow"><button type="button" class="btn ghost" id="selall">Select all ${eligible.size}</button><small class="muted">Owned toys with a name. Drafts and sold toys can't be checked.</small></div>` : ''}
    <label class="sortbar"><span>Sort</span><select id="sort" aria-label="Sort the vault">${SORTS.map(([k, l]) => `<option value="${k}" ${k === sk ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    ${list.length ? `<div class="grid">${list
      .map((i) => {
        const v = store.valuation(i);
        const tag = sel ? 'div' : 'a';
        const can = sel && eligible.has(i.id);
        return `<${tag} class="toycard r-${(i.rarity || 'common').toLowerCase()} ${sel ? (can ? 'pickable' : 'dim') : ''} ${picked.has(i.id) ? 'picked' : ''}" ${sel ? (can ? `data-pick="${i.id}" role="checkbox" tabindex="0" aria-checked="${picked.has(i.id)}"` : '') : `href="#/item/${i.id}"`}>${photoBox(i)}${can ? '<span class="tick" aria-hidden="true"></span>' : ''}
          ${i.legacy ? '<span class="his" aria-label="From his collection">HIS</span>' : ''}
          ${i.review ? '<span class="rev" aria-label="Needs review">?</span>' : ''}
          ${qty(i) > 1 ? `<span class="qty" aria-label="${qty(i)} of these">×${qty(i)}</span>` : ''}
          <b>${esc(i.name || 'Untitled')}</b>
          <span class="row"><small>${esc(i.year || '')}</small>${i.rarity ? `<span class="rar ${i.rarity.toLowerCase()}">${esc(i.rarity.toUpperCase())}</span>` : ''}</span>
          <span class="mono ${v.count ? '' : shownEstimate(i) ? 'est' : 'needs'}">${i.status === 'sold' ? 'Sold ' + money(i.sale?.price) : !v.count && shownEstimate(i) ? `est. ${money(shownEstimate(i).low)}–${money(shownEstimate(i).high).slice(1)}` : range(v)}${i.status !== 'sold' && (v.count || shownEstimate(i)) && qty(i) > 1 ? ' each' : ''}</span></${tag}>`;
      })
      .join('')}</div>` : `<div class="card empty"><p>${items.length ? 'Nothing matches this filter.' : 'The vault is empty. Tap the yellow Scan button to add your first toy.'}</p></div>`}`,
  );
  const qEl = document.getElementById('q');
  qEl.addEventListener('change', () => (location.hash = `#/vault?f=${f}&s=${sk}&q=${encodeURIComponent(qEl.value)}${sel ? '&sel=1' : ''}`));
  document.getElementById('sort').onchange = (e) => (location.hash = href(f, e.target.value));
  if (sel) {
    const bar = document.createElement('div');
    bar.className = 'selbar';
    document.querySelector('.screen').append(bar);
    const paintBar = () => {
      const n = [...picked].filter((id) => items.some((i) => i.id === id)).length;
      bar.innerHTML = `<b>${n} selected</b><button type="button" class="btn ai" id="go" ${n ? '' : 'disabled'}>Check prices again${n ? ` · ${aboutDollars(n * PER_RECHECK)}` : ''}</button>`;
      document.getElementById('go').onclick = () => {
        setRecheckList([...picked]);
        picked.clear();
        location.hash = '#/recheck';
      };
      const all = [...eligible].every((id) => picked.has(id));
      const sa = document.getElementById('selall');
      if (sa) sa.textContent = all && eligible.size ? 'Clear all' : `Select all ${eligible.size}`;
    };
    const toggle = (card) => {
      const id = card.dataset.pick;
      picked.has(id) ? picked.delete(id) : picked.add(id);
      card.classList.toggle('picked', picked.has(id));
      card.setAttribute('aria-checked', String(picked.has(id)));
      paintBar();
    };
    document.querySelectorAll('[data-pick]').forEach((c) => {
      c.onclick = () => toggle(c);
      c.onkeydown = (e) => (e.key === ' ' || e.key === 'Enter') && (e.preventDefault(), toggle(c));
    });
    document.getElementById('selall').onclick = () => {
      const all = [...eligible].every((id) => picked.has(id));
      eligible.forEach((id) => (all ? picked.delete(id) : picked.add(id)));
      document.querySelectorAll('[data-pick]').forEach((c) => {
        c.classList.toggle('picked', picked.has(c.dataset.pick));
        c.setAttribute('aria-checked', String(picked.has(c.dataset.pick)));
      });
      paintBar();
    };
    paintBar();
  }
  hydratePhotos();
}

// ---- Scan / add ----
const steps = (n) => `<ol class="steps" aria-label="Step ${n} of 3">${['Snap', 'Find out', 'Save'].map((t, i) => `<li class="${i + 1 < n ? 'done' : i + 1 === n ? 'now' : ''}"><span>${i + 1}</span>${t}</li>`).join('')}</ol>`;
const SHOTS = ['Front', 'Back', 'Stamp (if any)'];
function screenScanOne() {
  const shots = [];
  $app.innerHTML = page(
    'scan',
    `<header class="top"><h1 class="display">Scan</h1>
      <div class="seg" role="group" aria-label="Scan mode"><a href="#/scan?mode=one" class="on">One toy</a><a href="#/scan?mode=batch">Batch</a></div></header>
    <div id="flow"></div>`,
  );
  const flow = document.getElementById('flow');
  const stepSnap = () => {
    const next = SHOTS[Math.min(shots.length, SHOTS.length - 1)];
    flow.innerHTML = `${steps(1)}
      <label class="capture"><input id="cam" type="file" accept="image/*" capture="environment">
        ${icon('scan', 40)}<b>${shots.length ? 'Take another photo' : 'Take a photo'}</b><small>${shots.length < SHOTS.length ? `Next: ${next}` : 'Add more angles if you like'}</small></label>
      <div class="shot-chips">${SHOTS.map((t, i) => `<span class="${i < shots.length ? 'done' : i === shots.length ? 'next' : ''}">${i < shots.length ? '✓ ' : ''}${t}</span>`).join('')}</div>
      <div class="previews">${shots.map((f) => `<img src="${URL.createObjectURL(f)}" alt="Your photo">`).join('')}</div>
      <label class="btn ghost file-btn"><input id="gal" type="file" accept="image/*" multiple>Choose from gallery</label>
      <button type="button" class="btn primary big" id="next" ${shots.length ? '' : 'disabled'}>Next</button>`;
    const add = (files) => {
      shots.push(...files);
      stepSnap();
    };
    document.getElementById('cam').onchange = (e) => add([...e.target.files]);
    document.getElementById('gal').onchange = (e) => add([...e.target.files]);
    document.getElementById('next').onclick = stepFind;
  };
  const stepFind = () => {
    flow.innerHTML = `${steps(2)}
      <div class="previews">${shots.map((f) => `<img src="${URL.createObjectURL(f)}" alt="Your photo">`).join('')}</div>
      <button type="button" class="btn ai big" id="find">Find out what it is <span class="cost">~18¢</span></button>
      ${progressBar()}<p class="muted center-text" id="status">The AI looks at your photos, then checks what it sells for.</p>
      <details class="card"><summary>I know what it is (free)</summary>
        <form id="manual" class="form"><label>Name<input name="name" required placeholder="e.g. Tin wind-up robot"></label>
        <label class="check"><input type="checkbox" name="legacy" checked> From his collection</label>
        <button class="btn primary">Save to the vault</button></form></details>
      <button type="button" class="link" id="back">Back to photos</button>`;
    document.getElementById('back').onclick = stepSnap;
    const findBtn = document.getElementById('find');
    let draft = null;
    let draftP = null; // one in-flight save, shared by every caller
    const saveDraft = () => {
      draftP ??= (async () => {
        const d = { id: store.newId(), createdAt: new Date().toISOString(), name: 'New find', category: 'toy', legacy: true, status: 'draft', comps: [] };
        await store.addPhotos(d, shots);
        draft = await store.save(d);
        return draft;
      })().catch((err) => {
        draftP = null;
        throw err;
      });
      return draftP;
    };
    let manualBusy = false;
    document.getElementById('manual').onsubmit = async (e) => {
      e.preventDefault();
      if (manualBusy) return;
      manualBusy = true;
      const btn = e.target.querySelector('button');
      btn.disabled = true;
      findBtn.disabled = true;
      const fd = new FormData(e.target);
      try {
        const d = await saveDraft();
        const saved = await store.save({ ...d, name: fd.get('name').trim(), legacy: fd.get('legacy') === 'on', status: 'owned' });
        toast('Added to the vault');
        location.hash = `#/item/${saved.id}`;
      } catch (err) {
        console.error(err);
        toast('Could not save. Check your connection and try again.');
        manualBusy = false;
        btn.disabled = false;
        findBtn.disabled = false;
      }
    };
    const status = document.getElementById('status');
    findBtn.onclick = async () => {
      if (findBtn.disabled) return;
      findBtn.disabled = true;
      document.querySelector('#manual button').disabled = true;
      const pb = driveProgress(flow);
      status.textContent = '';
      pb.stage('save');
      try {
        const d = await saveDraft();
        const result = await findOut(d, { onStep: (s) => pb.stage(s) });
        if (result) pb.done('Got it!');
        else pb.hide();
        if (!result) {
          findBtn.disabled = false;
          document.querySelector('#manual button').disabled = false;
          status.textContent = 'Not looked up. Your photos are saved as a draft in the Vault.';
          return;
        }
        stepSave(d, result);
      } catch (err) {
        console.error(err);
        pb.hide();
        toast(err.message || 'Something went wrong. Try again.');
        findBtn.disabled = false;
        document.querySelector('#manual button').disabled = false;
        status.textContent = draft ? 'Your photos are saved as a draft. Tap to try again.' : 'Tap to try again.';
      }
    };
  };
  const stepSave = (d, result) => {
    flow.innerHTML = `${steps(3)}<div id="card"></div>`;
    mountResultCard(document.getElementById('card'), d, result, {
      photoUrl: shots[0] ? URL.createObjectURL(shots[0]) : '',
      onError: (e) => toast(e.message || 'Something went wrong. Try again.'),
      onSaved: (saved) => {
        flow.innerHTML = `${steps(4)}<div class="card done-card"><div class="label">SAVED TO THE VAULT</div><h3>${esc(saved.name)}</h3>
          <a class="btn primary big" href="#/scan?mode=one&t=${Date.now()}">Scan the next toy</a>
          <a class="btn ghost" href="#/item/${saved.id}">See its page</a></div>`;
      },
    });
  };
  stepSnap();
}

function screenScan(params) {
  if ((params.get('mode') || 'one') === 'one') return screenScanOne();
  return screenBatch({ app: $app, page, params, toast }); // 'batch' (old 'group' links land here too)
}
// ---- Item detail ----
async function screenItem(id, params = new URLSearchParams()) {
  await store.loadAll();
  const item = store.find(id);
  if (!item) {
    $app.innerHTML = page('vault', '<div class="card empty"><p>That item was not found.</p><a class="btn" href="#/vault">Back to the vault</a></div>');
    return;
  }
  const v = store.valuation(item);
  const a = advise(item);
  // A toy marked '?' because the AI errored (not unsure) can try again, unless it came from a shared table photo.
  const retryable = item.review?.reason === 'error' && !item.spot;
  const canRecheck = recheckEligible([item]).length > 0;
  const est = shownEstimate(item);
  const hist = [...(item.priceHistory || [])].reverse();
  const ebay = `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(item.name || '')}&LH_Sold=1&LH_Complete=1`;
  const bars = [1, 2, 3, 4, 5].map((n) => `<span class="${n <= ({ None: 0, Thin: 2, Fair: 3, Good: 5 }[v.quality] || 0) ? 'on' : ''}"></span>`).join('');
  $app.innerHTML = `<main class="screen item">
    <div class="gallery">${item.photos?.length ? item.photos.map((p) => `<img data-photo="${esc(p)}" alt="${esc(item.name)}">`).join('') : `<div class="ph">${icon('toy', 60, 1.2)}</div>`}
      <a class="icon-btn float" href="#/vault" aria-label="Back to vault">${icon('back', 20, 2.2)}</a></div>
    <div class="pad">
      <div class="badges">${item.rarity ? `<span class="rar ${item.rarity.toLowerCase()}">${esc(item.rarity.toUpperCase())}</span>` : ''}${item.legacy ? '<span class="tag legacy">FROM HIS COLLECTION</span>' : ''}${item.status === 'draft' ? '<span class="tag">DRAFT</span>' : ''}</div>
      <h1>${item.review ? '<span class="rev inline" aria-label="Needs review">?</span> ' : ''}${esc(item.name || 'Untitled')}${qty(item) > 1 ? ` <span class="qty inline">×${qty(item)}</span>` : ''}</h1>
      <p class="muted">${[item.year, item.maker, item.variant, item.condition && item.condition + ' (your call)', item.box].filter(Boolean).map(esc).join(' · ')}</p>
      ${item.spot ? `<p class="muted">In the table photo: ${esc(item.spot)}</p>` : ''}
      ${item.review ? `<section class="card review-card"><div class="label">CHECK THIS ONE</div>
        <p class="muted">${item.review.cands?.length ? "The AI wasn't sure. Is it one of these?" : "The AI couldn't tell what this is. Type its name below."}</p>
        <div id="review-out"></div></section>` : ''}
      ${item.about ? `<section class="card about"><div class="label">ABOUT THIS TOY</div><p>${esc(item.about)}</p></section>` : ''}
      ${item.story ? `<p class="story">“${esc(item.story)}”</p>` : ''}

      <section class="card">
        ${v.count ? `<div class="row"><div><div class="label">LIKELY PRICE</div><div class="big-num">${money(v.likely)}</div></div>
          <div class="right"><small class="muted">Range</small><div class="mono b">${range(v)}</div></div></div>
          <div class="stats"><div><small>Quick sale</small><b class="mono">${money(v.quickSale)}</b></div><div><small>Patient buyer</small><b class="mono">${money(v.premium)}</b></div></div>` :
          `<div class="label">VALUE</div><p>No sold prices yet. Check eBay's sold listings and log 3–5 that match your item.</p>`}
        <div class="quality"><span class="bars">${bars}</span> Data quality: ${v.quality} · ${v.count} sold price${v.count === 1 ? '' : 's'} (last 12 months)</div>
      </section>
      ${est ? `<section class="card est-box"><div class="label">ESTIMATE · NOT COUNTED</div><b class="mono">${money(est.low)}–${money(est.high).slice(1)}</b>${est.why ? `<small class="muted">${esc(est.why)}</small>` : ''}<small class="muted">The AI's best guess when no sold prices turned up. It never adds to your Vault value.</small></section>` : ''}
      ${hist.length ? `<section><div class="label">PRICE CHECKS</div><div class="hist">${hist.map((h, n) => { const prev = hist[n + 1]; const dir = !prev ? '' : h.likely > prev.likely ? '<span class="up" aria-label="up">▲</span>' : h.likely < prev.likely ? '<span class="down" aria-label="down">▼</span>' : ''; return `<div class="hrow"><small class="muted">${esc(h.date)}</small><b class="mono">${money(h.likely)}</b>${dir}<small class="muted">${h.count} sold</small></div>`; }).join('')}</div></section>` : ''}

      <section>
        <div class="label">PRICES YOU LOGGED</div>
        <div class="comps">${(item.comps || []).map((c, n) => `<div class="comp"><b class="mono">${money(c.price)}</b><small>${esc(c.type.toUpperCase())}${c.date ? ' · ' + esc(c.date) : ''}${c.site ? ' · ' + esc(c.site) : ''}</small>${c.note ? `<small>${esc(c.note)}</small>` : ''}${c.url ? `<a class="src" href="${esc(c.url)}" target="_blank" rel="noopener">source</a>` : ''}<button class="x" data-del-comp="${n}" aria-label="Remove this price">×</button></div>`).join('') || '<small class="muted">None yet.</small>'}</div>
        <div class="two"><a class="btn outline" href="${ebay}" target="_blank" rel="noopener">Check eBay sold</a><a class="btn outline" href="https://www.google.com/search?q=${encodeURIComponent('site:worthpoint.com ' + (item.name || ''))}" target="_blank" rel="noopener">Check WorthPoint</a></div>
        <button class="btn ghost" id="addcomp">+ Add a price</button>
        <form id="compform" class="form" hidden>
          <div class="two"><label>Price ($)<input name="price" type="number" step="0.01" min="0" required inputmode="decimal"></label>
          <label>Type<select name="type"><option value="sold">Sold</option><option value="auction">Auction result</option><option value="asking">Asking (not counted)</option></select></label></div>
          <div class="two"><label>Date<input name="date" type="date" value="${new Date().toISOString().slice(0, 10)}"></label><label>Note<input name="note" placeholder="eBay, loose, no box"></label></div>
          <button class="btn primary">Save price</button>
        </form>
      </section>

      <section class="card ai-card" ${item.review && !retryable ? 'hidden' : ''}><div class="label">${retryable ? 'OR TRY THE AI AGAIN' : 'AI'}</div>
        ${canRecheck ? `<button type="button" class="btn ai" id="ai-recheck">Check prices again <span class="cost">~15¢</span></button>` : ''}
        <button type="button" class="btn ${canRecheck ? 'ghost' : 'ai'}" id="ai-find" ${(item.review && !retryable) || item.aiId ? 'hidden' : ''}>Find out what it is <span class="cost">~18¢</span></button>
        <div id="ai-status">${progressBar()}</div>
        <div id="ai-out"></div>
</section>

      <section class="card share-box form" id="sharebox" hidden><div class="label">SHARE THIS TOY</div>
        <label>Asking price ($, leave blank for none)<input id="asking" type="number" min="0" step="1" inputmode="decimal" value="${v.count ? v.premium : ''}"></label>
        <button type="button" class="btn primary big" id="doshare">${icon('share', 20)} Share</button>
        <button type="button" class="link" id="copytext">Copy the text instead</button>
        <small class="muted">Sends the first photo and a short write-up by text, email or any app on your phone. Your price notes stay private.</small>
      </section>

      <section class="advice"><span class="act ${actionColor[a.action]}">${a.action}</span><p>${esc(a.why)}</p></section>

      <details class="card"><summary>Edit details</summary>
        <form id="editform" class="form">
          <label>Name<input name="name" value="${esc(item.name)}"></label>
          <div class="two"><label>Year or era<input name="year" value="${esc(item.year)}"></label><label>Maker<input name="maker" value="${esc(item.maker)}"></label></div>
          <div class="two"><label>Condition<select name="condition"><option value="">—</option>${CONDITIONS.map((c) => `<option ${item.condition === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
          <label>Rarity<select name="rarity"><option value="">—</option>${RARITY.map((r) => `<option ${item.rarity === r ? 'selected' : ''}>${r}</option>`).join('')}</select></label></div>
          <div class="two"><label>Category<select name="category">${['toy', 'comic', 'other'].map((c) => `<option value="${c}" ${item.category === c ? 'selected' : ''}>${c[0].toUpperCase() + c.slice(1)}</option>`).join('')}</select></label>
          <label>Attic box<input name="box" value="${esc(item.box)}"></label></div>
          <label>How many do we have?<input name="qty" type="number" min="1" step="1" inputmode="numeric" value="${qty(item)}"></label>
          <label>What it cost ($, 0 if inherited)<input name="cost" type="number" step="0.01" min="0" value="${esc(item.cost ?? '')}"></label>
          <label class="check"><input type="checkbox" name="legacy" ${item.legacy ? 'checked' : ''}> From his collection</label>
          <label>Story or notes<textarea name="story" rows="3">${esc(item.story)}</textarea></label>
          <label class="btn ghost file-btn"><input id="morephotos" type="file" accept="image/*" multiple>Add more photos</label>
          <button class="btn primary">Save changes</button>
        </form>
      </details>

      <details class="card" id="soldbox"><summary>${item.status === 'sold' ? 'Sale details' : 'Mark as sold'}</summary>
        <form id="soldform" class="form">
          <div class="two"><label>Sold for ($)<input name="price" type="number" step="0.01" min="0" required value="${esc(item.sale?.price ?? '')}"></label>
          <label>Where<input name="where" value="${esc(item.sale?.where ?? '')}" placeholder="eBay"></label></div>
          <div class="two"><label>Fees ($)<input name="fees" type="number" step="0.01" min="0" value="${esc(item.sale?.fees ?? '')}"></label>
          <label>Shipping ($)<input name="ship" type="number" step="0.01" min="0" value="${esc(item.sale?.ship ?? '')}"></label></div>
          <label>Date<input name="date" type="date" value="${esc(item.sale?.date ?? new Date().toISOString().slice(0, 10))}"></label>
          <button class="btn primary">${item.status === 'sold' ? 'Update sale' : 'Record sale'}</button>
        </form>
      </details>
      <div class="danger"><button class="link" id="del">Delete this item</button></div>
    </div>
    <div class="actionbar">
      <button class="btn keep ${item.keep ? 'on' : ''}" id="keep" aria-pressed="${!!item.keep}">${item.keep ? 'Keeping' : 'Keep'}</button>
      <button class="btn ghost" id="listing">${icon('share', 18)} Share</button>
      <button class="btn primary" id="soldjump">${item.status === 'sold' ? 'Sold' : 'Mark sold'}</button>
    </div>
  </main>`;
  hydratePhotos();

  const persist = async (msg) => {
    try {
      await store.save(item);
      toast(msg);
      screenItem(id);
    } catch {
      toast('Could not save. Check your connection.');
    }
  };
  const num = (v) => (v === '' || v == null ? null : Number(v));
  document.getElementById('addcomp').onclick = () => (document.getElementById('compform').hidden = false);
  document.getElementById('compform').onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    item.comps = item.comps || [];
    item.comps.push({ price: num(fd.get('price')), type: fd.get('type'), date: fd.get('date'), note: fd.get('note').trim(), added: new Date().toISOString() });
    persist('Price saved');
  };
  document.querySelectorAll('[data-del-comp]').forEach((b) =>
    (b.onclick = () => {
      const [gone] = item.comps.splice(Number(b.dataset.delComp), 1);
      if (gone?.url) item.removedUrls = [...(item.removedUrls || []), gone.url]; // don't bring it back on a re-check
      persist('Price removed');
    }),
  );
  document.getElementById('editform').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    for (const k of ['name', 'year', 'maker', 'condition', 'rarity', 'category', 'box', 'story']) item[k] = (fd.get(k) || '').trim();
    item.cost = num(fd.get('cost'));
    item.qty = qty({ qty: fd.get('qty') });
    item.legacy = fd.get('legacy') === 'on';
    if (item.status === 'draft' && item.name && !/^Draft \d+ of \d+$/.test(item.name)) item.status = 'owned';
    const more = [...document.getElementById('morephotos').files];
    if (more.length) {
      toast('Uploading photos…');
      if (item.photos?.some((p) => p.includes('/group-'))) item.photos = item.photos.filter((p) => !p.includes('/group-')).concat(item.photos.filter((p) => p.includes('/group-')));
      await store.addPhotos(item, more);
    }
    persist('Saved');
  };
  document.getElementById('soldform').onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const price = num(fd.get('price')) || 0;
    const fees = num(fd.get('fees')) || 0;
    const ship = num(fd.get('ship')) || 0;
    item.sale = { price, fees, ship, net: price - fees - ship, where: fd.get('where').trim(), date: fd.get('date') };
    item.status = 'sold';
    persist(`Sale recorded · net ${money(item.sale.net)}`);
  };
  document.getElementById('soldjump').onclick = () => {
    const d = document.getElementById('soldbox');
    d.open = true;
    d.scrollIntoView({ behavior: 'smooth' });
  };
  // ---- AI: check prices again ----
  const recheckBtn = document.getElementById('ai-recheck');
  if (recheckBtn && rechecking.has(id)) {
    recheckBtn.disabled = true;
    recheckBtn.textContent = 'Checking prices…';
  }
  if (recheckBtn)
    recheckBtn.onclick = async () => {
      if (recheckBtn.disabled || rechecking.has(id)) return;
      if (isRunning()) return toast('A run is going. Check this toy when it finishes.');
      rechecking.add(id);
      recheckBtn.disabled = true;
      const pb = driveProgress(document.getElementById('ai-status'));
      pb.stage('price');
      try {
        const found = await priceFor(item, candOf(item));
        if (found.declined) {
          pb.hide();
          recheckBtn.disabled = false;
          return;
        }
        const cur = (await store.fetchOne(id)) || item; // save onto the latest copy
        const before = (cur.comps || []).length;
        const updated = applyFindings(cur, found);
        await store.save(updated);
        const added = updated.comps.length - before;
        pb.done('Done');
        toast(added ? `${cur.name}: added ${added} new price${added > 1 ? 's' : ''}` : `${cur.name}: no new prices found`);
        if (location.hash.startsWith(`#/item/${id}`)) screenItem(id);
      } catch (e) {
        console.error(e);
        pb.hide();
        recheckBtn.disabled = false;
        toast(e.message || 'Something went wrong. Try again.');
      } finally {
        rechecking.delete(id);
      }
    };
  // ---- AI: find out what it is ----
  const findBtn = document.getElementById('ai-find');
  const aiStatus = document.getElementById('ai-status');
  findBtn.onclick = async () => {
    if (!item.photos?.length) return toast('Add a photo first (Edit details › Add more photos).');
    findBtn.disabled = true;
    const pb = driveProgress(aiStatus);
    try {
      const result = await findOut(item, { onStep: (st) => pb.stage(st) });
      pb.hide();
      findBtn.disabled = false;
      if (!result) return;
      findBtn.hidden = true;
      const firstPhoto = document.querySelector('.gallery img');
      mountResultCard(document.getElementById('ai-out'), item, result, {
        photoUrl: firstPhoto?.src || '',
        onError: (e) => toast(e.message || 'Something went wrong. Try again.'),
        onSaved: () => { toast('Saved'); screenItem(id); },
      });
    } catch (e) {
      console.error(e);
      toast(e.message || 'Something went wrong. Try again.');
      pb.hide();
      findBtn.disabled = false;
    }
  };
  if (item.review) {
    const firstPhoto = document.querySelector('.gallery img');
    mountResultCard(document.getElementById('review-out'), item, { cands: item.review.cands || [], pick: 0, found: null, declinedPrice: false }, {
      photoUrl: firstPhoto?.src || '',
      onError: (e) => toast(e.message || 'Something went wrong. Try again.'),
      onSaved: () => { toast('Saved'); screenItem(id); },
    });
  }
  if (params.get('ai') === 'find' && !item.review) {
    history.replaceState(null, '', `#/item/${item.id}`);
    findBtn.click();
  }


  document.getElementById('keep').onclick = () => {
    item.keep = !item.keep;
    persist(item.keep ? 'Marked Keep' : 'Keep removed');
  };
  let shareFile = null;
  let photoP = null; // one download, started when the sheet opens
  document.getElementById('listing').onclick = () => {
    const box = document.getElementById('sharebox');
    box.hidden = false;
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (photoP || !item.photos?.[0]) return;
    const btn = document.getElementById('doshare');
    const label = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = 'Getting the photo…';
    photoP = (async () => {
      try {
        const blob = await (await dbx.download(item.photos[0])).blob();
        shareFile = new File([blob], `${(item.name || 'toy').replace(/[^\w-]+/g, '-').slice(0, 40)}.jpg`, { type: 'image/jpeg' });
      } catch { /* share text only */ }
      btn.disabled = false;
      btn.innerHTML = label;
    })();
  };
  const copyText = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      toast('Copied. Paste it into a text, email or listing.');
    } catch {
      prompt('Copy this listing:', text);
    }
  };
  const askingText = () => shareText(item, document.getElementById('asking').value);
  document.getElementById('copytext').onclick = () => copyText(askingText());
  document.getElementById('doshare').onclick = async () => {
    const text = askingText();
    if (!navigator.share) return copyText(text);
    try {
      if (shareFile && navigator.canShare?.({ files: [shareFile] })) await navigator.share({ title: item.name, text, files: [shareFile] });
      else await navigator.share({ title: item.name, text });
    } catch (e) {
      if (e.name !== 'AbortError') copyText(text);
    }
  };
  document.getElementById('del').onclick = async () => {
    if (!confirm(`Delete “${item.name}”? Its data file is removed from Dropbox. Photos stay in the photos folder.`)) return;
    try {
      await dbx.remove(`/items/${item.id}.json`);
      await store.loadAll(true);
      toast('Deleted');
      location.hash = '#/vault';
    } catch {
      toast('Could not delete.');
    }
  };
}

async function screenSell() {
  const items = await store.loadAll();
  const sold = items.filter((i) => i.status === 'sold').sort((a, b) => (b.sale?.date || '').localeCompare(a.sale?.date || ''));
  const candidates = items.filter((i) => i.status !== 'sold' && !i.keep && ['SELL SOON', 'WATCH', 'HOLD'].includes(advise(i).action));
  const t = store.totals(items);
  const revenue = sold.reduce((s, i) => s + (i.sale?.price || 0), 0);
  $app.innerHTML = page(
    'sell',
    `<header class="top"><h1 class="display">Sell</h1></header>
    <section class="card"><div class="stats">
      <div><small>Revenue</small><b class="mono">${money(revenue)}</b></div>
      <div><small>Realized profit</small><b class="mono teal-t">${money(t.realized)}</b></div>
      <div><small>Items sold</small><b class="mono">${sold.length}</b></div></div></section>
    <section><div class="label">PRICED, NOT MARKED KEEP</div><div class="stack">${candidates.map((i) => { const a = advise(i); const v = store.valuation(i); return `<a class="move" href="#/item/${i.id}"><span class="act sm ${actionColor[a.action]}">${a.action}</span><span class="grow"><b>${esc(i.name)}</b><small>Likely ${money(v.likely)}</small></span><span class="chev">›</span></a>`; }).join('') || '<small class="muted">Items appear here once they have sold prices logged and aren’t marked Keep.</small>'}</div></section>
    <section><div class="label">SALES LOG</div><div class="stack">${sold.map((i) => { const profit = (i.sale?.net || 0) - (Number(i.cost) || 0); return `<a class="move" href="#/item/${i.id}"><span class="grow"><b>${esc(i.name)}</b><small>${esc(i.sale?.date || '')} · ${esc(i.sale?.where || '')}</small></span><span class="right"><b class="mono">${money(i.sale?.price)}</b><small class="${profit >= 0 ? 'teal-t' : 'red-t'}">${profit >= 0 ? '+' : ''}${money(profit)}</small></span></a>`; }).join('') || '<small class="muted">No sales yet.</small>'}</div></section>`,
  );
}

async function screenStats() {
  const [items, ledger] = await Promise.all([store.loadAll(), loadLedger().catch(() => null)]);
  const st = statsFor(items);
  const tileBox = (href, label, value, sub = '', cls = '') =>
    `<a class="stat ${cls}" href="${href}"><small>${label}</small><b class="mono">${value}</b>${sub ? `<span class="muted">${sub}</span>` : ''}</a>`;
  const maxDec = Math.max(1, ...st.decades.map((d) => d.value));
  const limit = ledger ? ledger.cap + ledger.extra : 0;
  $app.innerHTML = page(
    'stats',
    `<header class="top"><h1 class="display">Stats</h1></header>
    <div class="stat-grid">
      ${tileBox('#/vault?f=all&s=value-desc', 'Vault value', money(st.value), 'from sold prices', 'wide mint')}
      ${tileBox('#/vault?f=all&s=recent', 'Toys owned', st.owned, st.pieces !== st.owned ? `${st.pieces} pieces counting multiples` : '')}
      ${tileBox('#/vault?f=legacy', 'His collection', st.legacy, '', 'pink')}
      ${tileBox('#/vault?f=needprice', 'Need a price', st.needPrice, '', 'amber')}
      ${tileBox('#/vault?f=needprice', 'Estimates', st.estimates.count ? `${money(st.estimates.low)}–${money(st.estimates.high).slice(1)}` : '—', `${st.estimates.count} toy${st.estimates.count === 1 ? '' : 's'} · not counted`)}
      ${tileBox('#/vault?f=review', 'Needs review', st.review, "the AI wasn't sure", 'amber')}
      ${tileBox('#/vault?f=draft', 'Drafts', st.drafts, 'waiting to be identified', 'sky')}
      ${tileBox('#/vault?f=multi', 'Multiples', st.multiples, 'toys we have more than one of')}
      ${tileBox('#/sell', 'Sold', st.sold, `${money(st.received)} received`)}
      ${tileBox('#/sell', 'Profit', money(st.realized), 'after fees and cost', 'mint')}
      ${ledger ? tileBox('#/settings', 'AI this month', `$${ledger.spent.toFixed(2)}`, `of $${Math.round(limit)}`, 'violet') : ''}
    </div>
    <section><div class="label">MOST VALUABLE</div><div class="stack">${st.top3.map((i, n) => `<a class="move" href="#/item/${i.id}"><span class="rank mono">${n + 1}</span><span class="grow"><b>${esc(i.name || 'Untitled')}</b><small>${esc(i.year || '')}${qty(i) > 1 ? ` · ×${qty(i)}` : ''}</small></span><b class="mono">${money(store.valuation(i).likely * qty(i))}</b></a>`).join('') || '<small class="muted">Toys show up here once they have sold prices.</small>'}</div></section>
    <section><div class="label">VALUE BY DECADE</div><div class="decades">${st.decades.map((d) => `<a class="dec" href="#/vault?f=all&s=oldest"><span class="mono">${d.decade}s</span><span class="bar"><i style="width:${Math.max(4, Math.round((d.value / maxDec) * 100))}%"></i></span><b class="mono">${money(d.value)}</b></a>`).join('') || '<small class="muted">Add years and prices to see this.</small>'}</div></section>`,
  );
}

async function screenSettings() {
  let who = '';
  try {
    const acc = await dbx.account();
    who = acc.email;
  } catch {}
  const [ai, ledger] = await Promise.all([loadAiSettings().catch(() => ({ key: null })), loadLedger().catch(() => null)]);
  $app.innerHTML = page(
    '',
    `<header class="top"><a class="icon-btn" href="#/home" aria-label="Back">${icon('back', 20, 2.2)}</a><h1 class="display">Settings</h1><span></span></header>
    <section class="card"><div class="label">DROPBOX</div><p>Connected${who ? ' as ' + esc(who) : ''}. Your collection is in <b>Dropbox/Apps/</b> under this app's folder.</p>
      <button class="btn ghost" id="signout">Disconnect this device</button></section>
    ${aiCard(ai, ledger)}
    <section class="card"><div class="label">LINK ANOTHER DEVICE</div><p>Connect a phone or a family member's device to this same collection without signing in to Dropbox on it. You'll get a QR code to scan; it works once.</p>
      <button class="btn primary" id="link">Show a link QR code</button></section>
    <section class="card"><div class="label">EXPORT</div><p>Download everything as a file you can open anywhere.</p>
      <div class="two"><button class="btn ghost" id="json">JSON backup</button><button class="btn ghost" id="csv">Spreadsheet (CSV)</button></div></section>
    <section class="card"><div class="label">ABOUT</div><p>${esc(BRAND.name)} · beta</p></section>`,
  );
  const dl = (blob, name) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
  };
  const stamp = new Date().toISOString().slice(0, 10);
  document.getElementById('json').onclick = async () => dl(await store.exportAll(), `attic-backup-${stamp}.json`);
  document.getElementById('csv').onclick = async () => dl(new Blob([store.toCsv(await store.loadAll(true))], { type: 'text/csv' }), `attic-${stamp}.csv`);
  document.getElementById('link').onclick = () => dbx.startLink();
  wireAiCard(ai, ledger);
  document.getElementById('signout').onclick = () => {
    if (confirm('Disconnect Dropbox on this device? Your data stays in Dropbox.')) {
      dbx.signOut();
      route();
    }
  };
}

// ---- Link another device ----
function screenLinkQR({ code, verifier }) {
  const url = `${location.origin}${location.pathname}#/link?c=${encodeURIComponent(code)}&v=${encodeURIComponent(verifier)}`;
  const qr = window.qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const svg = qr.createSvgTag({ cellSize: 6, margin: 4, scalable: true });
  $app.innerHTML = `<main class="screen center">
    <div class="logo">LINK A DEVICE</div>
    <div class="card qr-card">
      <div class="qr">${svg}</div>
      <p><b>On the phone:</b> open the camera, point it at this code, and tap the link that appears.</p>
      <p class="muted">Works once. Scan it within a few minutes; if it expires, make a new one from Settings.</p>
      <p class="muted" id="countdown"></p>
    </div>
    <a class="btn" href="#/settings">Done</a>
  </main>`;
  const until = Date.now() + 5 * 60 * 1000;
  const tick = () => {
    const el = document.getElementById('countdown');
    if (!el) return;
    const s = Math.max(0, Math.round((until - Date.now()) / 1000));
    el.textContent = s ? `About ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} left` : 'This code has probably expired. Make a new one.';
    if (s) setTimeout(tick, 1000);
  };
  tick();
}

async function screenRedeem(params) {
  const code = params.get('c');
  const verifier = params.get('v');
  history.replaceState(null, '', location.pathname + '#/home');
  $app.innerHTML = `<main class="screen center"><div class="logo big">${esc(BRAND.name)}</div><p class="muted">Linking this device…</p></main>`;
  try {
    await dbx.redeemLink(code, verifier);
    toast('This device is linked to the collection');
  } catch (e) {
    toast(e.message);
  }
  route();
}

// ---------- AI settings card ----------
const maskKey = (k) => (k ? `${k.slice(0, 7)}…${k.slice(-4)}` : 'Not set');
function resetLabel(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 1).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
function aiCard(ai, ledger) {
  if (!ledger) return `<section class="card"><div class="label">AI</div><p>Couldn't load AI settings from Dropbox.</p></section>`;
  const limit = ledger.cap + ledger.extra;
  const pct = Math.min(100, Math.round((ledger.spent / limit) * 100));
  return `<section class="card"><div class="label">AI</div>
    <p>Key: <b class="mono">${esc(maskKey(ai.key))}</b>. It's stored in your Dropbox app folder, never on GitHub.</p>
    <form id="aikey" class="form"><label>Anthropic API key<input name="key" type="password" autocomplete="off" placeholder="sk-ant-…"></label>
      <button class="btn ghost">Save key</button></form>
    <div class="meter"><span style="width:${pct}%"></span></div>
    <p class="muted">${money2(ledger.spent)} of ${money(limit)} used this month${ledger.extra ? ` (cap ${money(ledger.cap)} + ${money(ledger.extra)} extra)` : ''} · resets ${resetLabel(ledger.month)}</p>
    <form id="aicap" class="form"><label>Monthly cap ($)<input name="cap" type="number" min="1" step="1" value="${ledger.cap}" inputmode="numeric"></label>
      <button class="btn ghost">Save cap</button></form>
  </section>`;
}
const money2 = (n) => '$' + (n || 0).toFixed(2);
function wireAiCard(ai, ledger) {
  const keyForm = document.getElementById('aikey');
  if (keyForm)
    keyForm.onsubmit = async (e) => {
      e.preventDefault();
      const key = new FormData(keyForm).get('key').trim();
      if (!key) return toast('Paste the key first.');
      try {
        await saveAiSettings({ key });
        toast('AI key saved');
        screenSettings();
      } catch {
        toast('Could not save the key.');
      }
    };
  const capForm = document.getElementById('aicap');
  if (capForm)
    capForm.onsubmit = async (e) => {
      e.preventDefault();
      const cap = Math.max(1, Math.round(Number(new FormData(capForm).get('cap')) || 25));
      try {
        await saveLedger({ ...(await loadLedger()), cap });
        toast(`Monthly cap set to ${money(cap)}`);
        screenSettings();
      } catch {
        toast('Could not save the cap.');
      }
    };
}

// ---------- router ----------
async function route() {
  if (!dbx.isConfigured()) return screenSetup();
  const [path, qs] = (location.hash.slice(1) || '/home').split('?');
  const params = new URLSearchParams(qs || '');
  if (path === '/link' && params.get('c')) return screenRedeem(params);
  if (!dbx.isSignedIn()) return screenSignIn();
  const parts = path.split('/').filter(Boolean);
  try {
    if (parts[0] === 'vault') await screenVault(params);
    else if (parts[0] === 'scan') await screenScan(params);
    else if (parts[0] === 'batch') await screenRun({ app: $app, page, params, toast });
    else if (parts[0] === 'recheck') await screenRecheck({ app: $app, page, params, toast });
    else if (parts[0] === 'item') await screenItem(parts[1], params);
    else if (parts[0] === 'sell') await screenSell();
    else if (parts[0] === 'stats' || parts[0] === 'market') await screenStats();
    else if (parts[0] === 'settings') await screenSettings();
    else await screenHome();
  } catch (err) {
    console.error(err);
    $app.innerHTML = page('', `<div class="card"><h2>Couldn't reach Dropbox</h2><p>${esc(err.message)}</p><button class="btn primary" onclick="location.reload()">Try again</button></div>`);
  }
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', route);
(async () => {
  try {
    const r = await dbx.handleRedirect();
    if (r?.link) return screenLinkQR(r.link);
  } catch (e) {
    toast(e.message);
  }
  route();
})();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
