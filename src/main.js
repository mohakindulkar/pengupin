'use strict';
const { app, BrowserWindow, ipcMain, Menu, Tray, nativeImage, powerMonitor, screen, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { DriftDetector, identify } = require('./drift');
const { foreground, openWindows } = require('./foreground');

const SPHERE = { width: 150, height: 150 };
const PANEL = { width: 340, height: 560 }; // height follows the content
const file = (name) => path.join(app.getPath('userData'), name);

let sphere, panel, tray;
let settings = { energy: 0.7, minutes: 25, texture: 'rain', reactions: true, speed: 'normal' };
let session = null; // { step, minutes, elapsed, paused, detector }
let recent = []; // apps seen in front, newest first, in memory only
let lastTick = Date.now();

function loadSettings() {
  try { settings = { ...settings, ...JSON.parse(fs.readFileSync(file('settings.json'), 'utf8')) }; } catch { /* first run */ }
}
function saveSettings() {
  try { fs.writeFileSync(file('settings.json'), JSON.stringify(settings, null, 2)); } catch (e) { console.error('Could not save settings:', e.message); }
}

// The test log holds times and durations only: no app names, no titles, no typed text.
function log(event, data = {}) {
  const row = JSON.stringify({ at: new Date().toISOString(), event, reactions: settings.reactions, ...data });
  try { fs.appendFileSync(file('test-log.jsonl'), row + '\n'); } catch (e) { console.error('Could not write the log:', e.message); }
}

const round = (n) => Math.round(n * 10) / 10;

function send(channel, data) {
  for (const w of [sphere, panel]) if (w && !w.isDestroyed()) w.webContents.send(channel, data);
}

function snapshot() {
  return {
    settings,
    recent,
    session: session && {
      step: session.step,
      minutes: session.minutes,
      progress: Math.min(1, session.elapsed / (session.minutes * 60)),
      left: Math.max(0, session.minutes * 60 - session.elapsed),
      paused: session.paused,
      drifted: session.detector.state === 'drifted',
      away: session.detector.last && !session.detector.isWork(session.detector.last) ? session.detector.last : null,
    },
  };
}
const push = () => send('state', snapshot());

function remember(win) {
  if (!win || win.own) return;
  const id = identify(win);
  if (!id) return;
  recent = [id, ...recent.filter((r) => r.key !== id.key)].slice(0, 6);
}

function tick() {
  const now = Date.now();
  // A gap means the computer slept. Sleep is not focus time.
  const dt = Math.min(2, (now - lastTick) / 1000);
  lastTick = now;
  const win = foreground();
  remember(win);

  if (session && !session.paused) {
    session.elapsed += dt;
    const event = session.detector.tick(session.elapsed, win, powerMonitor.getSystemIdleTime());
    if (event) log(event.type, event.type === 'return' ? { awaySeconds: round(event.awayFor) } : { reason: event.reason });
    if (session.elapsed >= session.minutes * 60) return finish('done');
  }
  push();
}

function start({ step, minutes, work }) {
  const m = Number(minutes);
  if (!(m > 0 && m <= 180) || !Array.isArray(work)) return;
  settings.minutes = m;
  saveSettings();
  session = {
    step: String(step || '').slice(0, 140),
    minutes: m,
    elapsed: 0,
    paused: false,
    detector: new DriftDetector({ work: work.map(String), speed: settings.speed }),
  };
  log('start', { minutes: m, energy: settings.energy, speed: settings.speed });
  panel.hide();
  push();
}

function finish(how) {
  if (!session) return;
  log('end', { how, seconds: round(session.elapsed) });
  const ended = { step: session.step, minutes: Math.round(session.elapsed / 60), how };
  session = null;
  send('ended', ended);
  push();
  if (how === 'done') showPanel();
}

function togglePause() {
  if (!session) return;
  session.paused = !session.paused;
  // A pause is a choice, so it never counts as drifting.
  session.detector.reset();
  log(session.paused ? 'pause' : 'resume');
  push();
}

function placePanel() {
  const s = sphere.getBounds();
  const area = screen.getDisplayMatching(s).workArea;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const height = Math.min(PANEL.height, area.height);
  const left = s.x - PANEL.width - 8;
  panel.setBounds({
    width: PANEL.width,
    height,
    x: clamp(left >= area.x ? left : s.x + s.width + 8, area.x, area.x + area.width - PANEL.width),
    y: clamp(s.y + s.height - height, area.y, area.y + area.height - height),
  });
}

function showPanel() {
  // Offer everything that is open now, so the first session needs no setup.
  for (const w of openWindows().reverse()) if (!recent.some((r) => r.key === identify(w).key)) remember(w);
  placePanel();
  push();
  panel.show();
  panel.focus();
}

function set(patch) {
  const next = { ...settings };
  if (typeof patch.energy === 'number') next.energy = Math.max(0, Math.min(1, patch.energy));
  if (['rain', 'pink', 'none'].includes(patch.texture)) next.texture = patch.texture;
  if (typeof patch.reactions === 'boolean') next.reactions = patch.reactions;
  if (['normal', 'demo'].includes(patch.speed)) next.speed = patch.speed;
  settings = next;
  if (session) session.detector.setSpeed(settings.speed);
  saveSettings();
  buildTray();
  push();
}

function buildTray() {
  const item = (label, key, on, off) => ({
    label, type: 'checkbox', checked: settings[key] === on, click: () => set({ [key]: settings[key] === on ? off : on }),
  });
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open', click: showPanel },
    { type: 'separator' },
    item('Music reacts when I drift', 'reactions', true, false),
    item('Demo speed (drift after 6 seconds)', 'speed', 'demo', 'normal'),
    { label: 'Open test log folder', click: () => shell.openPath(app.getPath('userData')) },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() },
  ]));
}

function makeWindow(bounds, page, extra) {
  const w = new BrowserWindow({
    ...bounds,
    frame: false, transparent: true, resizable: false, maximizable: false, fullscreenable: false,
    alwaysOnTop: true, skipTaskbar: true, hasShadow: false, show: false,
    ...extra,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, sandbox: true, nodeIntegration: false,
      spellcheck: false, // otherwise Electron downloads a dictionary
      backgroundThrottling: false, // the music must not stutter behind other windows
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  w.setAlwaysOnTop(true, 'floating');
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', (e) => e.preventDefault());
  w.loadFile(path.join(__dirname, 'ui', page));
  return w;
}

let drag = null;
function setupIpc() {
  ipcMain.handle('snapshot', snapshot);
  ipcMain.on('start', (_, a) => start(a || {}));
  ipcMain.on('stop', () => finish('stopped'));
  ipcMain.on('pause', togglePause);
  ipcMain.on('set', (_, p) => set(p || {}));
  ipcMain.on('panel', () => (panel.isVisible() ? panel.hide() : showPanel()));
  ipcMain.on('size', (_, h) => { if (h > 100 && h < 2000 && h !== PANEL.height) { PANEL.height = Math.round(h); placePanel(); } });
  ipcMain.on('hide-panel', () => panel.hide());
  ipcMain.on('allow', (_, key) => { if (session && typeof key === 'string') { session.detector.allow(key); push(); } });
  // The sphere moves itself: a system drag region would swallow clicks and double-clicks.
  ipcMain.on('drag-start', () => {
    const c = screen.getCursorScreenPoint();
    const b = sphere.getBounds();
    drag = { dx: c.x - b.x, dy: c.y - b.y };
  });
  ipcMain.on('drag-move', () => {
    if (!drag) return;
    const c = screen.getCursorScreenPoint();
    sphere.setBounds({ ...SPHERE, x: c.x - drag.dx, y: c.y - drag.dy });
  });
  ipcMain.on('drag-end', () => { drag = null; });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => sphere && showPanel());
  app.whenReady().then(() => {
    loadSettings();
    setupIpc();
    const { workArea } = screen.getPrimaryDisplay();
    sphere = makeWindow({
      ...SPHERE, x: workArea.x + workArea.width - SPHERE.width - 24, y: workArea.y + workArea.height - SPHERE.height - 24,
    }, 'sphere.html', { focusable: false });
    panel = makeWindow({ ...PANEL }, 'panel.html');
    sphere.once('ready-to-show', () => { sphere.showInactive(); showPanel(); });
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'ui', 'tray.png')));
    tray.setToolTip('Back to Sam');
    tray.on('click', showPanel);
    buildTray();
    setInterval(tick, 1000);
  });
  app.on('window-all-closed', () => app.quit());
}
