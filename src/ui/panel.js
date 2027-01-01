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

let count = null;
/** Newest first. Only what is new or gone changes, so nothing jumps while you look at it. */
function renderParked(parked) {
  const list = $('parked-list');
  const there = new Map([...list.children].map((li) => [li.dataset.id, li]));
  for (const p of parked) {
    if (there.delete(String(p.id))) continue;
    const li = parkedItem(p);
    list.prepend(li);
    if (count !== null) fold(li, true);
  }
  for (const li of there.values()) if (!li.classList.contains('ticked')) li.remove();
  if (count === parked.length) return;
  $('count').textContent = parked.length ? `${parked.length} waiting` : 'None waiting';
  if (count !== null && !still.matches) $('count').animate([{ transform: 'scale(1)' }, { transform: 'scale(1.22)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'cubic-bezier(.3, 0, .2, 1)' });
  count = parked.length;
}
function parkedItem(p) {
  const li = document.createElement('li'), label = document.createElement('label'), box = document.createElement('input'), text = document.createElement('span');
  li.dataset.id = p.id;
  text.textContent = p.text;
  box.type = 'checkbox';
  // It is crossed out first, then the ones below move up into its place.
  box.addEventListener('change', () => {
    li.classList.add('ticked');
    li.inert = true;
    sam.send('unpark', p.id);
    setTimeout(() => fold(li, false), still.matches ? 0 : 380);
  });
  label.append(box, text);
  const use = document.createElement('button');
  use.type = 'button';
  use.className = 'use';
  use.textContent = 'Do now';
  use.setAttribute('aria-label', `Do now: ${p.text}`);
  use.addEventListener('click', () => {
    fly(text, p.text, $('step'));
    sheet(null);
    $('step').value = p.text;
    $('step').focus();
  });
  li.append(label, use);
  return li;
}
/** Opens up room for a line, or closes it and takes the line away. */
function fold(li, open) {
  if (still.matches) { if (!open) li.remove(); return; }
  const shut = { height: '0px', opacity: 0, borderBottomWidth: '0px' }, full = { height: `${li.offsetHeight}px`, opacity: 1 };
  const move = li.animate(open ? [shut, full] : [full, shut], { duration: 280, easing: 'cubic-bezier(.3, 0, .1, 1)', fill: open ? 'none' : 'forwards' });
  if (!open) move.onfinish = () => li.remove();
}

/** Slides one of the two sheets up over the panel, or with null puts it away. */
let sheetOpen = null;
function sheet(name, focus = true) {
  const before = sheetOpen;
  if (name === before) return;
  sheetOpen = name;
  whole.classList.toggle('covered', Boolean(name));
  $('all').inert = Boolean(name);
  for (const s of document.querySelectorAll('.sheet')) {
    const on = s.id === `sheet-${name}`;
    s.classList.toggle('open', on);
    s.inert = !on;
  }
  moveDrops();
  if (!focus) return;
  if (name) $(`sheet-${name}`).querySelector('.done').focus({ focusVisible: false, preventScroll: true });
  else $(`open-${before}`).focus({ focusVisible: false, preventScroll: true });
}

/** Carries words from one place in the panel to another, so you see where they went. */
function fly(from, text, to) {
  if (still.matches) return;
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect(), top = whole.getBoundingClientRect();
  const ghost = document.createElement('p');
  ghost.className = 'ghost';
  ghost.textContent = text;
  ghost.style.cssText = `left: ${b.left - top.left}px; top: ${b.top - top.top + 8}px; max-width: ${b.width}px; overflow: hidden;`;
  whole.append(ghost);
  to.style.color = 'transparent';
  ghost.animate([
    { transform: `translate(${a.left - b.left}px, ${a.top - b.top - 10}px)`, fontSize: '14px' },
    { transform: 'none', fontSize: '19px' },
  ], { duration: 420, easing: 'cubic-bezier(.3, 0, .1, 1)' }).finished.finally(() => { ghost.remove(); to.style.color = ''; });
}

let drawn = null; // how many of today's drops are there already
function renderToday(sessions) {
  const total = sessions.reduce((n, s) => n + s.minutes, 0), returns = sessions.reduce((n, s) => n + s.returns, 0);
  if (drawn === sessions.length) return;
  $('drops').replaceChildren(...sessions.slice(-6).map((s, i, shown) => {
    const drop = document.createElement('i');
    drop.style.width = drop.style.height = `${Math.round(Math.max(7, Math.min(19, 3 + Math.sqrt(s.minutes) * 1.9)))}px`;
    if (drawn !== null && sessions.length > drawn && i === shown.length - 1) drop.className = 'new';
    return drop;
  }));
  drawn = sessions.length;
  $('total').textContent = !total && !sessions.length ? 'No sessions yet' : `${total < 60 ? `${total} min` : inHours(total)}${returns ? `, came back ${returns === 1 ? 'once' : returns === 2 ? 'twice' : `${returns} times`}` : ''}`;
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

/** About the earphones, which during a session stands where the version is otherwise. */
function budsText(b, session) {
  if (!b || !session) return '';
  if (!b.ok) return `Couldn't switch ${b.name}. Is another app using it?`;
  return b.mode === 'cancel' ? `${b.name}: noise cancelling on` : `${b.name}: you can hear the room`;
}

function renderVersion({ status, version, current }, session, buds) {
  const about = budsText(buds, session);
  const [text, button] = about ? [about, ''] : status === 'ready' && session ? [`Version ${version} is ready for after this session`, ''] : {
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
  $('version').classList.toggle('ready', status === 'ready' && !session);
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
  setMotion(settings.motion);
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
  document.querySelector(`[name=motion][value=${settings.motion ? 'yes' : 'no'}]`).checked = true;
  $('energy').disabled = rest;
  $('levels').classList.toggle('resting', rest);
  if (document.activeElement !== $('volume')) $('volume').value = Math.round(settings.volume * 100);
  showVolume();
  document.querySelector(`[name=texture][value=${settings.texture}]`).checked = true;
  $('sound-text').textContent = `${{ rain: 'Rain', pink: 'Pink noise', none: 'No rain' }[settings.texture]}, ${settings.buildUp ? 'drums build' : 'steady drums'}`;
  renderParked(state.parked);
  renderVersion(state.update, session, buds);
  renderToday(state.today || []);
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
  $('now').textContent = rest ? 'Break' : session.step || 'In session';
  $('more10').hidden = $('stop').hidden = rest;
  $('status').textContent = rest ? 'Stand up, get some water.'
    : session.paused ? 'Paused. This never counts as drifting.'
    : session.drifted ? `Go back to your work and the ${settings.energy > 0 ? 'drums drop in' : 'music opens up'}.`
      : session.intro && !settings.buildUp && session.elapsed < INTRO && settings.energy > 0 ? 'The drums come in after 30 seconds.' : '';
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
for (const r of document.querySelectorAll('[name=motion]')) r.addEventListener('change', () => sam.send('set', { motion: r.value === 'yes' }));
for (const r of document.querySelectorAll('[name=buildUp]')) r.addEventListener('change', () => sam.send('set', { buildUp: r.value === 'yes' }));
$('pause').addEventListener('click', () => sam.send(state.session && state.session.rest ? 'stop' : 'pause'));
$('stop').addEventListener('click', () => sam.send('stop'));
$('update').addEventListener('click', () => sam.send('update'));
$('close').addEventListener('click', () => sam.send('hide-panel'));
$('energy').addEventListener('input', (e) => { groove(e.target); sam.send('set', { energy: e.target.value / 100 }); });
$('volume').addEventListener('input', (e) => { showVolume(); sam.send('set', { volume: e.target.value / 100 }); });
for (const r of document.querySelectorAll('[name=texture]')) r.addEventListener('change', () => sam.send('set', { texture: r.value }));
for (const name of ['parked', 'sound']) $(`open-${name}`).addEventListener('click', (e) => { e.stopPropagation(); sheet(name); });
for (const b of document.querySelectorAll('.done')) b.addEventListener('click', () => sheet(null));
document.addEventListener('click', (e) => { if (sheetOpen && !e.target.closest('.sheet, .ghost')) sheet(null); }); // beside it
addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (sheetOpen) sheet(null); else sam.send('hide-panel'); } });
// The apps stand in one line after a session, and a mouse wheel only goes up and down.
$('apps').addEventListener('wheel', (e) => { $('apps').scrollLeft += e.deltaY; }, { passive: true });

let flowing = 0; // while it flows back into the sphere, what it shows stays as it was
sam.on('state', (s) => {
  if (flowing || !s.panelOpen) state = s; // nobody sees it, and it fills itself in again before it opens
  else render(s);
  drawing.wake();
});
// See showPanel in main.js.
const whole = document.querySelector('main');
let behind = null;
let settling = 0;
sam.on('panel-prepare', (s) => {
  clearTimeout(flowing);
  if (flowing) tidy(); // it was still pouring back
  flowing = 0;
  behind = s.glass;
  paint();
  render(s);
  const calm = s.session && (s.session.drifted || s.session.paused || s.session.rest);
  shape.warm = calm ? 0 : 1; // it opens in the right light
  place();
  shine(shape.hours, shape.warm, calm || !s.session ? 0.8 : 0.9, 0);
  sam.send('panel-ready');
});
sam.on('panel-open', ({ x, y, asked }) => {
  const { offsetWidth: w, offsetHeight: h } = whole;
  const near = (v, size) => `${Math.max(22, Math.min(size - 22, v))}px`;
  whole.classList.add('placing'); // being put where the ball is now is not something to animate
  whole.style.setProperty('--x', near(x, w));
  whole.style.setProperty('--y', near(y, h));
  whole.style.setProperty('--w', `${w}px`);
  whole.style.setProperty('--h', `${h}px`);
  place();
  clearTimeout(settling);
  whole.classList.remove('there');
  settling = setTimeout(() => whole.classList.add('there'), 700);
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
  clearTimeout(settling);
  whole.classList.remove('there');
  void getComputedStyle(whole).clipPath;
  whole.classList.add('closed');
  clearTimeout(flowing);
  flowing = setTimeout(() => {
    flowing = 0;
    tidy();
    render(state);
  }, 270);
});
function tidy() {
  forget();
  sheet(null, false);
}
let celebrate = false; // the time ran out: Sam has come all the way round
/** Clears what was said about the session before. */
function forget() {
  $('next').hidden = true;
  say('First small step', false);
}
function say(words, news) {
  $('step-label').textContent = words;
  $('step-label').classList.toggle('news', news);
}
sam.on('ended', ({ step, minutes, how, rest }) => {
  const time = `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`, done = how === 'done';
  clearTimeout(flowing);
  flowing = 0;
  celebrate = done && !rest;
  sheet(null, false);
  forget();
  if (rest) say(done ? "Break's over. Where you left off:" : 'Where you left off:', true);
  else if (minutes || done) say(`${time} ${done ? 'done' : 'in'}. What's next?`, true);
  $('next').hidden = !done || rest;
  if (rest) $('step').value = step; // one press of Enter and it goes on
});
sam.snapshot().then((s) => {
  setMinutes(s.settings.minutes);
  render(s);
  drawing.wake();
});

// The ring: how far round it goes is the time, how high it stands is the drums. One turn is an hour.
const ring = new Fluid.Ring($('ring'));
const dark = matchMedia('(prefers-color-scheme: dark)');
let ground = [];
/** The glass, and the colour that the fluid on it picks up. */
function paint() { ground = Glass.see(behind, dark.matches); lit = ''; }
let lit = ''; // how the glass was last drawn
function place() { whole.style.setProperty('--ring', `${$('dish').offsetTop + $('dish').offsetHeight / 2}px`); }
paint();
place();
shine(0, 1, 0.8, 0);
dark.addEventListener('change', () => { paint(); drawing.wake(); });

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
  shine(hours, warm, session && !away ? 0.9 : 0.8, session && !away ? 0.42 + beats[0] * 0.58 : 0.45);
  const rate = held || shape.wait > -1.2 ? 60 : playing ? 32 : 20;
  slow = dt > 2.2 / rate ? slow + 1 : Math.max(0, slow - 1);
  if (slow > 12) { slow = -1e9; ring.coarser(); }
  return still.matches ? 4 : rate;
});

/** The fluid lights the glass behind it, most of all where Sam is, and the kick makes it flare. */
function shine(hours, warm, all, here) {
  const size = $('dish').offsetWidth, a = hours * 2 * Math.PI, far = size / Fluid.Ring.VIEW;
  // In small steps, so that it only draws while the light is really changing.
  const look = { y: $('dish').offsetTop + size / 2, size, warm: Math.round(warm * 32) / 32, bright: all };
  if (lit !== JSON.stringify(look)) { lit = JSON.stringify(look); Glass.light($('glass'), look); }
  $('spark').style.opacity = (here * warm).toFixed(3);
  $('spark').style.transform = `translate(${(Math.sin(a) * far).toFixed(1)}px, ${(-Math.cos(a) * far).toFixed(1)}px)`;
}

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
