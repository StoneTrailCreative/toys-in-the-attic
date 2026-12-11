// A progress bar for AI work. Each stage glides toward its share of the bar over the time that
// stage usually takes, so the bar keeps moving while the AI works, then jumps to full when done.
export const STAGES = {
  save: ['Saving your photos…', 12, 3],
  look: ['Looking at your photos…', 45, 12],
  price: ['Checking what it sells for…', 92, 40],
  saving: ['Saving…', 90, 2],
};

export const progressBar = (label = '') =>
  `<div class="progress" hidden role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="Working"><div class="progress-track"><i></i></div><small class="progress-label">${label}</small></div>`;

// Drive the first .progress inside root. Returns { stage(key), done(label), hide() }.
export function driveProgress(root) {
  const bar = root.querySelector('.progress');
  if (!bar) return { stage() {}, done() {}, hide() {} };
  const fill = bar.querySelector('i');
  const label = bar.querySelector('.progress-label');
  bar.hidden = false;
  void fill.offsetWidth; // start transitions from the current width
  return {
    stage(key) {
      const [text, to, secs] = STAGES[key];
      label.textContent = text;
      fill.style.transition = `width ${secs}s cubic-bezier(.15,.6,.3,1)`;
      fill.style.width = `${to}%`;
      bar.setAttribute('aria-valuenow', String(to));
    },
    done(text = 'Done') {
      label.textContent = text;
      fill.style.transition = 'width .3s ease-out';
      fill.style.width = '100%';
      bar.setAttribute('aria-valuenow', '100');
    },
    hide() {
      bar.hidden = true;
      fill.style.transition = 'none';
      fill.style.width = '0%';
    },
  };
}
