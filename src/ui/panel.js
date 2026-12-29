'use strict';
const $ = (id) => document.getElementById(id);
const NAMES = { 'site:instagram': 'Instagram', 'site:youtube': 'YouTube', 'site:reddit': 'Reddit', 'site:x': 'X', 'site:facebook': 'Facebook', 'site:tiktok': 'TikTok', 'site:netflix': 'Netflix', 'site:whatsapp': 'WhatsApp Web',
  'chrome.exe': 'Chrome', 'msedge.exe': 'Edge', 'code.exe': 'VS Code', 'afterfx.exe': 'After Effects', 'winword.exe': 'Word', 'powerpnt.exe': 'PowerPoint', 'explorer.exe': 'File Explorer', 'applicationframehost.exe': 'Windows app' };
const nice = (a) => NAMES[a.key] || a.label.charAt(0).toUpperCase() + a.label.slice(1);

const picked = new Set();
const seen = new Set();
let appsKey = null;
let state = null;

function feel(energy) {
  if (energy === 0) return 'None';
  if (energy <= 0.5) return 'Half-time';
  return energy < 0.8 ? 'Drum and bass' : 'Full drum and bass';
}

function renderApps(recent) {
  // Sites such as YouTube are never offered as work up front. "This is work" can still allow one.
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
    text.textContent = nice(a);
    label.append(box, text);
    return label;
  }));
  hint();
}
function hint() {
  $('apps-hint').textContent = !appsKey ? 'Open the apps you need and they will show up here.'
    : picked.size ? '' : 'None picked, so only leaving the computer counts as drifting.';
}

function minutesLeft(s) {
  const m = Math.ceil(s.left / 60);
  return s.left < 60 ? 'Less than a minute left' : `${m} ${m === 1 ? 'minute' : 'minutes'} left`;
}

function render(next) {
  state = next;
  const { settings, session, recent } = state;
  $('setup').hidden = Boolean(session);
  $('running').hidden = !session;
  if (document.activeElement !== $('energy')) $('energy').value = Math.round(settings.energy * 100);
  $('feel').textContent = feel(settings.energy);
  document.querySelector(`[name=texture][value=${settings.texture}]`).checked = true;
  if (!session) return renderApps(recent);

  $('now').textContent = session.step || 'Focus session';
  $('status').textContent = session.paused ? 'Paused. Take your time.'
    : session.drifted ? 'The drums are waiting. Go back to your work and they drop in.'
      : minutesLeft(session);
  $('pause').textContent = session.paused ? 'Resume' : 'Pause';
  $('allow').hidden = !session.away || session.paused;
  if (session.away) $('allow').textContent = `${nice(session.away)} is work today`;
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
$('close').addEventListener('click', () => sam.send('hide-panel'));
$('allow').addEventListener('click', () => state.session.away && sam.send('allow', state.session.away.key));
$('energy').addEventListener('input', (e) => { sam.send('set', { energy: e.target.value / 100 }); });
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
// Keep the window no taller than what it shows, so its empty part never blocks clicks behind it.
new ResizeObserver(() => sam.send('size', Math.ceil(document.querySelector('main').scrollHeight) + 2)).observe(document.querySelector('main'));
