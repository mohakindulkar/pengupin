'use strict';
// Windows only: installs this version, offers it a newer one from this computer, and checks it updates itself.
// Needs two builds: dist/ (this version) and dist-next/ (version 99.0.0).
const { _electron } = require('playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const home = path.join(process.env.LOCALAPPDATA, 'Programs', 'back-to-sam');
const exe = path.join(home, 'Back to Sam.exe');
const versionOf = () => {
  try { return execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Item '${exe}').VersionInfo.ProductVersion`]).toString().trim(); } catch { return ''; }
};

(async () => {
  const setup = fs.readdirSync(path.join(root, 'dist')).find((f) => /^BackToSam-Setup-.*\.exe$/.test(f));
  execFileSync(path.join(root, 'dist', setup), ['/S']);
  console.log('installed', versionOf());
  if (!versionOf().startsWith(require('../package.json').version)) throw new Error('the installer did not install this version');

  const server = http.createServer((q, r) => {
    const file = path.join(root, 'dist-next', path.basename(decodeURIComponent(q.url.split('?')[0])));
    if (!fs.existsSync(file)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-length': fs.statSync(file).size });
    fs.createReadStream(file).pipe(r);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  // Point the installed copy at this computer instead of GitHub.
  fs.writeFileSync(path.join(home, 'resources', 'app-update.yml'), `provider: generic\nurl: http://127.0.0.1:${server.address().port}\nupdaterCacheDirName: back-to-sam-updater\n`);

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sam-'));
  const app = await _electron.launch({ executablePath: exe, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--user-data-dir=${profile}`] });
  await wait(2500);
  const panel = app.windows().find((w) => w.url().includes('panel'));
  // Nobody presses anything: it has to find the new version by itself.
  await panel.waitForFunction(() => document.getElementById('update').textContent === 'Restart to update', null, { timeout: 90000 });
  console.log('PASS it found and downloaded the new version by itself');
  fs.mkdirSync(path.join(root, 'dist', 'shots'), { recursive: true });
  await panel.screenshot({ path: path.join(root, 'dist', 'shots', 'update.png'), omitBackground: true }).catch(() => {});
  await panel.click('#update').catch(() => {}); // the window closes under the click

  for (let i = 0; i < 60 && !versionOf().startsWith('99.'); i++) await wait(1000);
  if (!versionOf().startsWith('99.')) throw new Error(`still on ${versionOf()}`);
  console.log('PASS one click installed it');
  const running = () => execFileSync('tasklist', ['/FI', 'IMAGENAME eq Back to Sam.exe']).toString().includes('Back to Sam');
  for (let i = 0; i < 30 && !running(); i++) await wait(1000);
  if (!running()) throw new Error('it did not open again');
  console.log('PASS it opened again');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
