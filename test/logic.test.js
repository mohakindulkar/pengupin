'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { DriftDetector, identify } = require('../src/drift');
const { mixAt } = require('../src/session');

const ps = { exe: 'Photoshop.exe', title: 'reddit poster.psd' };
const wa = { exe: 'WhatsApp.exe', title: 'WhatsApp' };
const make = () => new DriftDetector({ work: ['photoshop.exe', 'chrome.exe'] });

test('a quick look at another app is not a drift', () => {
  const d = make();
  assert.equal(d.tick(0, ps, 0), null);
  assert.equal(d.tick(10, wa, 0), null);
  assert.equal(d.tick(60, wa, 0), null);
  assert.equal(d.tick(65, ps, 0), null);
  assert.equal(d.tick(80, wa, 0), null, 'the count starts again');
  assert.equal(d.state, 'working');
});

test('a minute away is a drift, counted from when it began', () => {
  const d = make();
  d.tick(0, ps, 0);
  d.tick(10, wa, 0);
  assert.deepEqual(d.tick(70, wa, 0), { type: 'drift', reason: 'other-app' });
  assert.equal(d.tick(90, wa, 0), null, 'only reported once');
  assert.deepEqual(d.tick(130, ps, 0), { type: 'return', awayFor: 120 });
});

test('thinking without touching the mouse is allowed for four minutes', () => {
  const d = make();
  assert.equal(d.tick(200, ps, 200), null);
  assert.deepEqual(d.tick(241, ps, 241), { type: 'drift', reason: 'idle' });
  assert.deepEqual(d.tick(250, ps, 0), { type: 'return', awayFor: 250 });
});

test('a site counts separately from its browser', () => {
  const yt = { exe: 'chrome.exe', title: '(3) lofi - YouTube - Google Chrome' };
  assert.equal(identify(yt).key, 'site:youtube');
  assert.equal(identify(ps).key, 'photoshop.exe', 'titles only matter in browsers');
  const d = make();
  d.tick(0, yt, 0);
  assert.equal(d.tick(61, yt, 0).type, 'drift');
  d.allow('site:youtube');
  assert.equal(d.tick(62, yt, 0).type, 'return', 'marking it as work brings the music back');
});

test('our own window and unknown windows never start or end a drift', () => {
  const d = make();
  d.tick(0, ps, 0);
  assert.equal(d.tick(100, { exe: 'x.exe', title: '', own: true }, 0), null);
  assert.equal(d.tick(200, null, 0), null);
  d.tick(210, wa, 0);
  assert.equal(d.tick(271, null, 0).type, 'drift', 'a gap in readings does not restart the count');
  assert.equal(d.tick(280, null, 0), null);
});

test('coming back from idle works even when the window cannot be read', () => {
  const d = make();
  assert.equal(d.tick(250, null, 250).type, 'drift');
  assert.equal(d.tick(255, { exe: '', title: '', own: true }, 0), null);
  assert.equal(d.tick(260, null, 0).type, 'return');
});

test('drifting removes the drums and keeps the ambient layer', () => {
  const m = mixAt({ progress: 0.5, energy: 1, drifted: true });
  assert.equal(m.half + m.full + m.bass + m.melody, 0);
  assert.ok(m.pad > 0 && m.texture > 0);
  const calm = mixAt({ progress: 0.5, energy: 0 });
  const calmDrift = mixAt({ progress: 0.5, energy: 0, drifted: true });
  assert.ok(calmDrift.pad <= calm.pad / 2 && calm.open === 1 && calmDrift.open === 0, 'with no drums to lose, the pad closes down');
  const off = mixAt({ progress: 0.5, energy: 1, drifted: true, reactions: false });
  assert.ok(off.full > 0, 'reactions off = an ordinary playlist, for comparison tests');
});

test('the slider starts at no drums, and every level stays between 0 and 1', () => {
  const none = mixAt({ progress: 0.5, energy: 0 });
  assert.equal(none.half + none.full + none.bass, 0);
  for (let p = 0; p <= 1; p += 0.05) for (let e = 0; e <= 1; e += 0.05) {
    for (const v of Object.values(mixAt({ progress: p, energy: e }))) assert.ok(v >= 0 && v <= 1);
  }
});

test('the end sounds like the beginning', () => {
  assert.equal(mixAt({ progress: 0.95, energy: 1 }).melody, mixAt({ progress: 0, elapsed: 0, energy: 1 }).melody);
});

test('the first session of the day holds the drums back for 30 seconds', () => {
  const at = (elapsed, intro) => mixAt({ progress: 0.02, elapsed, intro, energy: 1 });
  const early = at(29, true);
  assert.equal(early.full + early.half + early.bass, 0);
  assert.ok(early.pad > 0 && early.melody > 0, 'the music plays');
  assert.equal(at(30, true).full, mixAt({ progress: 0.5, energy: 1 }).full, 'then the drums come in at full weight');
  assert.ok(at(0, false).full > 0, 'later sessions start with drums');
});
