'use strict';
const engine = new SamAudio.Engine(sam.music());
const ball = new Fluid.Sphere(document.getElementById('c'));

// Each state has its own shape, so it reads without colour or sound. Spikes mean music: without it the ball is smooth.
// spike: how far they stand out between beats. turn: speed of rotation. breath: slow swelling.
const LOOK = {
  resting: { spike: 0, sag: 0, warm: 1, turn: 1, breath: 0.03 },
  working: { spike: 0.16, sag: 0, warm: 1, turn: 0.9, breath: 0 },
  drifted: { spike: 0, sag: 0.75, warm: 0, turn: 0.2, breath: 0.03 },
  paused: { spike: 0, sag: 0.3, warm: 0, turn: 0.25, breath: 0.03 },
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
let hovered = false;
let down = null; // while the button is held: { x, y, moved }

function setMood(next) {
  if (next === mood) return;
  if (mood === 'drifted' && next === 'working') burst = 1;
  mood = next;
}

// The ball is soft. Dragging stretches it, letting go makes it wobble, and it swells when it swallows something.
const skin = { stretch: 0, speed: 0, puff: 0, rise: 0, angle: 0, pace: 0, x: 0, y: 0, shape: '' };
const hand = { x: 0, y: 0 }; // where it is being dragged to
function wobble(dt) {
  const [mx, my] = [hand.x - skin.x, hand.y - skin.y];
  skin.x = hand.x;
  skin.y = hand.y;
  const pace = Math.hypot(mx, my) / dt;
  skin.pace += (pace - skin.pace) * (1 - Math.exp(-dt * 24)); // a hand moves in jerks, the fluid does not
  if (pace > 60) skin.angle = Math.atan2(my, mx);
  const stretch = down && down.moved ? Math.min(0.55, skin.pace / 1900) : 0;
  const puff = down ? -0.14 : hovered ? 0.1 : 0;
  for (let left = Math.min(dt, 0.07); left > 0; left -= 0.004) { // in small steps, or a slow frame would make it explode
    skin.speed += ((stretch - skin.stretch) * 300 - skin.speed * 6.5) * 0.004;
    skin.stretch += skin.speed * 0.004;
    skin.rise += ((puff - skin.puff) * 150 - skin.rise * 7) * 0.004; // slower than the stretch, so a swallow can be seen
    skin.puff += skin.rise * 0.004;
  }
  const a = skin.angle.toFixed(2), s = Math.max(-0.38, Math.min(0.6, skin.stretch)), p = 1 + Math.max(-0.3, Math.min(0.36, skin.puff));
  // It is pulled along by its front, so most of it hangs behind.
  const shape = Math.abs(s) + Math.abs(p - 1) < 0.003 ? 'none' : `rotate(${a}rad) translate(${(s * -7).toFixed(1)}px) scale(${(p * (1 + s)).toFixed(3)}, ${(p * (1 - s * 0.55)).toFixed(3)}) rotate(${-a}rad)`;
  if (shape !== skin.shape) ball.canvas.style.transform = skin.shape = shape;
  return shape !== 'none';
}
/** Something falls into it from above: a thought to keep, or the panel pouring back. */
function gulp(force = 1) {
  if (still.matches) return;
  skin.angle = Math.PI / 2;
  skin.speed += 6 * force;
  skin.rise += 5.6 * force;
}
sam.on('gulp', () => gulp());

function draw(dt, t) {
  for (const k of Object.keys(now)) now[k] += (LOOK[mood][k] - now[k]) * (1 - Math.exp(-dt * 2.4));
  burst *= Math.exp(-dt * 1.6);
  const heard = mood === 'working' ? engine.hear() : [0, 0, 0, 0];
  const move = still.matches ? 0 : 1;
  const force = move * (engine.drumming ? 1 : 0.4); // calm music moves it gently
  const beats = pulses.map((p, i) => p.step(heard[i], dt) * force);
  beat = beats[0];
  spikes = REACH.map((r, i) => now.spike + r * beats[i + 1] + burst * 0.6 * move);
  if (state && state.panelOpen && mood === 'working') sam.send('beat', beats.slice(1)); // the ring in the panel moves with it
  turn += dt * now.turn * move;
  size = 1 + GROW * beat + move * now.breath * Math.sin(t * 1.6);
  ball.draw({ time: move * t, turn, spikes, size, sag: now.sag, warm: now.warm, spike: Math.min(1, now.spike * 6) });
  const soft = move && wobble(dt);
  // Turning slowly, it moves less than a dot between frames, so fewer of them look the same.
  const settled = Object.keys(now).every((k) => Math.abs(LOOK[mood][k] - now[k]) < 0.02);
  if (!move) return settled ? 4 : 20;
  if (soft || down) return 60;
  return !settled || burst > 0.01 || mood === 'working' ? 32 : mood === 'resting' ? 20 : 14;
}
Fluid.animate(draw);

let how = null; // 'done' when the time ran out, so the music may finish what it was saying
sam.on('ended', (e) => { how = e.how; });
let wasPaused = false;
let wasOpen = false;
let ending = 0;
async function render(next) {
  state = next;
  setMotion(state.settings.motion);
  const s = state.session;
  if (wasOpen && !state.panelOpen) setTimeout(() => gulp(0.7), 190); // the panel has just poured back into it
  wasOpen = state.panelOpen;
  setMood(!s || s.rest && !s.paused ? 'resting' : s.paused ? 'paused' : s.drifted ? 'drifted' : 'working');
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
  const level = s.rest ? 0 : buildUp ? climb(s.elapsed, energy) : energy; // a break is the same music without its drums
  const mix = mixAt({ progress: s.progress, elapsed: s.elapsed, intro: s.intro, building: buildUp && !s.rest, energy: level, drifted: s.drifted, reactions });
  const away = s.drifted && reactions;
  const stage = away || mix.half + mix.full > 0 ? stageAt(level) : 'none';
  engine.apply(mix, { texture, away, horn: Boolean(s.away), quarter: quarterAt(s.progress), stage });
}
sam.on('state', render);
sam.snapshot().then(render);

// Drag to move, click to open, double-click to pause.
let lastClick = -Infinity;
let opening = 0;
addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  down = { x: e.screenX, y: e.screenY, moved: false };
  skin.x = hand.x = e.screenX;
  skin.y = hand.y = e.screenY;
  document.body.setPointerCapture(e.pointerId);
  sam.send('drag-start', { x: e.clientX, y: e.clientY });
});
addEventListener('pointermove', (e) => {
  if (!down) return;
  hand.x = e.screenX;
  hand.y = e.screenY;
  if (Math.hypot(e.screenX - down.x, e.screenY - down.y) > 6) down.moved = true;
  if (down.moved) sam.send('drag-move');
});
addEventListener('pointerup', () => {
  if (!down) return;
  const { moved } = down;
  down = null;
  sam.send('drag-end', moved);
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
document.addEventListener('mouseenter', () => { hovered = true; sam.send('hover', true); });
document.addEventListener('mouseleave', () => { hovered = false; sam.send('hover', false); });
window.samDebug = { engine, look: () => ({ ...now, mood, beat, size, spikes, angle: turn, stretch: skin.stretch, puff: skin.puff }) };
