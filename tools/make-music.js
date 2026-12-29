'use strict';
// Rewrites src/music from tools/synth.js. Needs ffmpeg.  npm run music [name ...]
const { app, BrowserWindow } = require('electron');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const out = path.join(__dirname, '..', 'src', 'music');
// Average loudness of each file in dB. The app's mixer then works from known levels.
const LOUDNESS = { 'drums-a': -17, 'drums-b': -17, half: -22, 'bass-a': -18, 'bass-b': -18, pad: -23, 'melody-a': -28, 'melody-b': -28, rain: -40, pink: -40, 'hit-crash': -27, 'hit-home': -30 };
const only = process.argv.slice(2).filter((a) => LOUDNESS[a]);

app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
  await w.loadURL('about:blank');
  await w.webContents.executeJavaScript(fs.readFileSync(path.join(__dirname, 'synth.js'), 'utf8') + ';0');
  const kit = {};
  for (const f of fs.readdirSync(path.join(__dirname, 'kit'))) if (f.endsWith('.ogg')) kit[f.replace('.ogg', '')] = [...fs.readFileSync(path.join(__dirname, 'kit', f))];
  const names = await w.webContents.executeJavaScript(`makeMusic(${JSON.stringify(kit)}).then((j) => { window.jobs = Object.fromEntries(j); return Object.keys(jobs); })`);
  for (const name of names.filter((n) => !only.length || only.includes(n))) {
    const b64 = await w.webContents.executeJavaScript(`(async () => {
      const [l, r] = await jobs[${JSON.stringify(name)}]();
      const x = new Float32Array(l.length * 2);
      let sum = 0;
      for (let i = 0; i < l.length; i++) { x[2 * i] = l[i]; x[2 * i + 1] = r[i]; sum += (l[i] ** 2 + r[i] ** 2) / 2; }
      const k = 10 ** (${LOUDNESS[name]} / 20) / Math.sqrt(sum / l.length);
      let peak = 0;
      for (let i = 0; i < x.length; i++) { x[i] *= k; peak = Math.max(peak, Math.abs(x[i])); }
      window.peak = peak;
      const u = new Uint8Array(x.buffer);
      let s = '';
      for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
      return btoa(s);
    })()`);
    const peak = await w.webContents.executeJavaScript('window.peak');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', '44100', '-ac', '2', '-i', '-', '-c:a', 'libvorbis', '-q:a', '5', path.join(out, `${name}.ogg`)], { input: Buffer.from(b64, 'base64') });
    console.log(name.padEnd(10), 'peak', (20 * Math.log10(peak)).toFixed(1), 'dB');
  }
  app.quit();
}).catch((e) => { console.error(e); app.exit(1); });
