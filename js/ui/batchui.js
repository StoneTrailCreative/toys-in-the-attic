// Batch cataloging screens: snap a pile (one at a time, or one table photo), then "Identify all".
import { progressBar } from './progress.js';
import { icon } from './icons.js';
import { guardedAiCall } from './sheets.js';
import { identify, priceFor } from './addflow.js';
import { callClaude } from '../ai/claude.js';
import { buildTableRequest, parseTable } from '../ai/table.js';
import { batchQueue, estimateBatch, runBatch, runRecheck, recheckEligible, PER_RECHECK } from '../ai/batch.js';
import { photoForAi } from '../ai/images.js';
import * as store from '../store.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const aboutDollars = (n) => (n < 1 ? `about ${Math.max(1, Math.round(n * 100))}¢` : `about $${n.toFixed(2)}`);
const MAX_ANGLES = 3;

const seg = () => `<header class="top"><h1 class="display">Scan</h1>
  <div class="seg" role="group" aria-label="Scan mode"><a href="#/scan?mode=one">One toy</a><a href="#/scan?mode=batch" class="on">Batch</a></div></header>`;

// Fill a progress bar to an exact percent with a label (for counts like "Toy 3 of 12").
function setBar(root, pct, text) {
  const bar = root?.querySelector('.progress');
  if (!bar) return;
  bar.hidden = false;
  const fill = bar.querySelector('i');
  fill.style.transition = 'width .5s ease-out';
  fill.style.width = `${Math.max(2, Math.min(100, pct))}%`;
  bar.setAttribute('aria-valuenow', String(Math.round(pct)));
  bar.querySelector('.progress-label').textContent = text;
}

async function keepAwake() {
  try {
    return await navigator.wakeLock?.request('screen');
  } catch {
    return null;
  }
}

const newDraft = (batch, n, extra) => ({
  id: `${batch}-${n}`,
  createdAt: new Date().toISOString(),
  name: 'New find',
  category: 'toy',
  status: 'draft',
  batch,
  comps: [],
  ...extra,
});

const waitingBanner = (n, est) =>
  n ? `<a class="move" href="#/batch">${icon('sparkle', 22)}<span class="grow"><b>${n} toy${n > 1 ? 's' : ''} waiting to be identified</b><small>Identify all · ${aboutDollars(est)}</small></span></a>` : '';

// ---- Batch start: choose a way ----
export async function screenBatch({ app, page, params, toast }) {
  const style = params.get('style');
  if (style === 'one') return screenOneAtATime({ app, page, toast });
  if (style === 'table') return screenTable({ app, page, toast });
  const queue = batchQueue(await store.loadAll());
  app.innerHTML = page(
    'scan',
    `${seg()}
    ${waitingBanner(queue.length, estimateBatch(queue))}
    <p class="muted">Photograph a pile of toys now. Identify them all in one go when you're ready.</p>
    <a class="pick-card" href="#/scan?mode=batch&style=one"><span class="pill mint">BEST</span><b>One at a time</b><small>Snap each toy (up to ${MAX_ANGLES} angles), tap Next toy, repeat.</small></a>
    <a class="pick-card" href="#/scan?mode=batch&style=table"><span class="pill sky">FASTEST</span><b>Table photo</b><small>One photo of several toys spread out. The AI finds each one (about 15¢).</small></a>`,
  );
}

// ---- One at a time ----
function screenOneAtATime({ app, page, toast }) {
  const batch = store.newId();
  let current = [];
  let n = 0; // toys handed to the upload queue
  let saved = 0;
  const failed = []; // { n, files } to retry
  let uploads = Promise.resolve();
  let o = { legacy: true, box: '' }; // box/collection choices, kept outside the DOM so leaving can still use them
  let finished = false;

  const saveToy = async (files, num, opts) => {
    const d = newDraft(batch, num, opts);
    await store.addPhotos(d, files);
    await store.save(d);
    saved++;
  };
  const queueToy = () => {
    if (!current.length) return;
    const files = current;
    const num = ++n;
    const opts = { ...o };
    current = [];
    uploads = uploads.then(() => saveToy(files, num, opts).catch((e) => {
      console.error(e);
      failed.push({ num, files, o: opts });
    })).then(draw);
  };
  const unsaved = () => current.length || saved < n;
  window.onbeforeunload = () => (unsaved() ? true : undefined);
  // Leaving for another screen: keep the photos already taken (they keep uploading), retry failures once.
  const onLeave = async () => {
    if (finished) return;
    finished = true;
    queueToy();
    await uploads;
    for (const f of failed.splice(0)) await saveToy(f.files, f.num, f.o).catch(() => failed.push(f));
    window.onbeforeunload = failed.length ? () => true : null;
    if (saved) toast(`${saved} toy${saved > 1 ? 's' : ''} saved as drafts`);
    if (failed.length) toast(`${failed.length} toy${failed.length > 1 ? 's' : ''} didn't upload. Check your connection and take them again.`);
  };
  window.addEventListener('hashchange', onLeave, { once: true });

  app.innerHTML = page(
    'scan',
    `${seg()}
    <div class="label" data-batch="${batch}">ONE AT A TIME</div>
    <div class="batch-head"><b class="toy-num" id="num"></b><small class="muted" id="tally"></small></div>
    <div id="shots" class="previews"></div>
    <label class="capture" id="snap"><input id="cam" type="file" accept="image/*" capture="environment">${icon('camera', 36)}<b id="snaplabel"></b><small id="snaphint"></small></label>
    <button type="button" class="btn primary big" id="next" disabled>Next toy</button>
    <button type="button" class="btn ghost" id="done" disabled>Done</button>
    <details class="card"><summary>Box and collection (optional)</summary><div class="form">
      <label class="check"><input type="checkbox" name="legacy" checked> From his collection</label>
      <label>Attic box<input name="box" placeholder="Box 3"></label></div></details>
    <div id="finish"></div>`,
  );
  const $ = (id) => app.querySelector('#' + id);
  app.querySelector('[name=legacy]').onchange = (e) => (o.legacy = e.target.checked);
  app.querySelector('[name=box]').oninput = (e) => (o.box = e.target.value.trim());
  function draw() {
    if (!app.querySelector(`[data-batch="${batch}"]`)) return; // this screen is gone
    $('num').textContent = `Toy ${n + 1}`;
    const up = n - saved - failed.length;
    $('tally').textContent = [saved ? `${saved} saved` : '', up > 0 ? `${up} uploading…` : '', failed.length ? `${failed.length} didn't upload` : ''].filter(Boolean).join(' · ');
    $('shots').innerHTML = current.map((f) => `<img src="${URL.createObjectURL(f)}" alt="Photo of this toy">`).join('');
    $('snaplabel').textContent = current.length ? 'Another angle' : `Snap toy ${n + 1}`;
    $('snaphint').textContent = current.length ? `${current.length} of ${MAX_ANGLES} photos · the stamp or box helps` : 'Fill the frame with one toy';
    $('snap').hidden = current.length >= MAX_ANGLES;
    $('next').disabled = !current.length;
    $('done').disabled = !current.length && !n;
    $('done').textContent = n + (current.length ? 1 : 0) ? `Done · ${n + (current.length ? 1 : 0)} toy${n + (current.length ? 1 : 0) > 1 ? 's' : ''}` : 'Done';
  }
  $('cam').onchange = (e) => {
    current.push(...[...e.target.files].slice(0, MAX_ANGLES - current.length));
    e.target.value = '';
    draw();
  };
  $('next').onclick = () => {
    queueToy();
    draw();
    window.scrollTo(0, 0);
  };
  $('done').onclick = async () => {
    finished = true;
    window.removeEventListener('hashchange', onLeave);
    queueToy();
    for (const b of ['snap', 'next', 'done']) $(b).hidden = true;
    $('finish').innerHTML = progressBar();
    setBar($('finish'), 30, 'Saving your photos…');
    await uploads;
    while (failed.length) {
      setBar($('finish'), 60, `${failed.length} toy${failed.length > 1 ? 's' : ''} didn't upload. Check your connection.`);
      const again = document.createElement('button');
      again.className = 'btn primary';
      again.textContent = 'Try again';
      $('finish').append(again);
      await new Promise((r) => (again.onclick = r));
      again.remove();
      setBar($('finish'), 70, 'Trying again…');
      for (const f of failed.splice(0)) await saveToy(f.files, f.num, f.o).catch(() => failed.push(f));
    }
    window.onbeforeunload = null;
    draw();
    const queue = batchQueue(await store.loadAll(true)).filter((t) => t.batch === batch);
    $('finish').innerHTML = `<div class="card done-card"><div class="label">SAVED AS DRAFTS</div><h3>${saved} toy${saved === 1 ? '' : 's'} photographed</h3>
      <a class="btn ai big" href="#/batch?b=${batch}">Identify all ${queue.length} · ${aboutDollars(estimateBatch(queue))}</a>
      <a class="btn ghost" href="#/vault?f=draft">Later</a></div>`;
  };
  draw();
}

// ---- Table photo ----
function screenTable({ app, page, toast }) {
  let photo = null;
  app.innerHTML = page(
    'scan',
    `${seg()}
    <div class="label">TABLE PHOTO</div>
    <p class="muted">Spread the toys out so they don't overlap, then take one photo from above.</p>
    <label class="capture"><input id="cam" type="file" accept="image/*" capture="environment">${icon('camera', 36)}<b>Take the table photo</b><small>Up to 40 toys</small></label>
    <label class="btn ghost file-btn"><input id="gal" type="file" accept="image/*">Choose from gallery</label>
    <div id="shot" class="previews"></div>
    <details class="card"><summary>Box and collection (optional)</summary><div class="form">
      <label class="check"><input type="checkbox" name="legacy" checked> From his collection</label>
      <label>Attic box<input name="box" placeholder="Box 3"></label></div></details>
    <button type="button" class="btn ai big" id="find" disabled>Find the toys <span class="cost">~15¢</span></button>
    <div id="out">${progressBar()}</div>`,
  );
  const $ = (id) => app.querySelector('#' + id);
  const pick = (e) => {
    photo = e.target.files[0] || photo;
    $('shot').innerHTML = photo ? `<img src="${URL.createObjectURL(photo)}" alt="Table photo">` : '';
    $('find').disabled = !photo;
  };
  $('cam').onchange = pick;
  $('gal').onchange = pick;
  $('find').onclick = async () => {
    if ($('find').disabled) return;
    $('find').disabled = true;
    const legacy = app.querySelector('[name=legacy]').checked;
    const box = app.querySelector('[name=box]').value.trim();
    const batch = store.newId();
    try {
      setBar($('out'), 10, 'Saving your photo…');
      const holder = { id: `table-${batch}`, photos: [] };
      await store.addPhotos(holder, [photo]);
      setBar($('out'), 40, 'Finding each toy…');
      const img = await photoForAi(holder.photos[0], 1600);
      const resp = await guardedAiCall('table', 'the table photo', (key) => callClaude(key, buildTableRequest(img)));
      if (!resp) {
        $('out').innerHTML = `${progressBar()}<p class="muted center-text">Not looked up. Tap Find the toys when you're ready.</p>`;
        $('find').disabled = false;
        return;
      }
      const parsed = parseTable(resp);
      if (!parsed || !parsed.toys.length) {
        $('out').innerHTML = `${progressBar()}<p class="muted center-text">${parsed ? "We couldn't spot any toys." : "We couldn't read the AI's answer."} Try a closer photo, or use <a href="#/scan?mode=batch&style=one">One at a time</a>.</p>`;
        $('find').disabled = false;
        return;
      }
      setBar($('out'), 80, `Saving ${parsed.toys.length} toys…`);
      let n = 0;
      for (const t of parsed.toys) {
        n++;
        await store.save(newDraft(batch, n, { name: t.candidates[0]?.name || `Toy ${n}`, spot: t.spot, tableCands: t.candidates, photos: [...holder.photos], legacy, box }));
      }
      const queue = batchQueue(await store.loadAll(true)).filter((t) => t.batch === batch);
      $('find').hidden = true;
      $('out').innerHTML = `<div class="card done-card"><div class="label">FOUND ${parsed.toys.length} TOY${parsed.toys.length > 1 ? 'S' : ''}</div>
        <ol class="spots">${parsed.toys.map((t) => `<li><b>${esc(t.candidates[0]?.name || 'Not sure')}</b><small>${esc(t.spot)}</small></li>`).join('')}</ol>
        <a class="btn ai big" href="#/batch?b=${batch}">Price them all ${queue.length} · ${aboutDollars(estimateBatch(queue))}</a>
        <a class="btn ghost" href="#/vault?f=draft">Later</a></div>`;
    } catch (e) {
      console.error(e);
      toast(e.message || 'Something went wrong. Try again.');
      $('out').innerHTML = progressBar();
      $('find').disabled = false;
    }
  };
}

// ---- Runs: Identify all, and Check prices again for many ----
// One run at a time for the whole app (either kind). Leaving the screen doesn't stop it; coming back re-attaches.
let active = null; // { kind, title, stop, pct, text, sub, total, out, left, finished }
let pendingRecheck = []; // toy ids chosen in the Vault
export const setRecheckList = (ids) => (pendingRecheck = [...ids]);
export const isRunning = () => !!(active && !active.finished);

const WHY = {
  budget: 'Stopped at your AI budget.',
  offline: 'Lost the connection.',
  stopped: 'Stopped.',
  nokey: 'The AI key is missing or not working. Check Settings › AI.',
};

function summary(a) {
  const out = a.out;
  if (a.kind === 'recheck') {
    return `<div class="done-card">
      <h3>${out.saved} updated${out.failed ? ` · ${out.failed} couldn't be checked` : ''}${out.skipped ? ` · ${out.skipped} skipped (changed meanwhile)` : ''}</h3>
      ${WHY[out.stopped] ? `<p class="muted">${WHY[out.stopped]} ${a.left} toy${a.left === 1 ? '' : 's'} not checked yet.</p>` : ''}
      ${a.left && out.stopped ? `<a class="btn ai" href="#/recheck?t=${Date.now()}">Check the rest</a>` : ''}
      <a class="btn ghost" href="#/vault?f=all&s=value-desc">See the Vault</a></div>`;
  }
  return `<div class="done-card">
      <h3>${out.saved} saved${out.review ? ` · ${out.review} to check` : ''}${out.skipped ? ` · ${out.skipped} skipped (named meanwhile)` : ''}</h3>
      ${WHY[out.stopped] ? `<p class="muted">${WHY[out.stopped]} ${a.left} toy${a.left === 1 ? ' is' : 's are'} still waiting. Tap Identify all again any time.</p>` : ''}
      ${out.review ? `<a class="btn primary big" href="#/vault?f=review">Check ${out.review} toy${out.review > 1 ? 's' : ''} ?</a>` : ''}
      ${a.left && out.stopped ? `<a class="btn ai" href="#/batch?t=${Date.now()}">Identify all again</a>` : ''}
      <a class="btn ghost" href="#/vault?f=all&s=recent">See the Vault</a></div>`;
}

function paintRun() {
  const card = document.querySelector('.run-card');
  if (!card || !active) return;
  const q = (sel) => card.querySelector(sel);
  setBar(card, active.pct, active.text);
  q('#start').hidden = true;
  const stop = q('#stop');
  stop.hidden = active.finished;
  stop.disabled = active.stop;
  stop.textContent = active.stop ? 'Stopping after this toy…' : 'Stop';
  q('#result').innerHTML = active.finished ? summary(active) : `<small class="muted center-text">${esc(active.sub || '')}</small>`;
}

const runCard = (title, label, big, note) => `<header class="top"><h1 class="display">${title}</h1></header>
    <section class="card run-card">
      <div class="label">${label}</div>
      <div class="big-num">${big}</div>
      <small class="muted">${note}</small>
      <div id="run">${progressBar()}</div>
      <button type="button" class="btn primary big" id="start">Start</button>
      <button type="button" class="btn ghost" id="stop" hidden>Stop</button>
      <div id="result"></div>
    </section>`;

function attach(app, page) {
  app.innerHTML = page(active.kind === 'recheck' ? 'vault' : 'scan', runCard(active.title, `${active.total} TOY${active.total > 1 ? 'S' : ''} IN THIS RUN`, 'Working…', 'Keep the app open until it finishes.'));
  app.querySelector('#stop').onclick = () => {
    if (!active || active.finished) return;
    active.stop = true;
    paintRun();
  };
  paintRun();
}

const STAGE = { look: ['Looking at the photos', 0.1], price: ['Checking what it sells for', 0.45], save: ['Saving', 0.95] };

// Shared Start: one run at a time, progress kept in `active`, screens re-attach while it runs.
async function startRun({ app, page, toast, kind, title, list, run }) {
  if (active && !active.finished) return attach(app, page);
  active = { kind, title, stop: false, pct: 2, text: 'Starting…', sub: '', total: list.length, out: null, left: 0, finished: false };
  attach(app, page);
  const lock = await keepAwake();
  window.onbeforeunload = () => true;
  let out;
  try {
    out = await run({
      shouldStop: () => active.stop,
      onProgress: ({ index, total, stage, toy }) => {
        const [text, frac] = STAGE[stage] || ['Working', 0.5];
        active.pct = ((index - 1 + frac) / total) * 100;
        active.text = `Toy ${index} of ${total} · ${text}…`;
        active.sub = toy.spot || (toy.name !== 'New find' ? toy.name : '');
        try { paintRun(); } catch { /* a screen change mid-paint is fine */ }
      },
    });
  } catch (e) {
    console.error(e);
    out = { saved: 0, review: 0, failed: 0, stopped: 'offline' };
  } finally {
    window.onbeforeunload = null;
    lock?.release?.().catch(() => {});
  }
  if (kind === 'recheck') {
    const rest = list.slice((out.saved || 0) + (out.failed || 0));
    pendingRecheck = out.stopped ? rest.map((t) => t.id) : [];
    active.left = out.stopped ? rest.length : 0;
  } else {
    active.left = batchQueue(await store.loadAll(true).catch(() => [])).length;
  }
  active.out = out;
  active.finished = true;
  active.pct = out.stopped ? (((out.saved || 0) + (out.review || 0) + (out.failed || 0)) / list.length) * 100 : 100;
  active.text = out.stopped ? 'Paused' : 'All done!';
  if (document.querySelector('.run-card')) paintRun();
  else toast(`${title} ${out.stopped ? 'paused' : 'finished'}: ${out.saved} ${kind === 'recheck' ? 'updated' : 'saved'}.`);
  if (out.stopped === 'offline') toast('Lost the connection. What finished is saved.');
}

export async function screenRun({ app, page, params, toast }) {
  if (active && !active.finished) return attach(app, page);
  const only = params.get('b');
  let queue = batchQueue(await store.loadAll(true));
  if (only && queue.some((t) => t.batch === only)) queue = queue.filter((t) => t.batch === only);
  if (!queue.length) {
    app.innerHTML = page('scan', `<header class="top"><h1 class="display">Identify all</h1></header>
      <div class="card empty"><p>Nothing is waiting. Snap a batch from the Scan tab.</p><a class="btn primary" href="#/scan?mode=batch">Start a batch</a></div>`);
    return;
  }
  app.innerHTML = page('scan', runCard('Identify all', `${queue.length} TOY${queue.length > 1 ? 'S' : ''} WAITING`, aboutDollars(estimateBatch(queue)), 'Goes one toy at a time. Keep the app open until it finishes. Your monthly cap still applies.'));
  app.querySelector('#start').onclick = () =>
    startRun({ app, page, toast, kind: 'batch', title: 'Identify all', list: queue, run: (hooks) => runBatch(queue, { identify, priceFor, save: (t) => store.save(t), fresh: (id) => store.fetchOne(id), ...hooks }) });
}

export async function screenRecheck({ app, page, toast }) {
  if (active && !active.finished) return attach(app, page);
  const items = await store.loadAll(true);
  const want = new Set(pendingRecheck);
  const list = recheckEligible(items).filter((t) => want.has(t.id));
  if (!list.length) {
    app.innerHTML = page('vault', `<header class="top"><h1 class="display">Check prices again</h1></header>
      <div class="card empty"><p>Pick toys first: in the Vault, tap Select.</p><a class="btn primary" href="#/vault?f=all&sel=1">Choose toys</a></div>`);
    return;
  }
  app.innerHTML = page('vault', runCard('Check prices again', `${list.length} TOY${list.length > 1 ? 'S' : ''} CHOSEN`, aboutDollars(list.length * PER_RECHECK), 'Looks for new sold prices, one toy at a time. Keep the app open. Your monthly cap still applies.'));
  app.querySelector('#start').onclick = () =>
    startRun({ app, page, toast, kind: 'recheck', title: 'Check prices again', list, run: (hooks) => runRecheck(list, { priceFor, save: (t) => store.save(t), fresh: (id) => store.fetchOne(id), ...hooks }) });
}
