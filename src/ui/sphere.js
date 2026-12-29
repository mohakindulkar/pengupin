'use strict';
const engine = new SamAudio.Engine(sam.music());
const ball = new Fluid.Sphere(document.getElementById('c'));
const still = matchMedia('(prefers-reduced-motion: reduce)');

// Each state has its own shape, so it reads without colour or sound. Spikes mean music: without it the ball is smooth.
// turn: speed of rotation. layers: how far the three sets of spikes slide in and out in turn. breath: slow swelling.
const LOOK = {
  resting: { spike: 0, layers: 0, sag: 0, warm: 0.7, turn: 1, breath: 0.03 },
  working: { spike: 0.5, layers: 0.5, sag: 0, warm: 1, turn: 0.9, breath: 0 },
  drifted: { spike: 0, layers: 0, sag: 0.75, warm: 0, turn: 0.2, breath: 0.03 },
  paused: { spike: 0, layers: 0, sag: 0.3, warm: 0.3, turn: 0.25, breath: 0.03 },
};
let mood = 'resting';
const now = { ...LOOK.resting };
let burst = 0;
const pulse = new Fluid.Pulse();
let beat = 0;
let size = 1;
let turn = 0;
let state = null;

function setMood(next) {
  if (next === mood) return;
  if (mood === 'drifted' && next === 'working') burst = 1;
  mood = next;
}

function draw(dt, t) {
  for (const k of Object.keys(now)) now[k] += (LOOK[mood][k] - now[k]) * (1 - Math.exp(-dt * 2.4));
  burst *= Math.exp(-dt * 1.6);
  beat = pulse.step(mood === 'working' ? engine.loudness() : 0, dt);
  const move = still.matches ? 0 : 1;
  turn += dt * now.turn * move;
  // Small, then 15% less small on the beat.
  size = 1 + move * (0.15 * beat + now.breath * Math.sin(t * 1.6));
  ball.draw({
    time: move * t, turn, layers: now.layers * move, sag: now.sag, warm: now.warm,
    size, spike: now.spike + burst * 0.5 * move,
  });
}
Fluid.animate(draw);

let wasPaused = false;
let ending = 0;
async function render(next) {
  state = next;
  const s = state.session;
  setMood(!s ? 'resting' : s.paused ? 'paused' : s.drifted ? 'drifted' : 'working');
  await engine.ready;
  if (state !== next) return; // a newer state arrived while the music was loading
  if (!s) {
    if (engine.playing && !ending) {
      engine.fade(0, 4);
      ending = setTimeout(() => { ending = 0; engine.end(); engine.ctx.suspend(); }, 5000);
    }
    return;
  }
  if (!engine.playing || ending) { clearTimeout(ending); ending = 0; engine.begin(); wasPaused = false; }
  if (s.paused !== wasPaused) {
    engine.fade(s.paused ? 0 : 0.9, s.paused ? 0.8 : 0.4);
    wasPaused = s.paused;
  }
  const { energy, texture, reactions } = state.settings;
  engine.apply(mixAt({ progress: s.progress, elapsed: s.elapsed, intro: s.intro, energy, drifted: s.drifted, reactions }), texture, s.drifted && reactions);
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
document.addEventListener('mouseenter', () => sam.send('hover', true));
document.addEventListener('mouseleave', () => sam.send('hover', false));
window.samDebug = { engine, look: () => ({ ...now, mood, beat, size, angle: turn }) };
