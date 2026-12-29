'use strict';
// Drives the real app: npm run test:app [path to a built exe]
// PART=first checks the first session of the day, which takes a while, so it only runs when asked.
// PART=drift, pause, calm or end runs one part, so they can run side by side. Not on Windows, where they would fight over the front window.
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
const began = Date.now();
const part = (name) => !process.env.PART || process.env.PART === name;
const check = (ok, what) => { console.log(ok ? 'PASS' : 'FAIL', what, `(${((Date.now() - began) / 1000).toFixed(0)}s)`); if (!ok) failed++; };
const opened = [];

(async () => {
  fs.mkdirSync(shots, { recursive: true });
  const windows = process.platform === 'win32';
  const front = (p) => execFileSync('powershell', ['-NoProfile', '-Command', `(New-Object -ComObject WScript.Shell).AppActivate(${p.pid})`]).toString().trim();
  const first = process.env.PART === 'first';
  if (!first) fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ introDay: new Date().toLocaleDateString('en-CA') }));
  if (windows) { opened.push(spawn('notepad.exe')); await wait(2500); }

  const flags = ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--user-data-dir=${profile}`];
  const app = await _electron.launch({ executablePath: built || require('electron'), args: built ? flags : [...flags, root] });
  await wait(2500);
  const find = (n) => app.windows().find((w) => w.url().includes(n));
  const [sphere, panel, bubble] = [find('sphere'), find('panel'), find('bubble')];
  for (const w of [sphere, panel, bubble]) w.on('pageerror', (e) => check(false, `script error: ${e.message}`));

  const state = () => panel.evaluate(() => sam.snapshot());
  const set = (p) => panel.evaluate((v) => sam.send('set', v), p);
  const gains = () => sphere.evaluate(() => Object.fromEntries(Object.entries(samDebug.engine.layers).map(([k, v]) => [k, v.gain.gain.value])));
  const beats = (g) => ['drums-a', 'drums-b', 'half', 'bass-a', 'bass-b'].reduce((n, k) => n + g[k], 0);
  const tone = () => sphere.evaluate(() => samDebug.engine.tone.frequency.value);
  const mood = (m) => sphere.waitForFunction((v) => samDebug.look().mood === v, m, { timeout: 25000 }).then(() => true, () => false);
  const drums = () => sphere.waitForFunction(() => ['drums-a', 'drums-b'].some((n) => samDebug.engine.layers[n].gain.gain.value > 0.05), null, { polling: 20, timeout: 4000 }).then(() => true, () => false);
  const idle = (n) => app.evaluate(({ powerMonitor }, v) => { powerMonitor.getSystemIdleTime = () => v; }, n);
  const shown = (name = 'panel') => app.evaluate(({ BrowserWindow }, n) => BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes(n)).isVisible(), name);
  const shot = (w, name) => w.screenshot({ path: path.join(shots, `${name}.png`), omitBackground: true, timeout: 12000 });

  await idle(0);
  await sphere.evaluate(() => samDebug.engine.ready);
  await shot(panel, 'start');
  if (windows) {
    const { recent } = await state();
    console.log('open apps:', recent.map((r) => r.key).join(', '));
    check(recent.some((r) => r.key === 'notepad.exe'), 'an app that was already open is offered');
  }

  check((await sphere.evaluate(() => samDebug.look().spike)) < 0.01, 'the sphere is smooth when no music plays');
  await set({ speed: 'demo', energy: 0.8 });
  await panel.fill('#step', 'Open the file, name three layers');
  await panel.click('#start');
  if (first) {
    const began30 = Date.now();
    check(await mood('working'), 'a session starts');
    await wait(12000);
    const g = await gains();
    check(beats(g) < 0.001 && g.pad > 0.3 && g['melody-a'] > 0.3, 'the first session of the day opens with music alone');
    await sphere.waitForFunction(() => samDebug.engine.layers['drums-a'].gain.gain.value > 0.5, null, { polling: 50, timeout: 40000 }).catch(() => {});
    const after = (Date.now() - began30) / 1000;
    console.log(`drums at ${after.toFixed(1)} s`);
    check((await gains())['drums-a'] > 0.5 && after > 27 && after < 36, 'then the drums drop in after 30 seconds');
    await panel.evaluate(() => { sam.send('stop'); sam.send('start', { minutes: 25, work: [] }); });
    await wait(1500);
    check(!(await state()).session.intro && await drums(), 'the next session that day starts with drums');
    await app.close();
    return;
  }
  if (windows) await panel.evaluate(() => { sam.send('stop'); sam.send('start', { step: 'Open the file, name three layers', minutes: 25, work: ['notepad.exe'] }); });
  if (windows) console.log('notepad to front:', front(opened[0]));
  check(await mood('working'), 'a session starts');
  check(!(await shown()), 'the panel gets out of the way');
  check(await drums(), 'drums play');
  await shot(sphere, 'working');
  const [a, b] = [await sphere.evaluate(() => samDebug.look()), (await wait(1500), await sphere.evaluate(() => samDebug.look()))];
  check(b.angle - a.angle > 0.5, 'the sphere turns');
  check(b.spike > 0.3, 'spikes rise when the music plays');
  const sizes = await sphere.evaluate(() => new Promise((done) => {
    const seen = [];
    const id = setInterval(() => { seen.push(samDebug.look().size); if (seen.length >= 100) { clearInterval(id); done(seen); } }, 25);
  }));
  const [small, big] = [Math.min(...sizes), Math.max(...sizes)];
  console.log(`size on the beat: ${small.toFixed(3)} to ${big.toFixed(3)}`);
  check(small < 1.05 && big > 1.1 && big <= 1.151, 'the sphere grows up to 15% on the beat and shrinks back');

  if (part('drift')) {
    if (windows) {
      opened.push(spawn('charmap.exe'));
      await wait(1500);
      console.log('charmap to front:', front(opened[1]));
      check(await mood('drifted'), 'using another app for a while counts as drifting');
      check((await state()).session.away?.key === 'charmap.exe', 'it knows which app, in memory');
      await bubble.waitForSelector('#ask:not([hidden])', { timeout: 3000 });
      check(await shown('bubble') && (await bubble.textContent('#ask')) === 'Is Charmap work today?', 'the bubble asks about it');
      await shot(bubble, 'ask');
      front(opened[0]);
      check(await mood('working') && await drums(), 'going back to the work app brings the drums back');
    }

    if (windows) {
      front(opened[1]);
      await mood('drifted');
      await bubble.click('#ask');
      check(await mood('working') && await drums(), 'one click on the question brings the music back');
      check(!(await shown('bubble')), 'and the bubble goes away');
      front(opened[0]);
    }

    await idle(999);
    check(await mood('drifted'), 'stepping away counts as drifting');
    await wait(4500);
    const thin = await gains();
    check(beats(thin) < 0.02 && thin.pad > 0.3 && thin.rain > 0.3 && (await tone()) < 400, 'drums leave, the pad closes down, rain stays');
    await shot(sphere, 'drifted');
    await idle(0);
    check(await mood('working') && await drums(), 'coming back drops the drums in');
  }

  if (part('pause')) {
    await sphere.mouse.dblclick(18, 18);
    check(await mood('paused'), 'double-click pauses');
    const { left } = (await state()).session;
    await idle(999);
    await wait(2200);
    const paused = (await state()).session;
    check(paused.left === left && !paused.drifted, 'a pause stops the clock and is never a drift');
    check((await sphere.evaluate(() => samDebug.engine.master.gain.value)) < 0.02, 'a pause is silent');
    await idle(0);
    await sphere.mouse.dblclick(18, 18);
    await wait(600);
    await sphere.mouse.click(18, 18);
    await wait(900);
    check(await shown(), 'one click opens the panel');
    await shot(panel, 'session');
  }

  if (part('calm')) {
    await set({ energy: 0 });
    await wait(3500);
    const quiet = await gains();
    check(beats(quiet) < 0.02 && quiet.pad > 0.8, 'the slider at zero means no drums');
    await idle(999);
    await mood('drifted');
    await wait(3500);
    check((await tone()) < 400 && (await gains()).pad < 0.55, 'with no drums, drifting can still be heard');
    await idle(0);
    const asked = Date.now();
    if (windows) front(opened[0]); // the panel was in front, and only going back to the work app counts
    console.log(`switching windows took ${Date.now() - asked} ms`);
    await mood('working');
    await wait(3000);
    check((await tone()) > 5000 && (await gains())['melody-a'] > 0.9, 'and so can coming back');
  }

  if (part('end')) {
    if (!(await shown())) { await sphere.mouse.click(18, 18); await wait(900); }
    await panel.click('#stop');
    await wait(800);
    check(!(await state()).session, 'ending works');
    await panel.evaluate(() => sam.send('start', { step: 'secret words', minutes: 0.05, work: [] }));
    await wait(5500);
    check(!(await state()).session && await shown(), 'a finished session opens the panel');
    check(await panel.evaluate(() => document.querySelector('main').scrollHeight <= innerHeight + 1), 'the panel grows to fit what it says');
    await shot(panel, 'done');
    await panel.evaluate(() => { sam.send('start', { minutes: -5, work: [] }); sam.send('start', { minutes: 25 }); });
    await wait(1200);
    check(!(await state()).session, 'bad input is ignored');
  }

  const log = fs.readFileSync(path.join(profile, 'test-log.jsonl'), 'utf8');
  console.log(log);
  check(!/secret|layers|notepad|charmap/i.test(log), 'the log holds no typed words or app names');
  await app.close();
  check(true, 'the app quits');
})().catch((e) => { console.error(e); failed++; }).finally(() => {
  for (const p of opened) p.kill();
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
});
