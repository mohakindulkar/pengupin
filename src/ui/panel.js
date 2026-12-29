'use strict';
const $ = (id) => document.getElementById(id);
const picked = new Set();
const seen = new Set();
let appsKey = null;
let state = null;

function feel(energy) {
  if (energy === 0) return 'Calm, no drums';
  if (energy <= 0.5) return 'Half-time';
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
    latest: [`Version ${current} is the latest.`, ''],
    downloading: [`Downloading version ${version}…`, ''],
    ready: [`Version ${version} is ready.`, 'Restart to update'],
    failed: ["Couldn't check. Are you online?", 'Try again'],
  }[status];
  $('version').hidden = Boolean(session);
  if ($('version-text').textContent !== text) $('version-text').textContent = text;
  $('update').textContent = button;
  $('update').hidden = !button;
}

function render(next) {
  state = next;
  const { settings, session, recent, buds } = state;
  $('setup').hidden = Boolean(session);
  $('running').hidden = !session;
  if (document.activeElement !== $('energy')) $('energy').value = Math.round(settings.energy * 100);
  $('feel').textContent = feel(settings.energy);
  $('buds').textContent = budsText(buds, session);
  $('buds').hidden = !$('buds').textContent;
  document.querySelector(`[name=texture][value=${settings.texture}]`).checked = true;
  renderVersion(state.update, session);
  if (!session) return renderApps(recent);
  $('clock').textContent = session.left < 60 ? 'Almost' : `${Math.ceil(session.left / 60)} min`;
  $('now').textContent = session.step;
  $('now').hidden = !session.step;
  $('status').textContent = session.paused ? 'Paused. Take your time.'
    : session.drifted ? 'The music is waiting. Go back to your work and it opens up.'
      : session.intro && session.elapsed < INTRO && settings.energy > 0 ? 'First session today. The drums drop in after 30 seconds.' : '';
  $('pause').textContent = session.paused ? 'Resume' : 'Pause';
}

$('setup').addEventListener('submit', (e) => {
  e.preventDefault();
  const minutes = Number(document.querySelector('[name=minutes]:checked').value);
  sam.send('start', { step: $('step').value.trim(), minutes, work: [...picked] });
  $('step').value = '';
  $('ended').hidden = true;
});
$('pause').addEventListener('click', () => sam.send('pause'));
$('stop').addEventListener('click', () => sam.send('stop'));
$('update').addEventListener('click', () => sam.send('update'));
$('close').addEventListener('click', () => sam.send('hide-panel'));
$('energy').addEventListener('input', (e) => sam.send('set', { energy: e.target.value / 100 }));
for (const r of document.querySelectorAll('[name=texture]')) r.addEventListener('change', () => sam.send('set', { texture: r.value }));
addEventListener('keydown', (e) => { if (e.key === 'Escape') sam.send('hide-panel'); });

sam.on('state', render);
sam.on('ended', ({ step, minutes, how }) => {
  const time = `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
  $('ended').textContent = how === 'done' ? `That's ${time}${step ? ` on "${step}"` : ''}. Stop here, or name the next step.` : 'Session ended. Start again whenever you like.';
  $('ended').hidden = false;
});
sam.snapshot().then((s) => {
  const m = [10, 25, 50].includes(s.settings.minutes) ? s.settings.minutes : 25;
  document.querySelector(`[name=minutes][value="${m}"]`).checked = true;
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
  const goal = { height: drifted ? 0 : v && 0.35 + v * 0.65, magnet: -2.15 + v * 4.3, warm: drifted ? 0 : 1 };
  for (const k of Object.keys(shape)) shape[k] += (goal[k] - shape[k]) * (still.matches ? 1 : 1 - Math.exp(-dt * 7));
  pool.draw({ ...shape, time: still.matches ? 0 : t, beat: 0 });
});

// Keep the window no taller than what it shows, so its empty part never blocks clicks behind it.
// It watches the parts, because the whole is capped at the window's height and could never ask for more.
const whole = document.querySelector('main');
const sizes = new ResizeObserver(() => sam.send('size', Math.ceil(whole.scrollHeight)));
for (const part of whole.children) sizes.observe(part);
