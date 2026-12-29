'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { DriftDetector, identify } = require('../src/drift');
const { mixAt, quarterAt, stageAt } = require('../src/session');
const { Arranger, KEYS, BEATS, SONGS } = require('../src/arrange');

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

test('building up goes from no drums to the slider in 10 minutes, and starts over at 12', () => {
  const { climb } = require('../src/session');
  const beat = (t, peak = 1) => mixAt({ progress: 0.3, elapsed: t, building: true, energy: climb(t, peak) });
  assert.equal(beat(0).full + beat(0).half + beat(0).bass, 0);
  assert.ok(beat(200).half > 0 && beat(200).full === 0, 'half-time on the way');
  for (let t = 30, last = 0; t <= 600; t += 30) { const e = climb(t, 0.8); assert.ok(e > last && e <= 0.8); last = e; }
  assert.equal(climb(600, 0.8), 0.8);
  assert.equal(climb(719, 0.8), 0.8);
  assert.equal(beat(720).full + beat(720).half, 0, 'back to no drums');
  assert.equal(climb(1320, 0.8), 0.8, 'and up again');
});

test('parts of Windows are never offered as work and never count as drifting', () => {
  for (const exe of ['SearchHost.exe', 'msedgewebview2.exe', 'Cloudflare WARP.exe']) assert.equal(identify({ exe, title: 'x', own: false }), null);
  const d = new DriftDetector({ work: ['code.exe'], speed: 'demo' });
  for (let t = 0; t < 60; t++) assert.equal(d.tick(t, { exe: 'SearchHost.exe', title: 'Search', own: false }, 0), null);
});

/** Plays bars 0 to `n`, with `want` for each bar. */
function perform(n, want, random = () => 0) {
  const a = new Arranger(random);
  return Array.from({ length: n }, (_, bar) => ({ bar, ...a.step(bar, { quarter: 0, stage: 'full', ...want(bar) }) }));
}
const name = (r) => r.drums && r.drums.name;
/** [name, bars it stayed] for everything the drums did. */
function runs(played) {
  const out = [];
  for (const r of played) { const last = out[out.length - 1]; if (last && last[0] === name(r)) last[1]++; else out.push([name(r), 1]); }
  return out;
}

test('drum and bass starts with a roll and then jungle, and each beat stays for about 30 seconds', () => {
  for (const seed of [0, 0.3, 0.6, 0.99]) {
    const list = runs(perform(400, () => ({}), () => seed));
    assert.match(list[0][0], /^roll/);
    assert.match(list[1][0], /^jungle/);
    const beats = list.filter(([n]) => BEATS.full.includes(n)).slice(0, -1);
    for (const [n, bars] of beats) assert.ok(bars * 1.412 > 25 && bars * 1.412 < 40, `${n} stayed ${bars} bars`);
    assert.ok(beats.every(([n]) => n.startsWith('jungle')), 'only jungle');
    list.forEach(([n], i) => { if (i) assert.notEqual(BEATS.full.includes(n), BEATS.full.includes(list[i - 1][0]), 'always a roll or a break in between'); });
    assert.ok(list.some(([n]) => n.startsWith('amen')) && list.some(([n]) => n.startsWith('roll1')) && list.some(([n]) => n.startsWith('roll2')));
  }
});

test('going up to drum and bass starts a roll on the very next bar, and the beat lands on an even one', () => {
  for (const at of [10, 11]) {
    const played = perform(20, (bar) => ({ stage: bar < at ? 'mid' : 'full' }));
    assert.match(name(played[at - 1]), /^mid/);
    assert.match(name(played[at]), /^roll/);
    assert.ok(played[at].hold, 'the bass waits for the drop');
    assert.match(name(played[12]), /^jungle/);
    assert.ok(played[12].hits.some((h) => h.name === 'hit-crash') && !played[12].hold);
  }
});

test('the key goes up by one or two at every quarter, comes home at 90%, and the chords change', () => {
  assert.deepEqual([0, 0.24, 0.25, 0.5, 0.75, 0.89, 0.9, 1].map(quarterAt), [0, 0, 1, 2, 3, 3, 0, 0]);
  for (let i = 1; i < KEYS.length; i++) assert.ok([1, 2].includes(KEYS[i] - KEYS[i - 1]));
  const played = perform(200, (bar) => ({ quarter: quarterAt(bar / 200) }));
  const keys = played.filter((r, i) => i && r.up !== played[i - 1].up);
  assert.deepEqual(keys.map((r) => r.up), [1, 3, 4, 0]);
  for (const r of keys) assert.equal(r.bar % 8, 0, 'only on a line of eight bars');
  assert.ok(keys[3].hits.some((h) => h.name === 'hit-home'));
  assert.equal(new Set(SONGS).size, 4);
});

test('every new beat brings one effect, and a new key brings a swell and a drop', () => {
  const played = perform(400, (bar) => ({ quarter: quarterAt(bar / 400) }));
  const fx = played.flatMap((r) => r.hits.filter((h) => h.name.startsWith('fx')).map((h) => [r.bar, h.name]));
  assert.equal(new Set(fx.map(([, n]) => n)).size, 5, 'all of them get used');
  fx.forEach(([bar], i) => { if (i) assert.ok(bar - fx[i - 1][0] >= 8, 'never on top of each other'); });
  const drops = fx.filter(([, n]) => n === 'fx-drop').map(([b]) => b);
  assert.equal(drops.length, 3);
  for (const b of drops) assert.ok(played.slice(b - 4, b).some((r) => r.hits.some((h) => h.name === 'rise')));
});

test('the same beat is there after a drift', () => {
  const played = perform(80, (bar) => ({ away: bar >= 12 && bar < 17 }));
  assert.equal(played[14].drums, null);
  assert.deepEqual(played[17].drums, played[11].drums);
  assert.equal(name(played[23]), name(played[11]), 'and it stays for a while');
});

test('every file the arranger can ask for exists, and it asks in time', () => {
  const have = new Set(require('fs').readdirSync(`${__dirname}/../src/music`).map((f) => f.replace('.ogg', '')));
  let seed = 3;
  const a = new Arranger(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
  let ready = a.soon();
  for (let bar = 0; bar < 3000; bar++) {
    const r = a.step(bar, { quarter: quarterAt((bar % 1000) / 1000), stage: stageAt((bar % 90) / 90), away: bar % 130 > 120 });
    for (const n of [`pad-${r.song}`, `melody-${r.song}`, `bass-${r.song}-roll`, ...(r.drums ? [r.drums.name] : [])]) assert.ok(ready.includes(n), `bar ${bar}: ${n} was not ready`);
    for (const h of r.hits) assert.ok(have.has(h.name), h.name);
    ready = a.soon();
    for (const n of ready) assert.ok(have.has(n), n);
  }
});
