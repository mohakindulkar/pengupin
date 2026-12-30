'use strict';
const $ = (id) => document.getElementById(id);
const picked = new Set();
const seen = new Set();
let appsKey = null;
let state = null;
let level = 0; // the drums right now, which is below the slider while building up

function feel(energy) {
  if (energy === 0) return 'Calm, no drums';
  if (energy <= 0.35) return 'Half-time';
  if (energy <= 0.5) return 'Halfway to drum and bass';
  return energy < 0.8 ? 'Drum and bass' : 'Full drum and bass';
}

function renderApps(recent) {
  // Sites such as YouTube are never offered as work up front. The bubble can still allow one.
  const apps = recent.filter((a) => !a.key.startsWith('site:'));
  for (const a of apps) {
    if (!seen.size && a.key !== 'explorer.exe') picked.add(a.key); // start with the app they came from
    if (a.key !== 'explorer.exe') seen.add(a.key);
  }
  const key = apps.map((a) => a.key).sort().join();
  if (key === appsKey) return; // leave the boxes alone unless the list changes
  appsKey = key;
  $('apps').replaceChildren(...apps.map((a) => {
    const label = document.createElement('label');
    const box = document.createElement('input');
    const text = document.createElement('span');
    box.type = 'checkbox';
    box.checked = picked.has(a.key);
    box.addEventListener('change', () => { picked[box.checked ? 'add' : 'delete'](a.key); hint(); });
    text.textContent = nameOf(a);
    label.append(box, text);
    return label;
  }));
  hint();
}
function hint() {
  $('apps-hint').textContent = !appsKey ? 'Open the apps you need and they will show up here.'
    : picked.size ? '' : 'None picked, so only leaving the computer counts as drifting.';
}

let parkedKey = null;
function renderParked(parked) {
  $('parked').hidden = !parked.length;
  const key = parked.map((p) => p.id).join();
  if (key === parkedKey) return;
  parkedKey = key;
  $('parked-list').replaceChildren(...parked.map((p) => {
    const item = document.createElement('li');
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.addEventListener('change', () => sam.send('unpark', p.id));
    label.append(box, p.text);
    item.append(label);
    return item;
  }));
}

/** Any length from 1 minute to 4 hours. */
function setMinutes(m) {
  $('minutes').value = Math.max(1, Math.min(240, Math.round(m)));
  showQuick();
}
function showQuick() {
  for (const b of $('quick').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.set === $('minutes').value);
}

function budsText(b, session) {
  if (!b || !session) return '';
  if (!b.ok) return `Couldn't switch ${b.name}. Check that no other app is controlling it.`;
  return b.mode === 'cancel' ? `${b.name}: noise cancelling on` : `${b.name}: letting the room in`;
}

function renderVersion({ status, version, current }, session) {
  const [text, button] = {
    off: [`Version ${current}`, ''],
    idle: [`Version ${current}.`, 'Check for updates'],
    checking: ['Checking for a new version…', ''],
    latest: [`Version ${current} is the latest.`, 'Check again'],
    downloading: [`Downloading version ${version}…`, ''],
    ready: [`Version ${version} is ready.`, 'Restart to update'],
    none: [`Version ${current}. No updates have been published yet.`, 'Check again'],
    offline: ["Couldn't reach GitHub. Are you online?", 'Try again'],
    failed: ["Couldn't check for updates.", 'Try again'],
  }[status];
  $('version').hidden = Boolean(session);
  if ($('version-text').textContent !== text) $('version-text').textContent = text;
  $('update').textContent = button;
  $('update').hidden = !button;
}

function showVolume() {
  const v = Number($('volume').value);
  $('volume').style.setProperty('--v', `calc(9px + ${v / 100} * (100% - 18px))`); // up to the middle of the bead
  $('volume-text').textContent = v ? `${v}%` : 'Muted';
}

function render(next) {
  state = next;
  const { settings, session, recent, buds } = state;
  $('setup').hidden = Boolean(session);
  $('running').hidden = !session;
  if (document.activeElement !== $('energy')) $('energy').value = Math.round(settings.energy * 100);
  const building = Boolean(settings.buildUp && session);
  level = building ? climb(session.elapsed, settings.energy) : settings.energy;
  $('feel').textContent = `${building ? 'Now: ' : ''}${feel(level)}`;
  document.querySelector(`[name=buildUp][value=${settings.buildUp ? 'yes' : 'no'}]`).checked = true;
  $('build-hint').hidden = !settings.buildUp || building;
  $('energy-label').textContent = settings.buildUp ? 'Builds up to here' : 'Level';
  if (document.activeElement !== $('volume')) $('volume').value = Math.round(settings.volume * 100);
  showVolume();
  renderParked(state.parked);
  $('buds').textContent = budsText(buds, session);
  $('buds').hidden = !$('buds').textContent;
  document.querySelector(`[name=texture][value=${settings.texture}]`).checked = true;
  renderVersion(state.update, session);
  moveBeads();
  if (!session) return renderApps(recent);
  $('clock').textContent = session.left < 60 ? 'Almost' : `${Math.ceil(session.left / 60)} min`;
  $('now').textContent = session.step;
  $('now').hidden = !session.step;
  $('status').textContent = session.paused ? 'Paused. Take your time.'
    : session.drifted ? 'The music is waiting. Go back to your work and it opens up.'
      : session.intro && !settings.buildUp && session.elapsed < INTRO && settings.energy > 0 ? 'First session today. The drums drop in after 30 seconds.' : '';
  $('pause').textContent = session.paused ? 'Resume' : 'Pause';
}

$('setup').addEventListener('submit', (e) => {
  e.preventDefault();
  const minutes = Number($('minutes').value);
  sam.send('start', { step: $('step').value.trim(), minutes, work: [...picked] });
  $('step').value = '';
  $('ended').hidden = true;
});
for (const b of document.querySelectorAll('.step')) {
  b.addEventListener('click', () => {
    // From 27, plus goes to 30 and minus to 25.
    const by = Number(b.dataset.by), now = Number($('minutes').value) || 0;
    setMinutes((by > 0 ? Math.floor(now / 5) + 1 : Math.ceil(now / 5) - 1) * 5);
  });
}
for (const b of $('quick').querySelectorAll('button')) b.addEventListener('click', () => setMinutes(Number(b.dataset.set)));
$('minutes').addEventListener('input', showQuick);
$('park').addEventListener('click', () => sam.send('note'));
for (const r of document.querySelectorAll('[name=buildUp]')) r.addEventListener('change', () => sam.send('set', { buildUp: r.value === 'yes' }));
$('pause').addEventListener('click', () => sam.send('pause'));
$('stop').addEventListener('click', () => sam.send('stop'));
$('update').addEventListener('click', () => sam.send('update'));
$('close').addEventListener('click', () => sam.send('hide-panel'));
$('energy').addEventListener('input', (e) => sam.send('set', { energy: e.target.value / 100 }));
$('volume').addEventListener('input', (e) => { showVolume(); sam.send('set', { volume: e.target.value / 100 }); });
for (const r of document.querySelectorAll('[name=texture]')) r.addEventListener('change', () => sam.send('set', { texture: r.value }));
addEventListener('keydown', (e) => { if (e.key === 'Escape') sam.send('hide-panel'); });

let flowing = 0; // while it flows back into the sphere, what it shows stays as it was
sam.on('state', (s) => { if (flowing) state = s; else render(s); });
// See showPanel in main.js.
const whole = document.querySelector('main');
sam.on('panel-prepare', (s) => { clearTimeout(flowing); flowing = 0; render(s); sam.send('panel-ready', Math.ceil(whole.scrollHeight)); });
sam.on('panel-open', ({ x, y }) => {
  const { offsetWidth: w, offsetHeight: h } = whole;
  const near = (v, size) => `${Math.max(22, Math.min(size - 22, v))}px`;
  whole.style.setProperty('--x', near(x, w));
  whole.style.setProperty('--y', near(y - (innerHeight - h), h));
  void getComputedStyle(whole).clipPath; // start from there, even if it was closed somewhere else
  requestAnimationFrame(() => whole.classList.remove('closed'));
});
sam.on('panel-close', () => {
  whole.classList.add('closed');
  clearTimeout(flowing);
  flowing = setTimeout(() => { flowing = 0; render(state); }, 220);
});
sam.on('ended', ({ step, minutes, how }) => {
  const time = `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
  $('ended').textContent = how === 'done' ? `That's ${time}${step ? ` on "${step}"` : ''}. Stop here, or name the next step.` : 'Session ended. Start again whenever you like.';
  $('ended').hidden = false;
});
sam.snapshot().then((s) => {
  setMinutes(s.settings.minutes);
  render(s);
});

// The pool: its spikes stand as high as the drums are loud, up to where the bead is.
const pool = new Fluid.Pool($('fluid'));
const still = matchMedia('(prefers-reduced-motion: reduce)');
const shape = { height: 0, magnet: -2.3, warm: 1 };
Fluid.animate((dt, t) => {
  if (!state || !state.panelOpen) return; // nobody is looking
  const v = $('energy').value / 100;
  const drifted = state.session && (state.session.drifted || state.session.paused);
  const goal = { height: drifted ? 0 : level && 0.35 + level * 0.65, magnet: -2.15 + v * 4.3, warm: drifted ? 0 : 1 };
  for (const k of Object.keys(shape)) shape[k] += (goal[k] - shape[k]) * (still.matches ? 1 : 1 - Math.exp(-dt * 7));
  pool.draw({ ...shape, time: still.matches ? 0 : t, beat: 0 });
});

// The chosen word sits on a bead of fluid. Choose another and the bead stretches across, lets go and settles there.
class Bead {
  constructor(group, chosen) {
    this.group = group;
    this.chosen = chosen;
    this.el = document.createElement('i');
    this.el.className = 'blob';
    group.prepend(this.el);
    this.at = null;
    new ResizeObserver(() => this.move(false)).observe(group);
  }
  move(flow = true) {
    const target = this.chosen();
    this.el.hidden = !target;
    if (!target || !target.offsetWidth) { this.at = null; return; }
    const to = { x: target.offsetLeft, y: target.offsetTop, w: target.offsetWidth, h: target.offsetHeight };
    const from = this.at;
    if (from && ['x', 'y', 'w', 'h'].every((k) => from[k] === to[k])) return;
    this.at = to;
    const look = (b) => ({ transform: `translate(${b.x}px, ${b.y}px)`, width: `${b.w}px`, height: `${b.h}px` });
    Object.assign(this.el.style, look(to));
    if (!from || !flow || still.matches) return;
    const x = Math.min(from.x, to.x), right = Math.max(from.x + from.w, to.x + to.w);
    const on = Math.sign(to.x - from.x) * 4;
    this.el.animate([
      look(from),
      { ...look({ x, y: (from.y + to.y) / 2 + 4, w: right - x, h: to.h - 8 }), offset: 0.38 },
      { ...look({ x: to.x + on, y: to.y + 1, w: to.w - 3, h: to.h - 2 }), offset: 0.75 },
      look(to),
    ], { duration: 420, easing: 'cubic-bezier(.35, .1, .3, 1)' });
  }
}
const beads = [...document.querySelectorAll('.beads.one')].map((g) => new Bead(g, () => g.querySelector('input:checked')?.parentElement));
beads.push(new Bead($('quick'), () => $('quick').querySelector('[aria-pressed=true]')));
function moveBeads() { for (const b of beads) b.move(); }
document.addEventListener('change', moveBeads);
document.addEventListener('input', moveBeads);
document.addEventListener('click', moveBeads);

// Keep the window no taller than what it shows, so its empty part never blocks clicks behind it.
// It watches the parts, because the whole is capped at the window's height and could never ask for more.
const sizes = new ResizeObserver(() => sam.send('size', Math.ceil(whole.scrollHeight)));
for (const part of whole.children) sizes.observe(part);
