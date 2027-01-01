'use strict';
const { app, BrowserWindow, globalShortcut, ipcMain, Menu, Tray, nativeImage, powerMonitor, screen, session: webSession, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { DriftDetector, identify } = require('./drift');
const { foreground, goBack, openWindows } = require('./foreground');
const { Earphones } = require('./earphones');
const { radio } = require('./bluetooth');
const { behind } = require('./glass');
const { Updates } = require('./update');
const { INTRO } = require('./session');
const today = require('./today');

const SPHERE = { width: 72, height: 72 }; // the ball itself is about 32, the rest is room for the beat
const NOTE = { width: 312, height: 92 }; // the box is 52, the rest reaches down to the middle of the ball, for the drop to fall into
const BOX = 52;
const MORE = 10; // minutes: how much longer, when it is going well
const BREAK = 5; // minutes
const KEYS = { note: 'Control+Alt+N', pause: 'Control+Alt+P' };
const PANEL = { width: 340, height: 642 }; // always the same, so nothing in it jumps. On a smaller screen it is as tall as fits, see panel.css
const file = (name) => path.join(app.getPath('userData'), name);

let sphere, panel, bubble, note, tray;
let settings = { energy: 0.7, minutes: 25, texture: 'rain', reactions: true, volume: 1, speed: 'normal', earphones: true, buildUp: false, motion: true };
let parked = []; // thoughts put aside: { id, text }
let day = null; // see today.js
let session = null; // { step, minutes, elapsed, paused, returns, work, rest, detector }. A break is a session with rest: true
let last = null; // { step, work } of the session before, to go on with
let buds = null; // what the earphones last did: { name, mode, ok }
let quitting = false; // the windows may already be gone, so nothing may touch them
let ticker = 0;
let hovering = false;
let bubbleSize = { width: 120, height: 32 };
let recent = []; // apps seen in front, newest first, in memory only
let lastTick = Date.now();

function loadSettings() {
  try { settings = { ...settings, ...JSON.parse(fs.readFileSync(file('settings.json'), 'utf8')) }; } catch { /* first run */ }
}
function loadParked() {
  try { parked = JSON.parse(fs.readFileSync(file('parked.json'), 'utf8')).filter((p) => p && typeof p.text === 'string'); } catch { /* none yet */ }
}
function loadDay() {
  try { day = JSON.parse(fs.readFileSync(file('today.json'), 'utf8')); } catch { /* nothing yet */ }
}
function keep(minutes, returns) {
  day = today.add(day, { minutes, returns }, date());
  try { fs.writeFileSync(file('today.json'), JSON.stringify(day)); } catch (e) { console.error('Could not save today:', e.message); }
}
function saveParked() {
  try { fs.writeFileSync(file('parked.json'), JSON.stringify(parked, null, 2)); } catch (e) { console.error('Could not save your thoughts:', e.message); }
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
  for (const w of [sphere, panel, bubble, note]) if (w && !w.isDestroyed()) w.webContents.send(channel, data);
}

const earphones = new Earphones(radio(), (status) => { buds = status; push(); });
const updates = new Updates(app.isPackaged && process.platform === 'win32' ? require('electron-updater').autoUpdater : null, () => { if (tray && !quitting) buildTray(); push(); });
/** Quiet while working, the room back when not. */
function listen(mode) {
  return settings.earphones ? earphones.set(mode) : Promise.resolve();
}

/** What the bubble above the sphere should show: that a thought is 'kept', 'ask' about an app, offer 'more' time, 'tell' what is left, or null. */
function bubbleKind() {
  const s = session;
  if (quitting || drag || panelOpen || (note && note.isVisible())) return null;
  if (Date.now() < telling) return 'kept';
  if (s && !s.paused && !s.rest) {
    if (s.detector.state === 'drifted') {
      if (s.detector.awayFrom()) return 'ask'; // it stays until answered, so there is always time to reach it
    } else if (s.minutes >= 5 && left(s) < 60) return 'more';
  }
  return hovering ? 'tell' : null;
}

const left = (s) => Math.max(0, s.minutes * 60 - s.elapsed);

function snapshot() {
  return {
    settings,
    recent,
    buds,
    parked,
    update: { ...updates.state, current: app.getVersion() },
    bubble: bubbleKind(),
    panelOpen: !quitting && panelOpen,
    today: today.read(day, date()),
    session: session && {
      step: session.step,
      minutes: session.minutes,
      elapsed: session.elapsed,
      progress: Math.min(1, session.elapsed / (session.minutes * 60)),
      left: left(session),
      rest: session.rest,
      intro: session.intro,
      paused: session.paused,
      drifted: session.detector.state === 'drifted',
      away: session.detector.awayFrom(),
    },
  };
}
function push() {
  if (quitting) return;
  const s = snapshot();
  send('state', s);
  if (!bubble) return;
  if (s.bubble) {
    clearTimeout(leaving);
    leaving = 0;
    placeBubble();
    if (!bubble.isVisible()) bubble.showInactive();
  } else if (bubble.isVisible() && !leaving) {
    leaving = setTimeout(() => { leaving = 0; if (!quitting) bubble.hide(); }, 150); // as long as it takes to sink back, see bubble.css
  }
}
let leaving = 0;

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
    // Only a finished intro counts, so stopping early does not use it up.
    if (session.intro && session.elapsed >= INTRO && settings.introDay !== date()) { settings.introDay = date(); saveSettings(); }
    const event = session.rest ? null : session.detector.tick(session.elapsed, win, powerMonitor.getSystemIdleTime()); // a break has nothing to drift from
    if (event && event.type === 'return') session.returns++;
    if (event) log(event.type, event.type === 'return' ? { awaySeconds: round(event.awayFor) } : { reason: event.reason });
    if (session.elapsed >= session.minutes * 60) return finish('done');
  }
  push();
}

const date = () => new Date().toLocaleDateString('en-CA'); // like 2027-01-31, by this computer's clock

function start({ step, minutes, work }) {
  const m = Number(minutes);
  if (!(m > 0 && m <= 240) || !Array.isArray(work)) return;
  settings.minutes = m;
  saveSettings();
  begin({ step: String(step || '').slice(0, 200), minutes: m, work: work.map(String) });
}
function begin({ step, minutes, work, rest = false }) {
  session = {
    step, minutes, work, rest,
    elapsed: 0,
    returns: 0,
    intro: !rest && settings.introDay !== date(),
    paused: false,
    detector: new DriftDetector({ work, speed: settings.speed }),
  };
  if (!rest) last = { step, work };
  log(rest ? 'break' : 'start', { minutes, energy: settings.energy, buildUp: settings.buildUp, speed: settings.speed });
  listen(rest ? 'transparent' : 'cancel');
  hidePanel();
  buildTray();
  push();
}
/** A few calm minutes without drums. Nothing counts as drifting. */
function takeBreak() {
  if (!session) begin({ step: '', minutes: BREAK, work: [], rest: true });
}
/** Ten minutes longer. Just after the end it goes on with the same step. */
function more() {
  if (session && !session.rest) {
    session.minutes += MORE;
    log('more', { minutes: session.minutes });
    push();
  } else if (!session && last) begin({ ...last, minutes: MORE });
}

function finish(how) {
  if (!session) return;
  const { step, elapsed, returns, rest } = session;
  log('end', { how, seconds: round(elapsed), ...(rest ? { rest } : { returns }) });
  listen('transparent');
  session = null;
  if (!rest) keep(elapsed / 60, returns);
  buildTray();
  send('ended', { step: rest && last ? last.step : step, minutes: Math.round(elapsed / 60), how, rest });
  push();
  if (how === 'done') showPanel(false);
}

function togglePause() {
  if (!session) return showPanel(); // nothing to pause, so offer a start
  session.paused = !session.paused;
  // A pause is a choice, so it never counts as drifting.
  session.detector.reset();
  log(session.paused ? 'pause' : 'resume');
  listen(session.paused || session.rest ? 'transparent' : 'cancel');
  push();
}

/** A small box above the sphere for a thought that wants attention. Enter keeps it for later. */
function openNote() {
  foreground(); // remembers where to go back to
  const s = sphere.getBounds();
  const area = screen.getDisplayMatching(s).workArea;
  const x = Math.max(area.x + 4, Math.min(area.x + area.width - NOTE.width - 4, Math.round(s.x + s.width / 2 - NOTE.width / 2)));
  const under = s.y - BOX - 4 < area.y; // no room above the ball
  note.setBounds({ ...NOTE, x, y: under ? s.y + s.height / 2 : s.y + s.height / 2 - NOTE.height });
  note.show();
  note.focus();
  note.webContents.send('note-open', { ball: s.x + s.width / 2 - x, under });
  push();
}
let kept = false; // a thought is falling into the ball
let telling = 0; // until when the bubble says that it was kept
function park(text) {
  const t = String(text || '').trim().slice(0, 200);
  if (t) { parked = [...parked, { id: Date.now(), text: t }].slice(-50); saveParked(); log('park'); kept = true; }
  if (note.isFocused()) goBack();
  if (!t) { // it calls a second time, with nothing, once the drop has reached the ball
    note.hide();
    if (kept) {
      sphere.webContents.send('gulp');
      telling = Date.now() + 2400;
      setTimeout(push, 2450);
    }
    kept = false;
  }
  push();
}

function placeBubble() {
  const s = sphere.getBounds();
  const area = screen.getDisplayMatching(s).workArea;
  const x = Math.round(s.x + s.width / 2 - bubbleSize.width / 2);
  const above = s.y - bubbleSize.height + 6;
  bubble.setBounds({
    ...bubbleSize,
    x: Math.max(area.x + 4, Math.min(area.x + area.width - bubbleSize.width - 4, x)),
    y: above >= area.y ? above : s.y + s.height - 4,
  });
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

// Opening: the page fills itself in and makes its glass while nobody sees it. Only then the window appears, empty,
// and the page pours itself out of the sphere. Nothing jumps, and it never changes size.
let panelOpen = false;
let panelLoaded = false;
let closing = 0;
let asked = true;
/** @param byHand false when it opens by itself. Then it leaves the keyboard alone: they may be in the middle of a word. */
function showPanel(byHand = true) {
  asked = byHand !== false;
  // Offer everything that is open now, so the first session needs no setup.
  for (const w of openWindows().reverse()) if (!recent.some((r) => r.key === identify(w).key)) remember(w);
  panelOpen = true;
  clearTimeout(closing);
  if (!panelLoaded) return; // it opens as soon as it has
  if (!panel.isVisible()) {
    placePanel();
    const b = panel.getBounds();
    glass = behind(screen.dipToScreenRect ? screen.dipToScreenRect(panel, b) : b);
  }
  panel.webContents.send('panel-prepare', { ...snapshot(), glass });
}
let glass = null; // what was behind the panel when it opened, see glass.js
function revealPanel() {
  if (!panelOpen) return; // closed again in the meantime
  if (asked) { panel.show(); panel.focus(); } else panel.showInactive();
  const s = sphere.getBounds(), p = panel.getBounds();
  panel.webContents.send('panel-open', { x: s.x + s.width / 2 - p.x, y: s.y + s.height / 2 - p.y, asked });
  push();
}

function set(patch) {
  const next = { ...settings };
  if (typeof patch.energy === 'number') next.energy = Math.max(0, Math.min(1, patch.energy));
  if (typeof patch.volume === 'number') next.volume = Math.max(0, Math.min(1, patch.volume));
  if (['rain', 'pink', 'none'].includes(patch.texture)) next.texture = patch.texture;
  if (typeof patch.buildUp === 'boolean') next.buildUp = patch.buildUp;
  if (typeof patch.motion === 'boolean') next.motion = patch.motion;
  if (typeof patch.reactions === 'boolean') next.reactions = patch.reactions;
  if (['normal', 'demo'].includes(patch.speed)) next.speed = patch.speed;
  if (typeof patch.earphones === 'boolean') next.earphones = patch.earphones;
  settings = next;
  if (session) session.detector.setSpeed(settings.speed);
  saveSettings();
  buildTray();
  if (patch.earphones && session && !session.paused && !session.rest) listen('cancel');
  push();
}

function buildTray() {
  const item = (label, key, on, off) => ({
    label, type: 'checkbox', checked: settings[key] === on, click: () => set({ [key]: settings[key] === on ? off : on }),
  });
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open', click: showPanel },
    { label: `Take a ${BREAK} minute break`, enabled: !session, click: takeBreak },
    { label: 'Park a thought', accelerator: KEYS.note, registerAccelerator: false, click: openNote },
    { type: 'separator' },
    item('Music reacts when I drift', 'reactions', true, false),
    item('Switch my Nothing or CMF earphones', 'earphones', true, false),
    item('Demo speed (drift after 6 seconds)', 'speed', 'demo', 'normal'),
    { label: 'Open test log folder', click: () => shell.openPath(app.getPath('userData')) },
    updates.state.status === 'ready'
      ? { label: `Restart to update to ${updates.state.version}`, enabled: !session, click: () => updates.install() }
      : { label: 'Check for updates', enabled: updates.state.status !== 'off', click: () => { showPanel(); updates.check(true); } },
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

function hidePanel() {
  if (!panelOpen) return;
  panelOpen = false;
  if (panel.isFocused()) goBack();
  panel.webContents.send('panel-close');
  clearTimeout(closing);
  closing = setTimeout(() => { if (!quitting && !panelOpen) panel.hide(); }, 240); // as long as it takes to flow back, see panel.css
  push();
}

let drag = null;
function setupIpc() {
  ipcMain.handle('snapshot', snapshot);
  // One file at a time, when the music gets to it: all of them together are 39 MB.
  const music = path.join(__dirname, 'music');
  const names = fs.readdirSync(music).filter((f) => f.endsWith('.ogg')).map((f) => f.slice(0, -4));
  ipcMain.handle('music', () => names);
  ipcMain.handle('sound', (_, name) => {
    if (!names.includes(name)) throw new Error('No such sound');
    return fs.promises.readFile(path.join(music, `${name}.ogg`));
  });
  ipcMain.on('start', (_, a) => start(a || {}));
  ipcMain.on('stop', () => finish('stopped'));
  ipcMain.on('pause', togglePause);
  ipcMain.on('more', more);
  ipcMain.on('break', takeBreak);
  ipcMain.on('set', (_, p) => set(p || {}));
  ipcMain.on('panel', () => (panelOpen ? hidePanel() : showPanel()));
  ipcMain.on('hide-panel', hidePanel);
  ipcMain.on('panel-ready', revealPanel);
  ipcMain.on('beat', (_, b) => { if (panelOpen && Array.isArray(b)) panel.webContents.send('beat', b.slice(0, 3).map(Number)); });
  ipcMain.on('hover', (_, on) => { hovering = Boolean(on); push(); });
  ipcMain.on('bubble-size', (_, b) => {
    if (!(b && b.width > 0 && b.width < 400 && b.height > 0 && b.height < 100)) return;
    bubbleSize = { width: Math.round(b.width), height: Math.round(b.height) };
    if (bubble.isVisible()) placeBubble();
  });
  ipcMain.on('note', openNote);
  ipcMain.on('park', (_, text) => park(text));
  ipcMain.on('unpark', (_, id) => { parked = parked.filter((p) => p.id !== id); saveParked(); push(); });
  ipcMain.on('update', () => {
    if (updates.state.status !== 'ready') updates.check(true);
    else if (!session) updates.install(); // never in the middle of a session
  });
  ipcMain.on('allow', (_, key) => { if (session && typeof key === 'string') { session.detector.allow(key); tick(); } });
  // The sphere moves itself: a system drag region would swallow clicks and double-clicks.
  ipcMain.on('drag-start', (_, at) => {
    // Where on the ball it was pressed. Asking where the mouse is now would be too late for a fast one.
    if (at && Number.isFinite(at.x) && Number.isFinite(at.y)) drag = { dx: Math.round(at.x), dy: Math.round(at.y) };
  });
  const follow = () => {
    if (!drag) return;
    const c = screen.getCursorScreenPoint();
    sphere.setBounds({ ...SPHERE, x: c.x - drag.dx, y: c.y - drag.dy });
    if (bubble.isVisible()) bubble.hide();
  };
  ipcMain.on('drag-move', follow);
  // Let go in full swing, and the last stretch has not been reported yet.
  ipcMain.on('drag-end', (_, moved) => { if (moved) follow(); drag = null; push(); });
}

// Only the update check needs the internet. Everything else the browser engine might try is blocked.
// 127.0.0.1 is this computer, which the update test uses.
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND, EXCLUDE github.com, EXCLUDE *.githubusercontent.com, EXCLUDE 127.0.0.1');

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => sphere && showPanel());
  app.whenReady().then(() => {
    webSession.defaultSession.setSpellCheckerEnabled(false); // it would download a dictionary
    loadSettings();
    loadParked();
    loadDay();
    setupIpc();
    const { workArea } = screen.getPrimaryDisplay();
    sphere = makeWindow({
      ...SPHERE, x: workArea.x + workArea.width - SPHERE.width - 16, y: workArea.y + workArea.height - SPHERE.height - 16,
    }, 'sphere.html', { focusable: false });
    panel = makeWindow({ ...PANEL }, 'panel.html');
    panel.webContents.once('did-finish-load', () => { panelLoaded = true; if (panelOpen) showPanel(); });
    bubble = makeWindow({ ...bubbleSize }, 'bubble.html', { focusable: false });
    note = makeWindow({ ...NOTE }, 'note.html');
    note.on('blur', () => { if (!quitting) note.webContents.send('note-away'); });
    for (const [key, run] of [[KEYS.note, openNote], [KEYS.pause, togglePause]]) {
      if (!globalShortcut.register(key, run)) console.error(`Another app already uses ${key}`);
    }
    sphere.once('ready-to-show', () => { sphere.showInactive(); showPanel(); });
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'ui', 'tray.png')));
    tray.setToolTip('Back to Sam');
    tray.on('click', showPanel);
    buildTray();
    ticker = setInterval(tick, 1000);
    updates.begin();
  });
  app.on('window-all-closed', () => app.quit());
  // Leaving in the middle of a session must not leave someone with the world shut out.
  app.on('before-quit', (e) => {
    if (!session) {
      quitting = true;
      clearInterval(ticker);
      ipcMain.removeAllListeners();
      return;
    }
    e.preventDefault();
    finish('quit');
    // The second quit has to wait until this one is over, or the app can get stuck half closed.
    Promise.race([listen('transparent'), new Promise((r) => setTimeout(r, 4000))]).finally(() => setTimeout(() => app.quit(), 50));
  });
}
