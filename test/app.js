'use strict';
// Drives the real app: npm run test:app [path to a built exe]
// PART=first checks the first session of the day, which takes a while, so it only runs when asked.
// PART=drag, drift, pause, note, calm, end or extras runs one part, so they can run side by side. Not on Windows, where they would fight over the front window.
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
  fs.writeFileSync(path.join(profile, 'today.json'), JSON.stringify({ date: new Date().toLocaleDateString('en-CA'), sessions: [{ minutes: 25, returns: 2 }, { minutes: 50, returns: 1 }] }));
  if (windows) { opened.push(spawn('notepad.exe')); await wait(2500); }

  // As on a computer with animations switched off in its settings: the app has its own switch and has to move all the same.
  const flags = ['--force-prefers-reduced-motion', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--user-data-dir=${profile}`];
  const app = await _electron.launch({ executablePath: built || require('electron'), args: built ? flags : [...flags, root] });
  app.process().stderr.on('data', (d) => { for (const l of String(d).split('\n')) if (/^Update:/.test(l)) console.log(l); });
  await wait(2500);
  const find = (n) => app.windows().find((w) => w.url().includes(n));
  const [sphere, panel, bubble, note] = [find('sphere'), find('panel'), find('bubble'), find('note')];
  for (const w of [sphere, panel, bubble, note]) w.on('pageerror', (e) => check(false, `script error: ${e.message}`));

  const state = () => panel.evaluate(() => sam.snapshot());
  const set = (p) => panel.evaluate((v) => sam.send('set', v), p);
  const gains = () => sphere.evaluate(() => samDebug.engine.status.level);
  const beats = (g) => g.drums + g.bass;
  const tone = () => sphere.evaluate(() => samDebug.engine.tone.frequency.value);
  const mood = (m) => sphere.waitForFunction((v) => samDebug.look().mood === v, m, { timeout: 25000 }).then(() => true, () => false);
  const drums = () => sphere.waitForFunction(() => samDebug.engine.status.level.drums > 0.05, null, { polling: 20, timeout: 4000 }).then(() => true, () => false);
  const idle = (n) => app.evaluate(({ powerMonitor }, v) => { powerMonitor.getSystemIdleTime = () => v; }, n);
  const shown = (name = 'panel') => app.evaluate(({ BrowserWindow }, n) => BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes(n)).isVisible(), name);
  const gone = async () => { for (let i = 0; i < 12 && (await shown()); i++) await wait(50); return !(await shown()); }; // it flows back into the sphere first
  const shot = (w, name) => w.screenshot({ path: path.join(shots, `${name}.png`), omitBackground: true, timeout: 12000 });

  // The real Windows mouse, which goes through everything a person's click does. Elsewhere, a simulated one.
  const middle = (name) => app.evaluate(({ BrowserWindow, screen }, n) => {
    const b = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes(n)).getBounds();
    return screen.dipToScreenPoint ? screen.dipToScreenPoint({ x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }) : null;
  }, name);
  let mouse = null;
  let keys = null;
  const inFront = () => { const w = require('../src/foreground').foreground(); return w ? w.exe.toLowerCase() : 'nothing'; };
  if (windows) {
    const user32 = require('koffi').load('user32.dll');
    const move = user32.func('bool __stdcall SetCursorPos(int x, int y)');
    const press = user32.func('void __stdcall mouse_event(uint32_t flags, uint32_t x, uint32_t y, uint32_t data, uintptr_t extra)');
    const key = user32.func('void __stdcall keybd_event(uint8_t vk, uint8_t scan, uint32_t flags, uintptr_t extra)');
    keys = async (...codes) => { for (const c of codes) key(c, 0, 0, 0); await wait(50); for (const c of codes.reverse()) key(c, 0, 2, 0); };
    mouse = {
      move: async (p) => { move(p.x, p.y); await wait(120); },
      drag: async (p, dx, dy) => {
        press(2, 0, 0, 0, 0);
        for (let i = 1; i <= 24; i++) { move(Math.round(p.x + (dx * i) / 24), Math.round(p.y + (dy * i) / 24)); await wait(8); }
        press(4, 0, 0, 0, 0);
      },
      click: async () => { press(2, 0, 0, 0, 0); await wait(40); press(4, 0, 0, 0, 0); },
    };
  }
  const clickSphere = async (times = 1, gap = 60) => {
    if (mouse) await mouse.move(await middle('sphere'));
    for (let i = 0; i < times; i++) {
      if (i) await wait(gap);
      if (mouse) await mouse.click(); else await sphere.mouse.click(30, 30);
    }
  };

  // The panel never changes size, whatever it shows. Each part has its own place, and nothing may stick out of it.
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('panel'));
    global.sizes = new Set();
    w.on('resize', () => global.sizes.add(w.getBounds().height));
  });
  const fits = (what) => panel.evaluate(() => ['#all', 'header > div', '#hub', '#under', '#version', '.sheet.open'].flatMap((q) => [...document.querySelectorAll(q)])
    .filter((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1).map((e) => `#${e.id || e.tagName} ${e.scrollWidth}x${e.scrollHeight} in ${e.clientWidth}x${e.clientHeight}`))
    .then((over) => check(!over.length, `everything fits ${what} ${over}`));
  const dragSphere = async () => {
    const seen = sphere.evaluate(() => new Promise((done) => { let most = 0, least = 0; const id = setInterval(() => { const { stretch } = samDebug.look(); most = Math.max(most, stretch); least = Math.min(least, stretch); }, 8); setTimeout(() => { clearInterval(id); done([most, least, samDebug.look().stretch]); }, 2600); }));
    if (mouse) {
      const p = await middle('sphere');
      await mouse.move(p);
      await mouse.drag(p, -420, -120);
    } else {
      await sphere.mouse.move(36, 36);
      await sphere.mouse.down();
      for (let i = 1; i <= 24; i++) { await sphere.mouse.move(36 - i * 18, 36 - i * 5); await wait(8); }
      await sphere.mouse.up();
    }
    return seen;
  };

  // The panel as Windows really shows it, in the log, for whoever cannot open the pictures that the workflow keeps.
  const picture = async (name) => {
    const at = await app.evaluate(({ BrowserWindow, screen }) => screen.dipToScreenRect(null, BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('panel')).getBounds()));
    const rect = { x: at.x - 60, y: at.y - 20, width: at.width + 150, height: at.height + 40 };
    const seen = require('../src/glass').behind(rect, rect, true);
    if (!seen) return;
    for (let i = 3; i < seen.data.length; i += 4) seen.data[i] = 255;
    const jpeg = await app.evaluate(({ nativeImage }, { data, width, height }) => nativeImage.createFromBitmap(Buffer.from(data, 'base64'), { width, height }).toJPEG(72).toString('base64'), { ...rect, data: seen.data.toString('base64') });
    for (let i = 0; i < jpeg.length; i += 4000) console.log(`picture ${name} ${jpeg.slice(i, i + 4000)}`);
  };

  await idle(0);
  await sphere.evaluate(() => samDebug.engine.ready);
  check(await shown(), 'the panel opens when the app starts');
  const stuck = await panel.evaluate(() => ['idle', 'latest', 'none', 'offline', 'failed', 'ready'].filter((status) => {
    renderVersion({ status, version: '9.9.9', current: '1.0.0' }, null);
    return !document.getElementById('update').offsetWidth || !document.getElementById('update').textContent;
  }));
  check(!stuck.length, `there is always a button for updates, except while it is busy ${stuck}`);
  await panel.evaluate(() => renderVersion({ status: 'latest', version: null, current: '1.0.0' }, null));
  await shot(panel, 'start');
  check((await panel.textContent('#today')).includes('1 h 15 min, came back 3 times') && (await panel.locator('#drops i').count()) === 2, 'today shows a drop for every session');
  if (windows) {
    const { recent } = await state();
    console.log('open apps:', recent.map((r) => r.key).join(', '));
    check(recent.some((r) => r.key === 'notepad.exe'), 'an app that was already open is offered');
    const glass = await panel.evaluate(() => behind && { dots: behind.data.length / 4, lit: [...behind.data].filter((v) => v > 20).length });
    console.log('glass:', JSON.stringify(glass), 'shows as', await panel.evaluate(() => ground.map((v) => v.toFixed(2)).join()));
    check(glass && glass.dots === 24 * 45 && glass.lit > 0, 'the glass sees what is behind it');
    await picture('start');
  }

  await fits('at the start');
  check((await sphere.evaluate(() => samDebug.look().spike)) < 0.01, 'the sphere is smooth when no music plays');
  if (part('drag')) {
    const home = await middle('sphere');
    const [most, least, after] = await dragSphere();
    console.log(`dragged: stretched by ${most.toFixed(2)}, swung back to ${least.toFixed(2)}, ended at ${after.toFixed(3)}`);
    check(most > 0.2 && least < -0.05 && Math.abs(after) < 0.02, 'a quick drag stretches the ball, and it wobbles to a stop');
    if (windows) { const now = await middle('sphere'); console.log(`moved by ${now.x - home.x}, ${now.y - home.y} of -420, -120`); check(Math.abs(now.x - home.x + 420) < 12 && Math.abs(now.y - home.y + 120) < 12, 'and it went where it was dragged'); }
  }
  await set({ speed: 'demo', energy: 0.8 });
  await panel.fill('#step', 'Open the file, name three layers');
  await panel.click('#start');
  if (first) {
    const began30 = Date.now();
    check(await mood('working'), 'a session starts');
    await wait(12000);
    const g = await gains();
    check(beats(g) < 0.001 && g.pad > 0.3 && g.melody > 0.3, 'the first session of the day opens with music alone');
    await sphere.waitForFunction(() => samDebug.engine.status.level.drums > 0.5, null, { polling: 50, timeout: 40000 }).catch(() => {});
    const after = (Date.now() - began30) / 1000;
    console.log(`drums at ${after.toFixed(1)} s`);
    check((await gains()).drums > 0.5 && after > 27 && after < 39, 'then the drums drop in after 30 seconds, on the next line of four bars');
    await panel.evaluate(() => { sam.send('stop'); sam.send('start', { minutes: 25, work: [] }); });
    await wait(1500);
    check(!(await state()).session.intro && await drums(), 'the next session that day starts with drums');
    await app.close();
    return;
  }
  if (windows) await panel.evaluate(() => { sam.send('stop'); sam.send('start', { step: 'Open the file, name three layers', minutes: 25, work: ['notepad.exe'] }); });
  if (windows) console.log('notepad to front:', front(opened[0]));
  check(await mood('working'), 'a session starts');
  check(await gone(), 'the panel gets out of the way');
  check(await drums(), 'drums play');
  // By its record of what it played, because switching windows can take longer than the roll.
  check(await sphere.waitForFunction(() => /^roll\S+ jungle/.test(samDebug.engine.status.played.join(' ')), null, { polling: 20, timeout: 6000 }).then(() => true, () => false), 'a roll leads into drum and bass, and a jungle beat follows');
  await shot(sphere, 'working');
  const [a, b] = [await sphere.evaluate(() => samDebug.look()), (await wait(1500), await sphere.evaluate(() => samDebug.look()))];
  check(b.angle - a.angle > 0.5, 'the sphere turns');
  check(b.spike > 0.1, 'spikes rise when the music plays');
  const sizes = await sphere.evaluate(() => new Promise((done) => {
    const seen = [];
    const id = setInterval(() => { seen.push(samDebug.look()); if (seen.length >= 100) { clearInterval(id); done(seen); } }, 25);
  }));
  const reach = [0, 1, 2].map((i) => Math.max(...sizes.map((v) => v.spikes[i])) - Math.min(...sizes.map((v) => v.spikes[i])));
  console.log(`spikes move by ${reach.map((v) => v.toFixed(2)).join(', ')}`);
  check(reach.every((v) => v > 0.3), 'kick, snare and hats each move their own spikes');
  const [small, big] = [Math.min(...sizes.map((v) => v.size)), Math.max(...sizes.map((v) => v.size))];
  console.log(`size on the beat: ${small.toFixed(3)} to ${big.toFixed(3)}`);
  check(small < 1.08 && big > 1.25 && big <= 1.351, 'the sphere grows up to 35% on the beat and shrinks back');

  if (part('drift')) {
    if (windows) {
      opened.push(spawn('charmap.exe'));
      await wait(1500);
      console.log('charmap to front:', front(opened[1]));
      check(await mood('drifted'), 'using another app for a while counts as drifting');
      check((await state()).session.away?.key === 'charmap.exe', 'it knows which app, in memory');
      await bubble.waitForSelector('#ask:not([hidden])', { timeout: 3000 });
      check(await shown('bubble') && (await bubble.textContent('#question')) === 'Is Charmap work today?' && /first|name three layers/.test(await bubble.textContent('#step')), 'the bubble asks about it');
      await shot(bubble, 'ask');
      front(opened[0]);
      check(await mood('working') && await drums(), 'going back to the work app brings the drums back');
    }

    if (windows) {
      front(opened[1]);
      await mood('drifted');
      // Point at the sphere first and then move over to the question, as a person does.
      await mouse.move(await middle('sphere'));
      await wait(1200);
      await mouse.move(await middle('bubble'));
      await wait(700);
      await mouse.click();
      check(await mood('working') && await drums(), 'one click on the question brings the music back');
      await wait(400);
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
    await clickSphere(2);
    check(await mood('paused'), 'double-click pauses');
    await wait(700);
    await clickSphere(2, 500);
    check(await mood('working'), 'a slow double-click counts too');
    check(await gone(), 'and leaves the panel closed');
    await wait(700);
    await clickSphere(2);
    await mood('paused');
    const { left } = (await state()).session;
    await idle(999);
    await wait(2200);
    const paused = (await state()).session;
    check(paused.left === left && !paused.drifted, 'a pause stops the clock and is never a drift');
    check((await sphere.evaluate(() => samDebug.engine.master.gain.value)) < 0.02, 'a pause is silent');
    await idle(0);
    await clickSphere(2);
    await wait(900);
    await clickSphere();
    await wait(1100);
    check(await shown(), 'one click opens the panel');
    await shot(panel, 'session');
    check(await panel.evaluate(() => { const m = document.querySelector('main'); return !m.classList.contains('closed') && getComputedStyle(m).opacity === '1'; }), 'and it has poured itself out in full');
    await panel.locator('#volume').fill('0');
    await wait(400);
    const quiet = await sphere.evaluate(() => ({ out: samDebug.engine.volume.gain.value, music: samDebug.engine.master.gain.value }));
    check(quiet.out < 0.001 && quiet.music > 0.5 && (await panel.textContent('#volume-text')) === 'Muted', 'the volume slider goes all the way down, and the music carries on underneath');
    await panel.locator('#volume').fill('100');
    await wait(400);
    check((await sphere.evaluate(() => samDebug.engine.volume.gain.value)) > 0.99 && (await state()).settings.volume === 1, 'and back up');
    await fits('in a session');
    if (windows) await picture('session');
    await panel.evaluate(() => sam.send('hide-panel'));
    await wait(500);
    check(!(await shown()), 'closing it takes it away');
    await panel.evaluate(() => { sam.send('stop'); sam.send('panel'); });
    await wait(900);
    check(await shown(), 'and it opens again');
    await panel.evaluate((work) => sam.send('start', { step: 'Open the file, name three layers', minutes: 25, work }), windows ? ['notepad.exe'] : []);
    check(await mood('working') && await gone(), 'and a new session starts from there');
  }

  if (part('note')) {
    if (await shown()) await panel.evaluate(() => sam.send('hide-panel'));
    if (windows) front(opened[0]);
    await wait(1200);
    const openNote = () => (keys ? keys(0x11, 0x12, 0x4e) : panel.evaluate(() => sam.send('note'))); // Ctrl Alt N
    await openNote();
    await wait(700);
    check(await shown('note'), 'the box for a thought opens');
    await note.fill('#thought', 'reply to mum');
    await shot(note, 'note');
    const swell = sphere.evaluate(() => new Promise((done) => { let most = 0; const id = setInterval(() => { most = Math.max(most, samDebug.look().puff); }, 8); setTimeout(() => { clearInterval(id); done(most); }, 1500); }));
    await note.press('#thought', 'Enter');
    await wait(150);
    check((await note.evaluate(() => document.getAnimations().length)) > 0 && (await state()).parked.some((p) => p.text === 'reply to mum'), 'Enter parks it, and it turns into a drop');
    if (windows) { console.log('in front:', inFront()); check(inFront() === 'notepad.exe', 'and the work app is in front again'); }
    const puff = await swell;
    console.log(`swelled by ${puff.toFixed(2)}`);
    check(!(await shown('note')) && puff > 0.18, 'the ball swallows it');
    check(await shown('bubble') && (await bubble.textContent('#tell')) === 'Kept. Back to: Open the file, name three layers', 'and says that it was kept');
    await shot(bubble, 'kept');
    await wait(1900);
    check(!(await shown('bubble')) || !/^Kept/.test(await bubble.textContent('#tell')), 'for a moment'); // with the mouse still on the ball it goes on to the time left

    await openNote();
    await wait(700);
    await note.fill('#thought', 'buy milk');
    if (windows) front(opened[0]);
    else await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('note')).emit('blur'));
    await wait(700);
    check((await state()).parked.some((p) => p.text === 'buy milk'), 'clicking away saves it too');
    await wait(900);
    await panel.evaluate(() => sam.send('panel'));
    await wait(900);
    check((await panel.textContent('#count')) === '2 waiting', 'the panel says how many are waiting');
    await panel.click('#open-parked');
    await wait(700);
    check((await state()).session && (await panel.isVisible('text=reply to mum')) && (await panel.isVisible('text=buy milk')), 'the list shows during a session');
    await fits('with the list open');
    await shot(panel, 'parked-session');
    // Ticked off, it is crossed out first and then closes up, a little at a time.
    const heights = panel.evaluate(() => new Promise((done) => { const li = document.querySelector('#parked-list li'), seen = new Set(); const id = setInterval(() => { if (li.isConnected) seen.add(li.offsetHeight); }, 8); setTimeout(() => { clearInterval(id); done([...seen]); }, 1100); }));
    await panel.click('#parked-list label');
    const steps = await heights;
    console.log('ticked off, its height was', steps.join(' '));
    check((await state()).parked.length === 1 && (await panel.locator('#parked-list li').count()) === 1 && steps.length > 4, 'and can be ticked off there, without a jump');
    await panel.keyboard.press('Escape');
    await wait(500);
    check(await shown() && !(await panel.isVisible('#parked-list')), 'Esc closes the list and not the panel');
    await panel.evaluate(() => sam.send('stop'));
    await wait(900);
    if (!(await shown())) await panel.evaluate(() => sam.send('panel'));
    await wait(700);
    await panel.click('#open-parked');
    await wait(700);
    await shot(panel, 'parked');
    await panel.click('#parked-list label');
    await wait(1000);
    check(!(await state()).parked.length && !(await panel.locator('#parked-list li').count()) && (await panel.textContent('#count')) === 'None waiting', 'ticking it off clears it');
    await panel.click('#sheet-parked .done');
    await wait(600);

    await panel.fill('#minutes', '37');
    await panel.press('#minutes', 'ArrowUp');
    check((await panel.inputValue('#minutes')) === '40', 'any length can be typed or stepped');
    await panel.fill('#minutes', '7');
    await panel.click('#open-sound');
    await wait(700);
    await panel.click('[name=buildUp][value=yes]');
    await wait(600);
    await fits('with the sound open');
    await shot(panel, 'build');
    await panel.click('#sheet-sound .done');
    await wait(600);
    await panel.click('#start');
    await mood('working');
    await wait(2500);
    const s = (await state()).session;
    check(s && s.minutes === 7, 'the session is as long as you asked');
    check(beats(await gains()) < 0.01, 'building up starts with no drums');
    await set({ buildUp: false });
    await panel.evaluate(() => sam.send('panel'));
    await wait(600);
  }

  if (part('calm')) {
    await set({ energy: 0.3 });
    check(await sphere.waitForFunction(() => /^half/.test(samDebug.engine.status.plays.drums), null, { polling: 20, timeout: 9000 }).then(() => true, () => false), 'a lower level plays half time, from the next line of four bars');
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
    check((await tone()) > 5000 && (await gains()).melody > 0.9, 'and so can coming back');
  }

  if (part('extras')) {
    await panel.evaluate((work) => { sam.send('stop'); sam.send('start', { step: 'Open the file, name three layers', minutes: 25, work }); }, windows ? ['notepad.exe'] : []);
    await wait(900);
    await panel.evaluate(() => sam.send('panel'));
    await wait(900);
    const { minutes } = (await state()).session;
    await panel.click('#more10');
    await wait(300);
    check((await state()).session.minutes === minutes + 10, 'ten minutes can be added while it runs');
    // The last minute is too far away to wait for, so the bubble is told that it has come.
    await bubble.evaluate(async () => { const s = await sam.snapshot(); render({ ...s, bubble: 'more' }); document.getElementById('ask').click(); });
    await wait(300);
    check((await state()).session.minutes === minutes + 20, 'the bubble in the last minute adds ten too');
    await panel.click('#stop');
    await wait(900);
    check((await panel.isVisible('#start')) && !(await panel.isVisible('#pause')) && /^\d+ minutes? in\. What's next\?$|^First small step$/.test(await panel.textContent('#step-label')), 'stopping leads straight to the next start');

    // Pull Sam round the ring: from where it is to a quarter of the way, and then on past the top.
    const box = await panel.locator('#dish').boundingBox();
    const at = (part) => [box.x + box.width / 2 + Math.sin(part * 2 * Math.PI) * box.width * 0.365, box.y + box.height / 2 - Math.cos(part * 2 * Math.PI) * box.width * 0.365];
    await panel.fill('#minutes', '25');
    await panel.mouse.move(...at(25 / 60));
    await panel.mouse.down();
    for (let i = 25; i >= 15; i--) await panel.mouse.move(...at(i / 60));
    const quarter = await panel.inputValue('#minutes');
    for (let i = 15; i <= 75; i += 3) await panel.mouse.move(...at(i / 60));
    await panel.mouse.up();
    check(quarter === '15' && (await panel.inputValue('#minutes')) === '75' && (await panel.textContent('#unit')) === '1 h 15 min', 'pulling Sam round sets the time, and past the top it goes into the next hour');

    await panel.evaluate(() => { sam.send('park', 'reply to mum'); });
    await wait(500);
    await panel.click('#open-parked');
    await wait(700);
    await panel.click('.use');
    await wait(700);
    check((await panel.inputValue('#step')) === 'reply to mum' && (await state()).parked.length === 1, 'a parked thought can become the next step, and stays on the list until it is ticked off');
    await panel.fill('#minutes', '25');
    await shot(panel, 'use');
    await panel.click('#open-sound');
    await wait(700);
    await panel.click('[name=motion][value=no]');
    await wait(400);
    const [c, d] = [await sphere.evaluate(() => samDebug.look().angle), (await wait(600), await sphere.evaluate(() => samDebug.look().angle))];
    check(c === d, 'everything can be told to keep still');
    await panel.click('[name=motion][value=yes]');
    await panel.evaluate(() => sam.send('break'));
    await wait(2600);
    const rest = (await state()).session;
    check(rest.rest && rest.minutes === 5 && (await sphere.evaluate(() => samDebug.look().mood)) === 'resting' && beats(await gains()) < 0.02 && (await gains()).pad > 0.3, 'a break is calm music without drums, and the ball rests');
    await idle(999);
    await wait(2500);
    check(!(await state()).session.drifted, 'nothing counts as drifting in a break');
    await idle(0);
    await panel.evaluate(() => sam.send('panel'));
    await wait(900);
    await shot(panel, 'break');
    await fits('in a break');
    await panel.click('#pause');
    await wait(700);
    check(!(await state()).session && (await panel.inputValue('#step')) === 'Open the file, name three layers', 'after a break it offers the step from before');
    await panel.evaluate(() => { sheet('sound'); sam.send('hide-panel'); });
    await wait(600);
    await panel.evaluate(() => sam.send('panel'));
    await wait(900);
    check(!(await panel.isVisible('#sheet-sound')), 'it opens on the panel itself the next time');
    await panel.fill('#step', 'Open the file, name three layers');
    await panel.press('#step', 'Enter');
    check(await mood('working') && (await state()).session.step === 'Open the file, name three layers', 'and Enter goes on with it');
    await gone();
  }

  if (part('end')) {
    if (!(await shown())) { await clickSphere(); await wait(1100); }
    await panel.click('#stop');
    await wait(800);
    check(!(await state()).session, 'ending works');
    await panel.evaluate(() => sam.send('start', { step: 'secret words', minutes: 0.05, work: [] }));
    if (windows) { await wait(600); front(opened[0]); }
    await wait(5500);
    check(!(await state()).session && await shown(), 'a finished session opens the panel');
    if (windows) { console.log('in front:', inFront()); check(inFront() === 'notepad.exe', 'without taking the keyboard from the work app'); }
    check((await panel.isVisible('#longer')) && (await panel.isVisible('#rest')), 'and offers ten more minutes or a break');
    await fits('at the end');
    await shot(panel, 'done');
    if (windows) await picture('done');
    await panel.click('#longer');
    await wait(900);
    const again = (await state()).session;
    check(again && again.minutes === 10 && again.step === 'secret words', 'ten more minutes go on with the same step');
    await panel.evaluate(() => { sam.send('stop'); sam.send('panel'); });
    await wait(900);
    if (built) {
      // The real check against GitHub, with the same network rules as the installed app.
      await panel.evaluate(() => sam.send('update'));
      await wait(500);
      let status = 'checking';
      for (let i = 0; i < 40 && status === 'checking'; i++) { await wait(500); status = (await state()).update.status; }
      console.log('update check:', status, '|', await panel.textContent('#version-text'));
      check(['none', 'latest', 'downloading', 'ready'].includes(status), 'the update check reaches GitHub');
    }
    await panel.evaluate(() => { sam.send('start', { minutes: -5, work: [] }); sam.send('start', { minutes: 25 }); });
    await wait(1200);
    check(!(await state()).session, 'bad input is ignored');
  }

  const changed = await app.evaluate(() => [...global.sizes]);
  const [have, room] = await app.evaluate(({ BrowserWindow, screen }) => [BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('panel')).getBounds().height, screen.getPrimaryDisplay().workArea.height]);
  console.log(`the panel is ${have} high in ${room}, changes: ${changed}`);
  check(!changed.length && have === Math.min(642, room), 'the panel was the same size all along');
  const log = fs.readFileSync(path.join(profile, 'test-log.jsonl'), 'utf8');
  console.log(log);
  check(!/secret|layers|notepad|charmap|mum|milk/i.test(log), 'the log holds no typed words or app names');
  await app.close();
  check(true, 'the app quits');
})().catch((e) => { console.error(e); failed++; }).finally(() => {
  for (const p of opened) p.kill();
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
});
