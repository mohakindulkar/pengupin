'use strict';
// Records a short session with the app's own engine, faster than real time.
// npm run preview -- <out.wav> <minutes> <plan.json>   The plan: [[from second, { energy, texture, away }], ...]
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, '..', 'src');
const music = process.env.MUSIC || path.join(src, 'music');
const [out, minutes, plan] = process.argv.slice(process.argv.findIndex((a) => a.endsWith('preview.js')) + 1).filter((a) => !a.startsWith('--'));

app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false, nodeIntegration: true, contextIsolation: false } });
  await w.loadURL('about:blank');
  const js = (code) => w.webContents.executeJavaScript(code);
  for (const f of ['session.js', 'arrange.js', 'ui/audio.js']) await js(`((module) => { ${fs.readFileSync(path.join(src, f), 'utf8')}; if (typeof mixAt === 'function') Object.assign(window, { mixAt, climb, quarterAt, stageAt }); })(undefined);0`);
  const log = await js(`(async () => {
    const fs = require('fs'), RATE = 44100, seconds = ${Number(minutes) * 60}, plan = ${fs.readFileSync(plan, 'utf8')};
    const files = Object.fromEntries(fs.readdirSync(${JSON.stringify(music)}).map((f) => [f.slice(0, -4), new Uint8Array(fs.readFileSync(${JSON.stringify(music + '/')} + f))]));
    const ctx = new OfflineAudioContext(2, (seconds + 11) * RATE, RATE);
    ctx.resume = ((go) => function () { return this.state === 'suspended' ? go.call(this) : Promise.resolve(); })(ctx.resume);
    let seed = ${Number(process.env.SEED || 5)};
    const engine = new SamAudio.Engine(files, ctx, () => (seed = (seed * 16807) % 2147483647) / 2147483647);
    await engine.ready;
    engine.begin();
    clearInterval(engine.timer);
    const log = [];
    let last = '', most = 0;
    const tick = async (t) => {
      if (t >= seconds) { if (engine.arranger.last === null) engine.land(); engine.plan(); return note(t); }
      const { energy = 0.8, texture = 'none', away = false } = plan.reduce((v, [from, p]) => (t >= from ? { ...v, ...p } : v), {});
      const mix = mixAt({ progress: t / seconds, elapsed: t, energy, drifted: away });
      engine.apply(mix, { texture, away, horn: true, quarter: quarterAt(t / seconds), stage: away || mix.half + mix.full > 0 ? stageAt(energy) : 'none' });
      await engine.stock();
      note(t);
    };
    const note = (t) => {
      most = Math.max(most, engine.buffers.size);
      const { plays, up } = engine.status;
      const now = JSON.stringify([plays.drums, plays.pad, plays.bass, up]);
      if (now !== last) { last = now; log.push(t.toFixed(1) + ' s  bar ' + engine.bar + '  ' + [plays.drums, plays.pad, plays.bass, '+' + up].join('  ')); }
    };
    await tick(0);
    for (let t = 0.2; t < seconds + 10; t += 0.2) ctx.suspend(t).then(async () => { await tick(t); ctx.resume(); });
    const b = await ctx.startRendering();
    const x = new Float32Array(b.length * 2);
    for (const c of [0, 1]) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) x[2 * i + c] = d[i]; }
    fs.writeFileSync(${JSON.stringify(`${out}.f32`)}, new Uint8Array(x.buffer));
    return [...log, 'open files at most: ' + most];
  })()`);
  console.log(log.join('\n'));
  const { status, stderr } = require('child_process').spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', '44100', '-ac', '2', '-i', `${out}.f32`, out]);
  fs.unlinkSync(`${out}.f32`);
  if (status) throw new Error(String(stderr));
  app.quit();
}).catch((e) => { console.error(e); app.exit(1); });
