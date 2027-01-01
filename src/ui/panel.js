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
  if (energy <= 0.5) return 'In between';
  return energy < 0.8 ? 'Drum and bass' : 'Full power';
}
const lower = (words) => words.charAt(0).toLowerCase() + words.slice(1);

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
  $('apps-hint').textContent = !appsKey ? 'Open the apps you need and they show up here.'
    : picked.size ? '' : 'Nothing picked, so only stepping away counts as drifting.';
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
    const use = document.createElement('button');
    use.type = 'button';
    use.className = 'use';
    use.textContent = 'Do now';
    use.setAttribute('aria-label', `Do now: ${p.text}`);
    use.addEventListener('click', () => {
      fly(label, p.text, $('step'));
      $('step').value = p.text;
      $('step').focus();
    });
    item.append(label, use);
    return item;
  }));
}

/** Carries words from one place in the panel to another, so you see where they went. */
function fly(from, text, to) {
  if (still.matches) return;
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect(), top = whole.getBoundingClientRect();
  const ghost = document.createElement('p');
  ghost.className = 'ghost';
  ghost.textContent = text;
  ghost.style.cssText = `left: ${b.left - top.left}px; top: ${b.top - top.top + 8 + whole.scrollTop}px; max-width: ${b.width}px; overflow: hidden;`;
  whole.append(ghost);
  to.style.color = 'transparent';
  ghost.animate([
    { transform: `translate(${a.left + 26 - b.left}px, ${a.top - b.top - 2}px)`, fontSize: '14px' },
    { transform: 'none', fontSize: '19px' },
  ], { duration: 420, easing: 'cubic-bezier(.3, 0, .1, 1)' }).finished.finally(() => { ghost.remove(); to.style.color = ''; });
}

let drawn = null; // how many of today's drops are there already
function renderToday(sessions) {
  const total = sessions.reduce((n, s) => n + s.minutes, 0), returns = sessions.reduce((n, s) => n + s.returns, 0);
  $('today').hidden = !sessions.length;
  if (drawn === sessions.length) return;
  $('drops').replaceChildren(...sessions.slice(-6).map((s, i, shown) => {
    const drop = document.createElement('i');
    drop.style.width = drop.style.height = `${Math.round(Math.max(7, Math.min(19, 3 + Math.sqrt(s.minutes) * 1.9)))}px`;
    if (drawn !== null && sessions.length > drawn && i === shown.length - 1) drop.className = 'new';
    return drop;
  }));
  drawn = sessions.length;
  $('total').textContent = `${total < 60 ? `${total} min` : inHours(total)}${returns ? `, came back ${returns === 1 ? 'once' : returns === 2 ? 'twice' : `${returns} times`}` : ''}`;
}

/** Any length from 1 minute to 4 hours. */
function setMinutes(m) {
  const next = String(Math.max(1, Math.min(240, Math.round(m))));
  if (next === $('minutes').value) return;
  $('minutes').value = next;
  showLength();
}
function inHours(m) {
  const h = Math.floor(m / 60), rest = m % 60;
  return rest ? `${h} h ${rest} min` : `${h} ${h === 1 ? 'hour' : 'hours'}`;
}
function showLength() {
  const m = Number($('minutes').value);
  light(m);
  $('unit').textContent = $('minutes').validity.valid ? (m > 60 ? inHours(m) : m === 1 ? 'minute' : 'minutes') : '1 to 240 minutes';
}
/** Darkens the marks that the time has passed. */
function light(minutes) {
  document.querySelectorAll('#marks path').forEach((p, i) => p.classList.toggle('on', i > 0 && i * 5 <= minutes));
}
/** The next multiple of five: from 27, up goes to 30 and down to 25. */
function nudge(by) {
  const now = Number($('minutes').value) || 0;
  setMinutes((by > 0 ? Math.floor(now / 5) + 1 : Math.ceil(now / 5) - 1) * 5);
}

function budsText(b, session) {
  if (!b || !session) return '';
  if (!b.ok) return `Couldn't switch ${b.name}. Check that no other app is controlling it.`;
  return b.mode === 'cancel' ? `${b.name}: noise cancelling on` : `${b.name}: you can hear the room`;
}

function renderVersion({ status, version, current }, session) {
  const [text, button] = {
    off: [`Version ${current}`, ''],
    idle: [`Version ${current}`, 'Check for updates'],
    checking: ['Checking for a new version…', ''],
    latest: [`Version ${current} is the latest`, 'Check again'],
    downloading: [`Downloading version ${version}…`, ''],
    ready: [`Version ${version} is ready`, 'Restart to update'],
    none: [`Version ${current}. Nothing newer is out yet.`, 'Check again'],
    offline: ["Can't reach GitHub. Are you online?", 'Try again'],
    failed: ["The update check didn't work.", 'Try again'],
  }[status];
  $('version').hidden = Boolean(session);
  $('version').classList.toggle('ready', status === 'ready');
  if ($('version-text').textContent !== text) $('version-text').textContent = text;
  $('update').textContent = button;
  $('update').hidden = !button;
}

/** Draws a slider's groove up to the middle of its drop. */
function groove(input) { input.style.setProperty('--v', `calc(10px + ${input.value / 100} * (100% - 20px))`); }
function showVolume() {
  const v = Number($('volume').value);
  groove($('volume'));
  $('volume-text').textContent = v ? `${v}%` : 'Muted';
}

/** How much is left, as big and as small words. */
function clock(left) {
  const m = Math.ceil(left / 60);
  if (left < 60) return ['1', 'last minute'];
  return m < 60 ? [`${m}`, 'minutes left'] : [`${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`, 'hours left'];
}

function render(next) {
  state = next;
  const { settings, session, recent, buds } = state;
  const rest = Boolean(session && session.rest);
  whole.classList.toggle('working', Boolean(session));
  for (const e of document.querySelectorAll('.if-setup')) e.hidden = Boolean(session);
  for (const e of document.querySelectorAll('.if-session')) e.hidden = !session;
  if (document.activeElement !== $('energy')) $('energy').value = Math.round(settings.energy * 100);
  groove($('energy'));
  const building = Boolean(settings.buildUp && session);
  level = rest ? 0 : building ? climb(session.elapsed, settings.energy) : settings.energy;
  $('feel').textContent = building ? `Now ${lower(feel(level))}` : settings.buildUp && level ? `Up to ${lower(feel(level))}` : feel(level);
  document.querySelector(`[name=buildUp][value=${settings.buildUp ? 'yes' : 'no'}]`).checked = true;
  $('build-hint').hidden = !settings.buildUp;
  $('sound').classList.toggle('resting', rest);
  if (document.activeElement !== $('volume')) $('volume').value = Math.round(settings.volume * 100);
  showVolume();
  document.querySelector(`[name=texture][value=${settings.texture}]`).checked = true;
  $('extras-text').textContent = `${{ rain: 'Rain', pink: 'Pink noise', none: 'Nothing' }[settings.texture]} underneath, ${settings.buildUp ? 'drums build up' : 'steady drums'}`;
  renderParked(state.parked);
  $('buds').textContent = budsText(buds, session);
  $('buds').hidden = !$('buds').textContent;
  renderVersion(state.update, session);
  renderToday(state.today || []);
  $('today').hidden ||= Boolean(session);
  moveDrops();
  if (!session) { light(Number($('minutes').value)); return renderApps(recent); }
  const [big, small] = clock(session.left);
  light(session.left / 60);
  if ($('clock').textContent !== big) {
    $('clock').textContent = big;
    if (!still.matches) $('clock').animate([{ transform: 'translateY(-.3em)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(.2, 1.3, .4, 1)' });
  }
  $('clock').classList.toggle('long', big.length > 2);
  $('left').textContent = small;
  $('now').textContent = rest ? 'Break' : session.step;
  $('now').hidden = !$('now').textContent;
  $('more10').hidden = $('stop').hidden = rest;
  $('status').textContent = rest ? 'Stand up, get some water. Nothing counts as drifting.'
    : session.paused ? 'Paused. This never counts as drifting.'
    : session.drifted ? `Waiting for you. Go back to your work and ${settings.energy > 0 ? 'the drums drop in' : 'the music opens up'}.`
      : session.intro && !settings.buildUp && session.elapsed < INTRO && settings.energy > 0 ? 'First session today, so 30 seconds without drums.' : '';
  $('pause').textContent = rest ? 'Back to work' : session.paused ? 'Resume' : 'Pause';
}

$('setup').addEventListener('submit', (e) => {
  e.preventDefault();
  const minutes = Number($('minutes').value);
  sam.send('start', { step: $('step').value.trim(), minutes, work: [...picked] });
  $('step').value = '';
  forget();
});
$('longer').addEventListener('click', () => { forget(); sam.send('more'); });
$('rest').addEventListener('click', () => { forget(); sam.send('break'); });
$('more10').addEventListener('click', () => sam.send('more'));
$('minutes').addEventListener('input', showLength);
$('minutes').addEventListener('focus', () => $('minutes').select());
$('minutes').addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
  e.preventDefault();
  nudge(e.key === 'ArrowUp' ? 1 : -1);
});
$('park').addEventListener('click', () => sam.send('note'));
for (const r of document.querySelectorAll('[name=buildUp]')) r.addEventListener('change', () => sam.send('set', { buildUp: r.value === 'yes' }));
$('pause').addEventListener('click', () => sam.send(state.session && state.session.rest ? 'stop' : 'pause'));
$('stop').addEventListener('click', () => sam.send('stop'));
$('update').addEventListener('click', () => sam.send('update'));
$('close').addEventListener('click', () => sam.send('hide-panel'));
$('energy').addEventListener('input', (e) => { groove(e.target); sam.send('set', { energy: e.target.value / 100 }); });
$('volume').addEventListener('input', (e) => { showVolume(); sam.send('set', { volume: e.target.value / 100 }); });
for (const r of document.querySelectorAll('[name=texture]')) r.addEventListener('change', () => sam.send('set', { texture: r.value }));
addEventListener('keydown', (e) => { if (e.key === 'Escape') sam.send('hide-panel'); });

let flowing = 0; // while it flows back into the sphere, what it shows stays as it was
sam.on('state', (s) => {
  if (flowing || !s.panelOpen) state = s; // nobody sees it, and it fills itself in again before it opens
  else render(s);
  drawing.wake();
});
// See showPanel in main.js.
const whole = document.querySelector('main');
sam.on('panel-prepare', (s) => { clearTimeout(flowing); flowing = 0; render(s); tall = measure(); sam.send('panel-ready', tall); });
sam.on('panel-open', ({ x, y, asked }) => {
  const { offsetWidth: w, offsetHeight: h } = whole;
  const near = (v, size) => `${Math.max(22, Math.min(size - 22, v))}px`;
  whole.classList.add('placing'); // being put where the ball is now is not something to animate
  whole.style.setProperty('--x', near(x, w));
  whole.style.setProperty('--y', near(y - (innerHeight - h), h));
  whole.style.setProperty('--w', `${w}px`);
  whole.style.setProperty('--h', `${h}px`);
  const dish = $('dish');
  whole.style.setProperty('--ring', `${dish.offsetTop + dish.offsetHeight / 2}px`);
  void [whole, $('flood')].map((e) => getComputedStyle(e).clipPath);
  whole.classList.remove('placing');
  requestAnimationFrame(() => whole.classList.remove('closed'));
  if (!state.session && asked) $('step').focus(); // click the sphere, type, Enter. Never when it opens by itself: they may be typing elsewhere
  shape.hours = 0; // Sam rolls out to where it belongs
  shape.wait = celebrate ? 0.9 : 0.18;
  shape.burst = celebrate ? 1 : 0;
  celebrate = false;
  drawing.wake();
});
sam.on('panel-close', () => {
  whole.classList.add('closed');
  clearTimeout(flowing);
  flowing = setTimeout(() => {
    flowing = 0;
    forget();
    $('extras').open = false; // so that it always opens at its smallest
    render(state);
  }, 270);
});
let celebrate = false; // the time ran out: Sam has come all the way round
/** Clears what was said about the session before. */
function forget() {
  $('ended').hidden = true;
  $('step-label').textContent = 'First small step';
}
sam.on('ended', ({ step, minutes, how, rest }) => {
  const time = `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`, done = how === 'done';
  clearTimeout(flowing);
  flowing = 0;
  celebrate = done && !rest;
  $('ended-text').textContent = rest ? (done ? "Break's over." : '') : done ? `${time} done.` : minutes ? `You stopped after ${time}.` : '';
  $('ended').hidden = !$('ended-text').textContent;
  $('next').hidden = !done || rest;
  $('step-label').textContent = rest && step ? 'Pick up where you left off' : done && !rest ? 'Next small step' : 'First small step';
  if (rest) $('step').value = step; // one press of Enter and it goes on
});
sam.snapshot().then((s) => {
  setMinutes(s.settings.minutes);
  render(s);
  drawing.wake();
});

// The ring: how far round it goes is the time, how high it stands is the drums. One turn is an hour.
const ring = new Fluid.Ring($('ring'));
const still = matchMedia('(prefers-reduced-motion: reduce)');
const dark = matchMedia('(prefers-color-scheme: dark)');
let ground = [];
function readGround() {
  const hex = getComputedStyle(document.documentElement).getPropertyValue('--steel').trim();
  ground = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
}
readGround();
dark.addEventListener('change', readGround);

const shape = { height: 0, hours: 0, grip: 0, warm: 1, wait: 0, burst: 0 };
let heard = [0, 0, 0]; // kick, snare and hats, as the sphere hears them
let held = null; // while the ring is pulled: { angle, minutes }, where the hand was and the time before it is rounded
let slow = 0;
const beats = [0, 0, 0];
sam.on('beat', (b) => { heard = b; });
const drawing = Fluid.animate((dt, t) => {
  if (!state || (!state.panelOpen && !flowing)) return 0; // nobody is looking
  const { session } = state;
  const away = session && (session.drifted || session.paused);
  const ease = (k, to, speed) => { shape[k] += (to - shape[k]) * (still.matches ? 1 : 1 - Math.exp(-dt * speed)); };
  ease('height', away || !level ? 0 : 0.3 + level * 0.7, 6);
  ease('warm', away || (session && session.rest) ? 0 : 1, 5);
  ease('grip', held ? 1 : 0, 16);
  shape.wait = still.matches ? 0 : shape.wait - dt;
  if (shape.wait <= 0) ease('hours', (session ? session.left / 60 : Number($('minutes').value) || 0) / 60, held ? 26 : 7);
  shape.burst *= Math.exp(-dt * 1.8);
  const playing = session && !away && !still.matches;
  for (const i of [0, 1, 2]) beats[i] += ((playing ? heard[i] : 0.35) - beats[i]) * (1 - Math.exp(-dt * 30));
  const { hours, grip, warm, height, burst } = shape;
  ring.draw({ hours: Math.max(0, hours), grip, warm, height: Math.min(1.5, height + burst), beats, ground, time: still.matches ? 0 : t });
  const rate = playing || held || shape.wait > -1.2 ? 32 : 20;
  slow = dt > 2.2 / rate ? slow + 1 : Math.max(0, slow - 1);
  if (slow > 12) { slow = -1e9; ring.coarser(); }
  return still.matches ? 4 : rate;
});

// Twelve marks, five minutes apart, and a cross where the hour begins and ends.
$('marks').innerHTML = [...Array(12).keys()].map((i) => {
  const [x, y] = [Math.sin((i * Math.PI) / 6), -Math.cos((i * Math.PI) / 6)];
  return i ? `<path d="M${x * 127} ${y * 127}L${x * 132} ${y * 132}"/>` : '<path class="sam" d="M-4 -133L4 -125M4 -133L-4 -125"/>';
}).join('');

// Pull the ring round to set the time. Past the top it goes on into the next hour.
function hand(e) {
  const box = $('dish').getBoundingClientRect();
  const x = e.clientX - box.left - box.width / 2, y = e.clientY - box.top - box.height / 2;
  return { far: Math.hypot(x, y) / (box.width / Fluid.Ring.VIEW), angle: (Math.atan2(x, -y) / (2 * Math.PI) + 1) % 1 };
}
/** Settles on the nearest five minutes, with a small kick at each. */
function pull() {
  const before = $('minutes').value;
  setMinutes(Math.max(5, Math.round(held.minutes / 5) * 5));
  if ($('minutes').value !== before && !still.matches) $('minutes').animate([{ transform: 'scale(1.09)' }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
}
const onRing = (h) => !state?.session && h.far > 0.72 && h.far < 1.36;
$('dish').addEventListener('pointerdown', (e) => {
  const h = hand(e);
  if (e.button !== 0 || !onRing(h)) return;
  const now = Number($('minutes').value) || 0;
  const lap = Math.floor(Math.max(0, now - 1) / 60) * 60;
  held = { angle: h.angle, minutes: lap + h.angle * 60 };
  $('dish').setPointerCapture(e.pointerId);
  $('dish').classList.add('held');
  pull();
  e.preventDefault(); // what was being typed in stays in focus
});
$('dish').addEventListener('pointermove', (e) => {
  const h = hand(e);
  if (!held) { $('dish').classList.toggle('hand', onRing(h)); return; }
  const by = ((h.angle - held.angle + 1.5) % 1) - 0.5;
  held = { angle: h.angle, minutes: Math.max(0, Math.min(240, held.minutes + by * 60)) };
  pull();
});
for (const end of ['pointerup', 'pointercancel']) $('dish').addEventListener(end, () => { held = null; $('dish').classList.remove('held'); });
$('dish').addEventListener('wheel', (e) => { if (!state?.session) nudge(-Math.sign(e.deltaY)); }, { passive: true });

// The chosen word sits on a drop of fluid. Choose another and the drop stretches across, lets go and settles there.
class Drop {
  constructor(group, chosen) {
    this.group = group;
    this.chosen = chosen;
    this.el = document.createElement('i');
    this.el.className = 'drop';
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
const drops = [...document.querySelectorAll('.choices.one')].map((g) => new Drop(g, () => g.querySelector('input:checked')?.parentElement));
function moveDrops() { for (const d of drops) d.move(); }
document.addEventListener('change', moveDrops);

// Keep the window no taller than what it shows, so its empty part never blocks clicks behind it.
// In view it grows and shrinks smoothly: the window takes the larger size first, and the panel moves inside it.
let tall = 0;
let growing = null;
/** How tall it has to be. When that is more than the screen has, it changes to its compact form. */
function measure() {
  whole.classList.remove('tight');
  if ($('all').offsetHeight > screen.availHeight) whole.classList.add('tight');
  return $('all').offsetHeight;
}
new ResizeObserver(() => {
  const from = growing ? whole.offsetHeight : tall, to = measure();
  if (to === tall || !to) return;
  tall = to;
  if (growing) growing.cancel();
  growing = null;
  if (whole.classList.contains('closed') || still.matches || !from) return sam.send('size', to);
  if (to > from) sam.send('size', to);
  growing = whole.animate([{ height: `${from}px`, overflow: 'hidden' }, { height: `${to}px`, overflow: 'hidden' }], { duration: 260, easing: 'cubic-bezier(.3, 0, .1, 1)' });
  growing.onfinish = () => { growing = null; sam.send('size', to); };
}).observe($('all'));
