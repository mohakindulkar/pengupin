'use strict';
// Drives the real app: npm run test:app [path to a built exe]
// On Windows it also opens Notepad and Character Map and checks that switching between them is noticed.
const { _electron } = require('playwright-core');
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..');
const built = process.argv[2] && path.resolve(process.argv[2]);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sam-'));
const shots = path.join(root, 'dist', 'shots');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (ok, what) => { console.log(ok ? 'PASS' : 'FAIL', what); if (!ok) failed++; };
const opened = [];

(async () => {
  fs.mkdirSync(shots, { recursive: true });
  const windows = process.platform === 'win32';
  const front = (p) => execFileSync('powershell', ['-NoProfile', '-Command', `(New-Object -ComObject WScript.Shell).AppActivate(${p.pid})`]).toString().trim();
  if (windows) { opened.push(spawn('notepad.exe')); await wait(2500); }

  const flags = ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--user-data-dir=${profile}`];
  const app = await _electron.launch({ executablePath: built || require('electron'), args: built ? flags : [...flags, root] });
  await wait(2500);
  const find = (n) => app.windows().find((w) => w.url().includes(n));
  const [sphere, panel] = [find('sphere'), find('panel')];
  for (const w of [sphere, panel]) w.on('pageerror', (e) => check(false, `script error: ${e.message}`));

  const state = () => panel.evaluate(() => sam.snapshot());
  const set = (p) => panel.evaluate((v) => sam.send('set', v), p);
  const gains = () => sphere.evaluate(() => Object.fromEntries(Object.entries(samDebug.engine.layers).map(([k, v]) => [k, v.gain.gain.value])));
  const mood = (m) => sphere.waitForFunction((v) => samDebug.look().mood === v, m, { timeout: 12000 }).then(() => true, () => false);
  const drums = () => sphere.waitForFunction(() => samDebug.engine.layers.full.gain.gain.value > 0.05, null, { polling: 20, timeout: 4000 }).then(() => true, () => false);
  const idle = (n) => app.evaluate(({ powerMonitor }, v) => { powerMonitor.getSystemIdleTime = () => v; }, n);
  const shown = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('panel')).isVisible());
  const shot = (w, name) => w.screenshot({ path: path.join(shots, `${name}.png`), omitBackground: true });

  await idle(0);
  await sphere.evaluate(() => samDebug.engine.ready);
  await shot(panel, 'start');
  if (windows) {
    const { recent } = await state();
    console.log('open apps:', recent.map((r) => r.key).join(', '));
    check(recent.some((r) => r.key === 'notepad.exe'), 'an app that was already open is offered');
  }

  await set({ speed: 'demo', energy: 0.8 });
  await panel.fill('#step', 'Open the file, name three layers');
  await panel.click('#setup .main');
  if (windows) await panel.evaluate(() => { sam.send('stop'); sam.send('start', { step: 'Open the file, name three layers', minutes: 25, work: ['notepad.exe'] }); });
  if (windows) console.log('notepad to front:', front(opened[0]));
  check(await mood('working'), 'a session starts');
  check(!(await shown()), 'the panel gets out of the way');
  check(await drums(), 'drums play');
  await shot(sphere, 'working');

  if (windows) {
    opened.push(spawn('charmap.exe'));
    await wait(1500);
    console.log('charmap to front:', front(opened[1]));
    check(await mood('drifted'), 'using another app for a while counts as drifting');
    check((await state()).session.away?.key === 'charmap.exe', 'it knows which app, in memory');
    front(opened[0]);
    check(await mood('working') && await drums(), 'going back to the work app brings the drums back');
  }

  await idle(999);
  check(await mood('drifted'), 'stepping away counts as drifting');
  await wait(4500);
  const thin = await gains();
  check(thin.full + thin.half + thin.bass < 0.02 && thin.pad > 0.5 && thin.rain > 0.3, 'drums leave, pad and rain stay');
  await shot(sphere, 'drifted');
  await idle(0);
  check(await mood('working') && await drums(), 'coming back drops the drums in');

  await sphere.mouse.dblclick(75, 75);
  check(await mood('paused'), 'double-click pauses');
  const { left } = (await state()).session;
  await idle(999);
  await wait(2200);
  const paused = (await state()).session;
  check(paused.left === left && !paused.drifted, 'a pause stops the clock and is never a drift');
  check((await sphere.evaluate(() => samDebug.engine.master.gain.value)) < 0.02, 'a pause is silent');
  await idle(0);
  await sphere.mouse.dblclick(75, 75);
  await wait(600);
  await sphere.mouse.click(75, 75);
  await wait(700);
  check(await shown(), 'one click opens the panel');

  await set({ energy: 0 });
  await wait(3500);
  const quiet = await gains();
  check(quiet.full + quiet.half + quiet.bass < 0.02, 'the slider at zero means no drums');

  await panel.click('#stop');
  await wait(800);
  check(!(await state()).session, 'ending works');
  await panel.evaluate(() => sam.send('start', { step: 'secret words', minutes: 0.05, work: [] }));
  await wait(5500);
  check(!(await state()).session && await shown(), 'a finished session opens the panel');
  await shot(panel, 'done');
  await panel.evaluate(() => { sam.send('start', { minutes: -5, work: [] }); sam.send('start', { minutes: 25 }); });
  await wait(1200);
  check(!(await state()).session, 'bad input is ignored');

  const log = fs.readFileSync(path.join(profile, 'test-log.jsonl'), 'utf8');
  console.log(log);
  check(!/secret|layers|notepad|charmap/i.test(log), 'the log holds no typed words or app names');
  await app.close();
})().catch((e) => { console.error(e); failed++; }).finally(() => {
  for (const p of opened) p.kill();
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
});
