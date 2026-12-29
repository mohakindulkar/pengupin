'use strict';
const engine = new SamAudio.Engine();
const blob = new Blob3(document.getElementById('c'));
const left = document.getElementById('left');
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// Each state has its own shape, so it reads without colour or sound.
const LOOK = {
  resting: { spike: 0, sag: 0, warm: 0.55 },
  working: { spike: 0.34, sag: 0, warm: 1 },
  drifted: { spike: 0, sag: 0.75, warm: 0 },
  paused: { spike: 0, sag: 0.3, warm: 0.3 },
};
let mood = 'resting';
let now = { ...LOOK.resting };
let burst = 0;
let state = null;
let hovering = false;

function setMood(next) {
  if (next === mood) return;
  if (mood === 'drifted' && next === 'working' && !calm.matches) burst = 1;
  mood = next;
  wake();
}

let frame = 0;
let timer = 0;
let before = performance.now();
function draw() {
  frame = 0;
  const t = performance.now();
  const dt = Math.min(0.2, (t - before) / 1000);
  before = t;
  const goal = LOOK[mood];
  let moving = burst > 0.01;
  for (const k of Object.keys(now)) {
    const gap = goal[k] - now[k];
    if (Math.abs(gap) > 0.004) moving = true;
    now[k] += gap * (calm.matches ? 1 : 1 - Math.exp(-dt * 2.2));
  }
  burst *= Math.exp(-dt * 1.6);
  blob.draw(t / 1000, { ...now, spike: now.spike + burst * 0.66 });
  // Full speed only while changing. Otherwise a slow swell, so it stays out of the corner of your eye.
  if (moving) wake();
  else if (mood === 'working' && !calm.matches) timer = setTimeout(wake, 120);
}
function wake() {
  clearTimeout(timer);
  if (!frame) frame = requestAnimationFrame(draw);
}

function clock(seconds) {
  if (seconds < 60) return 'almost';
  return `${Math.ceil(seconds / 60)} min`;
}
function label() {
  const s = state && state.session;
  left.hidden = !hovering || !s;
  if (s) left.textContent = s.paused ? 'paused' : clock(s.left);
}

let wasPaused = false;
async function render(next) {
  state = next;
  const s = state.session;
  label();
  setMood(!s ? 'resting' : s.paused ? 'paused' : s.drifted ? 'drifted' : 'working');
  await engine.ready;
  if (state !== next) return; // a newer state arrived while the sounds were loading
  if (!s) {
    if (engine.playing && !render.ending) {
      render.ending = true;
      engine.fade(0, 4);
      setTimeout(() => { render.ending = false; if (!state.session) { engine.end(); engine.ctx.suspend(); } }, 5000);
    }
    return;
  }
  if (!engine.playing || render.ending) { render.ending = false; engine.begin(); wasPaused = false; }
  if (s.paused !== wasPaused) {
    engine.fade(s.paused ? 0 : 0.8, s.paused ? 0.8 : 0.4);
    wasPaused = s.paused;
  }
  const { energy, texture, reactions } = state.settings;
  engine.apply(mixAt({ progress: s.progress, energy, drifted: s.drifted, reactions }), texture, s.drifted && reactions);
}

sam.on('state', render);
sam.snapshot().then(render);

// Drag to move, click to open, double-click to pause.
let down = null;
let click = 0;
addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  down = { x: e.screenX, y: e.screenY, moved: false };
  document.body.setPointerCapture(e.pointerId);
  sam.send('drag-start');
});
addEventListener('pointermove', (e) => {
  if (!down) return;
  if (Math.hypot(e.screenX - down.x, e.screenY - down.y) > 4) down.moved = true;
  if (down.moved) sam.send('drag-move');
});
addEventListener('pointerup', () => {
  if (!down) return;
  const { moved } = down;
  down = null;
  sam.send('drag-end');
  if (moved) return;
  if (click) { clearTimeout(click); click = 0; sam.send('pause'); return; }
  click = setTimeout(() => { click = 0; sam.send('panel'); }, 260);
});
addEventListener('pointercancel', () => { down = null; sam.send('drag-end'); });
document.addEventListener('mouseenter', () => { hovering = true; label(); });
document.addEventListener('mouseleave', () => { hovering = false; label(); });
window.samDebug = { engine, look: () => ({ mood, ...now }) };
wake();
