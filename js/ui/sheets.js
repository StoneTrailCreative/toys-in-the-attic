// On-screen parts of the AI budget: the cap bottom sheet, the $10 flag banner,
// and guardedAiCall wired to the real Dropbox settings.
import { makeGuard } from '../ai/guard.js';
import { loadAiSettings, loadLedger, saveLedger } from '../ai/settings.js';
import { formatCents } from '../ai/pricing.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const usd = (n) => '$' + (n || 0).toFixed(2);
const whole = (n) => '$' + Math.round(n || 0);

function resetLabel(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 1).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function showCapSheet({ ledger, estimate, label }) {
  return new Promise((resolve) => {
    const limit = ledger.cap + ledger.extra;
    const wrap = document.createElement('div');
    wrap.className = 'sheet-wrap';
    wrap.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="cap-title">
      <div class="grab"></div>
      <div class="sheet-head"><div class="tile amber" aria-hidden="true">!</div>
        <div><div class="label">AI BUDGET</div><h2 id="cap-title">${ledger.extra ? 'Extra allowance used up' : 'Monthly cap reached'}</h2></div></div>
      <div class="meter amber"><span style="width:100%"></span></div>
      <p class="muted"><b>${usd(ledger.spent)}</b> of ${whole(limit)} used · resets ${resetLabel(ledger.month)}</p>
      <p>${label ? `This AI step for <b>${esc(label)}</b>` : 'This AI step'} costs up to about <b>${formatCents(estimate).replace('~', '')}</b>. Go over your cap this month?</p>
      <div class="choices" role="group" aria-label="How much extra to allow">
        ${[5, 10, 25].map((n) => `<button type="button" data-amt="${n}" aria-pressed="${n === 10}">+$${n}</button>`).join('')}
        <button type="button" data-amt="other" aria-pressed="false">Other</button>
      </div>
      <label class="other" hidden>Extra amount ($)<input type="number" min="1" step="1" inputmode="numeric"></label>
      <small class="muted">We'll ask again if you use up the extra. Change the cap anytime in Settings.</small>
      <button type="button" class="btn primary" data-go>Go over by $10</button>
      <button type="button" class="btn ghost" data-no>Not now, stay at ${whole(limit)}</button>
    </div>`;
    document.body.appendChild(wrap);
    let amount = 10;
    const go = wrap.querySelector('[data-go]');
    const other = wrap.querySelector('.other');
    const otherInput = other.querySelector('input');
    const done = (v) => {
      wrap.remove();
      resolve(v);
    };
    wrap.querySelectorAll('[data-amt]').forEach((b) =>
      (b.onclick = () => {
        wrap.querySelectorAll('[data-amt]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        if (b.dataset.amt === 'other') {
          other.hidden = false;
          otherInput.focus();
          amount = Number(otherInput.value) || null;
        } else {
          other.hidden = true;
          amount = Number(b.dataset.amt);
        }
        go.textContent = amount ? `Go over by $${amount}` : 'Enter an amount';
      }),
    );
    otherInput.oninput = () => {
      amount = Math.round(Number(otherInput.value)) || null;
      go.textContent = amount ? `Go over by $${amount}` : 'Enter an amount';
    };
    go.onclick = () => amount && done(amount);
    wrap.querySelector('[data-no]').onclick = () => done(null);
    wrap.onclick = (e) => e.target === wrap && done(null);
  });
}

export function showFlag(amount, ledger) {
  const el = document.createElement('div');
  el.className = 'flag';
  el.setAttribute('role', 'status');
  el.innerHTML = `<div class="tile sun" aria-hidden="true">$</div><p>AI spend passed <b>$${amount}</b> this month. ${usd(ledger.spent)} of your ${whole(ledger.cap + ledger.extra)} cap used.</p>
    <button type="button" aria-label="Dismiss">×</button>`;
  el.querySelector('button').onclick = () => el.remove();
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 9000);
}

export const guardedAiCall = makeGuard({
  loadSettings: loadAiSettings,
  loadLedger: () => loadLedger(new Date()),
  saveLedger,
  askOverCap: showCapSheet,
  showFlag,
});
