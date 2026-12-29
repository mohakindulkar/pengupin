'use strict';
// Rewrites src/music from tools/synth.js. Needs ffmpeg and the folder of samples.  npm run music -- <folder> [name ...]
// The samples may not be shared as they are, so they are not in this repository. See CREDITS.md.
// PART=1/4 makes every fourth file, so that four can run at once.
const { app, BrowserWindow } = require('electron');
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const out = process.env.OUT || path.join(__dirname, '..', 'src', 'music');
// How loud each kind of file is, as people hear it (LUFS). The app's mixer then works from known levels.
const LOUDNESS = [[/^jungle/, -14.5], [/^mid/, -17], [/^half/, -20], [/^amen/, -15], [/^roll\d-/, -16.5], [/^turn/, -20], [/^bass/, -17], [/^pad/, -21.6], [/^melody/, -25.3],
  [/^rain/, -36], [/^pink/, -37.6], [/^hit-crash/, -23], [/^hit-home/, -23.7], [/^hit-horn/, -17], [/^rise/, -25], [/^fx-drop/, -19], [/^fx-(sweep|roll)/, -21.5], [/^fx/, -20]];
const [folder, ...only] = process.argv.slice(process.argv.findIndex((a) => a.endsWith('make-music.js') || a.endsWith('tools/make-music.js')) + 1).filter((a) => !a.startsWith('--'));
const [part, parts] = (process.env.PART || '0/1').split('/').map(Number);

app.whenReady().then(async () => {
  if (!folder || !fs.existsSync(folder)) throw new Error('Give the folder of samples: npm run music -- <folder>');
  const w = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false, nodeIntegration: true, contextIsolation: false } });
  await w.loadURL('about:blank');
  const js = (code) => w.webContents.executeJavaScript(code);
  await js(`${fs.readFileSync(path.join(__dirname, 'synth.js'), 'utf8')};samples(${JSON.stringify(path.resolve(folder))});0`);
  const names = (await js('Object.keys(jobs)')).filter((n) => !only.length || only.some((o) => n.startsWith(o))).filter((_, i) => i % parts === part);
  for (const name of names) {
    const bytes = Buffer.from(await js(`jobs[${JSON.stringify(name)}]().then(([l, r]) => {
      const x = new Float32Array(l.length * 2);
      for (let i = 0; i < l.length; i++) { x[2 * i] = l[i]; x[2 * i + 1] = r[i]; }
      return new Uint8Array(x.buffer);
    })`));
    const pcm = ['-f', 'f32le', '-ar', '44100', '-ac', '2', '-i', '-'];
    const heard = Number(spawnSync('ffmpeg', ['-nostats', ...pcm, '-af', 'apad=pad_dur=1,ebur128', '-f', 'null', '-'], { input: bytes, maxBuffer: 1e8 }).stderr.toString().match(/I:\s+(-?[\d.]+) LUFS/g).pop().match(/-?[\d.]+/)[0]);
    const gain = LOUDNESS.find(([r]) => r.test(name))[1] - heard;
    const made = spawnSync('ffmpeg', ['-v', 'error', '-y', ...pcm, '-af', `volume=${gain}dB,alimiter=limit=0.97:level=0:attack=1:release=30`, '-ar', '44100', '-c:a', 'libvorbis', '-q:a', /rain|pink/.test(name) ? '3' : '5', path.join(out, `${name}.ogg`)], { input: bytes });
    if (made.status) throw new Error(`${name}: ${made.stderr}`);
    const peak = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4).reduce((p, v) => Math.max(p, Math.abs(v)), 0);
    console.log(name.padEnd(10), 'peak', (20 * Math.log10(peak) + gain).toFixed(1), 'dB');
  }
  app.quit();
}).catch((e) => { console.error(e); app.exit(1); });
