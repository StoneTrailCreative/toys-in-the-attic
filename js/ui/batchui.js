// Batch cataloging screens: snap a pile (one at a time, or one table photo), then "Identify all".
import { progressBar } from './progress.js';
import { icon } from './icons.js';
import { guardedAiCall } from './sheets.js';
import { identify, priceFor } from './addflow.js';
import { callClaude } from '../ai/claude.js';
import { buildTableRequest, parseTable } from '../ai/table.js';
import { batchQueue, estimateBatch, runBatch } from '../ai/batch.js';
import { photoForAi } from '../ai/images.js';
import * as store from '../store.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const aboutDollars = (n) => (n < 1 ? `about ${Math.max(1, Math.round(n * 100))}¢` : `about $${n.toFixed(2)}`);
const MAX_ANGLES = 3;

const seg = () => `<header class="top"><h1 class="display">Scan</h1>
  <div class="seg" role="group" aria-label="Scan mode"><a href="#/scan?mode=one">One toy</a><a href="#/scan?mode=batch" class="on">Batch</a></div></header>`;

// Fill a progress bar to an exact percent with a label (for counts like "Toy 3 of 12").
function setBar(root, pct, text) {
  const bar = root.querySelector('.progress');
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
    <a class="pick-card" href="#/scan?mode=batch&style=table"><span class="pill sky">FASTEST</span><b>Table photo</b><small>One photo of several toys spread out. The AI finds each one (about 10¢).</small></a>`,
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

  const saveToy = async (files, num, opts) => {
    const d = newDraft(batch, num, opts);
    await store.addPhotos(d, files);
    await store.save(d);
    saved++;
  };
  const opts = () => ({ legacy: app.querySelector('[name=legacy]').checked, box: app.querySelector('[name=box]').value.trim() });
  const queueToy = () => {
    if (!current.length) return;
    const files = current;
    const num = ++n;
    const o = opts();
    current = [];
    uploads = uploads.then(() => saveToy(files, num, o).catch((e) => {
      console.error(e);
      failed.push({ num, files, o });
    })).then(draw);
  };
  window.onbeforeunload = () => (current.length || saved + failed.length < n ? true : undefined);

  app.innerHTML = page(
    'scan',
    `${seg()}
    <div class="label">ONE AT A TIME</div>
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
  function draw() {
    if (!$('num')) return;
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
    <button type="button" class="btn ai big" id="find" disabled>Find the toys <span class="cost">~10¢</span></button>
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

// ---- Identify all ----
export async function screenRun({ app, page, params, toast }) {
  const only = params.get('b');
  let queue = batchQueue(await store.loadAll(true));
  if (only && queue.some((t) => t.batch === only)) queue = queue.filter((t) => t.batch === only);
  if (!queue.length) {
    app.innerHTML = page('scan', `<header class="top"><h1 class="display">Identify all</h1></header>
      <div class="card empty"><p>Nothing is waiting. Snap a batch from the Scan tab.</p><a class="btn primary" href="#/scan?mode=batch">Start a batch</a></div>`);
    return;
  }
  const est = estimateBatch(queue);
  app.innerHTML = page(
    'scan',
    `<header class="top"><h1 class="display">Identify all</h1></header>
    <section class="card run-card">
      <div class="label">${queue.length} TOY${queue.length > 1 ? 'S' : ''} WAITING</div>
      <div class="big-num">${aboutDollars(est)}</div>
      <small class="muted">Goes one toy at a time. Keep the app open until it finishes. Your monthly cap still applies.</small>
      <div id="run">${progressBar()}</div>
      <button type="button" class="btn primary big" id="start">Start</button>
      <button type="button" class="btn ghost" id="stop" hidden>Stop</button>
      <div id="result"></div>
    </section>`,
  );
  const $ = (id) => app.querySelector('#' + id);
  let stop = false;
  $('stop').onclick = () => {
    stop = true;
    $('stop').disabled = true;
    $('stop').textContent = 'Stopping after this toy…';
  };
  $('start').onclick = async () => {
    if ($('start').disabled) return;
    $('start').disabled = true;
    $('start').hidden = true;
    $('stop').hidden = false;
    const lock = await keepAwake();
    const STAGE = { look: ['Looking at the photos', 0.1], price: ['Checking what it sells for', 0.45], save: ['Saving', 0.95] };
    window.onbeforeunload = () => true;
    let out;
    try {
      out = await runBatch(queue, {
        identify,
        priceFor,
        save: (t) => store.save(t),
        shouldStop: () => stop,
        onProgress: ({ index, total, stage, toy }) => {
          const [text, frac] = STAGE[stage] || ['Working', 0.5];
          setBar($('run'), ((index - 1 + frac) / total) * 100, `Toy ${index} of ${total} · ${text}…`);
          $('result').innerHTML = `<small class="muted center-text">${esc(toy.spot || (toy.name !== 'New find' ? toy.name : ''))}</small>`;
        },
      });
    } finally {
      window.onbeforeunload = null;
      lock?.release?.().catch(() => {});
    }
    const left = batchQueue(await store.loadAll(true)).length;
    setBar($('run'), out.stopped ? ((out.saved + out.review) / queue.length) * 100 : 100, out.stopped ? 'Paused' : 'All done!');
    const why = {
      budget: 'Stopped at your AI budget.',
      offline: 'Lost the connection.',
      stopped: 'Stopped.',
      nokey: 'The AI key is missing or not working. Check Settings › AI.',
    }[out.stopped];
    $('stop').hidden = true;
    $('result').innerHTML = `<div class="done-card">
      <h3>${out.saved} saved${out.review ? ` · ${out.review} to check` : ''}</h3>
      ${why ? `<p class="muted">${why} ${left} toy${left === 1 ? ' is' : 's are'} still waiting. Tap Identify all again any time.</p>` : ''}
      ${out.review ? `<a class="btn primary big" href="#/vault?f=review">Check ${out.review} toy${out.review > 1 ? 's' : ''} ?</a>` : ''}
      ${left && out.stopped ? `<a class="btn ai" href="#/batch?t=${Date.now()}">Identify all again</a>` : ''}
      <a class="btn ghost" href="#/vault?f=all&s=recent">See the Vault</a></div>`;
    if (out.stopped === 'offline') toast('Lost the connection. What finished is saved.');
  };
}
