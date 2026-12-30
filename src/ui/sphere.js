'use strict';
const engine = new SamAudio.Engine(sam.music());
const ball = new Fluid.Sphere(document.getElementById('c'));
const still = matchMedia('(prefers-reduced-motion: reduce)');

// Each state has its own shape, so it reads without colour or sound. Spikes mean music: without it the ball is smooth.
// spike: how far they stand out between beats. turn: speed of rotation. breath: slow swelling.
const LOOK = {
  resting: { spike: 0, sag: 0, warm: 0.7, turn: 1, breath: 0.03 },
  working: { spike: 0.16, sag: 0, warm: 1, turn: 0.9, breath: 0 },
  drifted: { spike: 0, sag: 0.75, warm: 0, turn: 0.2, breath: 0.03 },
  paused: { spike: 0, sag: 0.3, warm: 0.3, turn: 0.25, breath: 0.03 },
};
let mood = 'resting';
const now = { ...LOOK.resting };
let burst = 0;
const GROW = 0.35; // how much bigger the ball gets on the beat
const REACH = [1, 0.85, 0.6]; // how far each set of spikes shoots out: for the kick, the snare and the hats
const pulses = [0, 1, 2, 3].map(() => new Fluid.Pulse());
let beat = 0;
let spikes = [0, 0, 0];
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
  const heard = mood === 'working' ? engine.hear() : [0, 0, 0, 0];
  const move = still.matches ? 0 : 1;
  const force = move * (engine.drumming ? 1 : 0.4); // calm music moves it gently
  const beats = pulses.map((p, i) => p.step(heard[i], dt) * force);
  beat = beats[0];
  spikes = REACH.map((r, i) => now.spike + r * beats[i + 1] + burst * 0.6 * move);
  turn += dt * now.turn * move;
  size = 1 + GROW * beat + move * now.breath * Math.sin(t * 1.6);
  ball.draw({ time: move * t, turn, spikes, size, sag: now.sag, warm: now.warm, spike: Math.min(1, now.spike * 6) });
}
Fluid.animate(draw);

let how = null; // 'done' when the time ran out, so the music may finish what it was saying
sam.on('ended', (e) => { how = e.how; });
let wasPaused = false;
let ending = 0;
async function render(next) {
  state = next;
  const s = state.session;
  setMood(!s ? 'resting' : s.paused ? 'paused' : s.drifted ? 'drifted' : 'working');
  engine.setVolume(state.settings.volume);
  await engine.ready;
  if (state !== next) return; // a newer state arrived while the music was loading
  if (!s) {
    if (engine.playing && !ending) {
      let left = 5;
      if (how === 'done' && !wasPaused) left = engine.land(); else engine.fade(0, 4);
      ending = setTimeout(() => { ending = 0; engine.end(); engine.ctx.suspend(); }, left * 1000);
    }
    return;
  }
  if (!engine.playing || ending) { clearTimeout(ending); ending = 0; engine.begin(); wasPaused = false; }
  if (s.paused !== wasPaused) {
    engine.fade(s.paused ? 0 : 0.9, s.paused ? 0.8 : 0.4);
    wasPaused = s.paused;
  }
  const { energy, texture, reactions, buildUp } = state.settings;
  const level = buildUp ? climb(s.elapsed, energy) : energy;
  const mix = mixAt({ progress: s.progress, elapsed: s.elapsed, intro: s.intro, building: buildUp, energy: level, drifted: s.drifted, reactions });
  const away = s.drifted && reactions;
  const stage = away || mix.half + mix.full > 0 ? stageAt(level) : 'none';
  engine.apply(mix, { texture, away, horn: Boolean(s.away), quarter: quarterAt(s.progress), stage });
}
sam.on('state', render);
sam.snapshot().then(render);

// Drag to move, click to open, double-click to pause.
let down = null;
let lastClick = -Infinity;
let opening = 0;
addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  down = { x: e.screenX, y: e.screenY, moved: false };
  document.body.setPointerCapture(e.pointerId);
  sam.send('drag-start');
});
addEventListener('pointermove', (e) => {
  if (!down) return;
  if (Math.hypot(e.screenX - down.x, e.screenY - down.y) > 6) down.moved = true;
  if (down.moved) sam.send('drag-move');
});
addEventListener('pointerup', () => {
  if (!down) return;
  const { moved } = down;
  down = null;
  sam.send('drag-end');
  if (moved) return;
  // A slow second tap still counts, even if the panel has just opened. Windows allows half a second too.
  const quick = performance.now() - lastClick < 650;
  clearTimeout(opening);
  if (quick) {
    lastClick = -Infinity;
    sam.send('hide-panel');
    sam.send('pause');
    return;
  }
  lastClick = performance.now();
  opening = setTimeout(() => sam.send('panel'), 380);
});
addEventListener('pointercancel', () => { down = null; sam.send('drag-end'); });
document.addEventListener('mouseenter', () => sam.send('hover', true));
document.addEventListener('mouseleave', () => sam.send('hover', false));
window.samDebug = { engine, look: () => ({ ...now, mood, beat, size, spikes, angle: turn }) };
