'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { DriftDetector, identify } = require('../src/drift');
const { mixAt, quarterAt, stageAt } = require('../src/session');
const BAR = (60 / 170) * 4;
const { Arranger, KEYS, BEATS, TINY, SONGS } = require('../src/arrange');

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

/** Plays the bar that leads in and then bars 0 to `n`, with `want` for each bar. */
function perform(n, want, random = () => 0) {
  const a = new Arranger(random);
  a.step(-1, { quarter: 0, stage: 'full', ...want(0) });
  return Array.from({ length: n }, (_, bar) => ({ bar, ...a.step(bar, { quarter: 0, stage: 'full', ...want(bar) }) }));
}
const name = (r) => r.drums && r.drums.name;
/** [name, bars it stayed] for everything the drums did. */
/** The same bars, with every one-bar guest counted as part of the beat it visits. */
function whole(played) {
  let beat = null;
  return played.map((r) => { if (TINY.includes(name(r))) return { ...r, drums: beat }; beat = r.drums; return r; });
}

function runs(played) {
  const out = [];
  for (const r of played) { const last = out[out.length - 1]; if (last && last[0] === name(r)) last[1]++; else out.push([name(r), 1]); }
  return out;
}

test('everything is counted in eights: a beat lands on the one, stays three lines of eight, and ends in a roll', () => {
  for (const seed of [0, 0.3, 0.6, 0.99]) {
    const a = new Arranger(() => seed);
    assert.match(a.step(-1, { quarter: 0, stage: 'full' }).drums.name, /^roll/, 'one bar leads in');
    const played = whole(perform(400, () => ({}), () => seed));
    assert.match(name(played[0]), /^jungle/, 'and the first beat is on the very first bar');
    const list = runs(played);
    let bar = 0;
    const kinds = list.map(([n, bars]) => { const at = bar; bar += bars; return { n, bars, at }; });
    kinds.slice(0, -1).forEach(({ n, bars, at }, i) => {
      if (!BEATS.full.includes(n)) return;
      assert.equal(at % 8, 0, `${n} starts on bar ${at}`);
      let fill = i + 1;
      if (/^amen/.test(kinds[fill].n)) fill++;
      if (!kinds[fill]) return;
      assert.match(kinds[fill].n, /^roll/, 'the roll is always last');
      assert.equal(kinds[fill].bars, 1, 'for exactly four beats');
      assert.equal(kinds[fill].at + 1 - at, 24, 'about 34 seconds in all');
    });
    assert.ok(list.some(([n]) => n.startsWith('amen')));
  }
});

test('in sessions of any length, beats and keys only change on the count', () => {
  for (const minutes of [1, 2, 3, 7, 25]) {
    const bars = Math.ceil((minutes * 60) / BAR);
    const played = whole(perform(bars, (bar) => ({ quarter: quarterAt(bar / bars) })));
    played.forEach((r, i) => {
      if (!i) return;
      if (r.up !== played[i - 1].up) assert.equal(r.bar % 8, 0, `${minutes} min: key at bar ${r.bar}`);
      if (/^jungle/.test(name(r)) && name(r) !== name(played[i - 1])) {
        assert.equal(r.bar % 8, 0, `${minutes} min: ${name(r)} at bar ${r.bar}`);
        assert.match(name(played[i - 1]), /^roll/);
        const began = played.findIndex((q) => q.drums && q.drums.origin === played[i - 1 - (/^amen/.test(name(played[i - 2])) ? 2 : 1)].drums.origin);
        assert.ok(r.bar - began >= 16, `${minutes} min: the beat before bar ${r.bar} only had ${r.bar - began} bars`);
      }
    });
  }
});

test('when the time is up the music finishes its line, with a roll, and lands on the one', () => {
  for (let end = 40; end < 48; end++) {
    const a = new Arranger(() => 0);
    const out = [];
    for (let bar = -1; bar < end; bar++) a.step(bar, { quarter: 0, stage: 'full' });
    const last = a.land(end);
    assert.ok(last % 4 === 0 && last > end && last <= end + 4);
    assert.equal(a.land(end + 1), last, 'asking twice changes nothing');
    for (let bar = end; bar <= last; bar++) out.push(a.step(bar, { quarter: 0, stage: 'full' }));
    assert.match(name(out[out.length - 2]), /^roll/);
    assert.equal(out[out.length - 1].drums, null);
    assert.ok(out[out.length - 1].hits.some((h) => h.name === 'hit-home'));
  }
});

test('moving the slider up to drum and bass brings a roll, then the beat on the next line of four', () => {
  for (const at of [8, 9, 10, 11]) {
    const played = perform(20, (bar) => ({ stage: bar < at ? 'mid' : 'full' }));
    assert.match(name(played[11]), /^roll/);
    assert.ok(played[11].hold, 'the bass waits for the drop');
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
  assert.equal(new Set(SONGS.flat()).size, SONGS.flat().length, 'every quarter has pairs of its own');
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
    for (const n of [r.pad, r.melody, r.bass, ...(r.drums ? [r.drums.name] : [])]) assert.ok(ready.includes(n), `bar ${bar}: ${n} was not ready`);
    for (const h of r.hits) assert.ok(have.has(h.name), h.name);
    ready = a.soon();
    for (const n of [r.pad, r.melody, r.bass, ...(r.drums ? [r.drums.name] : [])]) assert.ok(ready.includes(n), `bar ${bar}: ${n} was let go while it plays`);
    for (const n of ready) assert.ok(have.has(n), n);
  }
});

test('drum and bass has its own chords, tune and bass, from the first beat to the last', () => {
  const played = perform(80, (bar) => ({ stage: bar < 30 ? 'half' : bar < 60 ? 'full' : 'none' }));
  for (const r of played) {
    const full = BEATS.full.includes(name(r)) || (/^(roll|amen|tiny)/.test(name(r)) && r.bar > 32);
    assert.match([r.pad, r.melody, r.bass].join(' '), full ? /^wash-\S+ voice-\S+ bass-\S+-(held|pushed)$/ : /^pad-\S+ melody-\S+ bass-\S+-long$/, `bar ${r.bar}`);
    assert.equal(new Set([r.pad, r.melody, r.bass].map((n) => n.split('-')[1])).size, 1, 'all on the same chords');
  }
  assert.equal(new Set(played.filter((r) => /held|pushed/.test(r.bass)).map((r) => r.bass.split('-')[2])).size, 2, 'and the bass line changes with the beat');
});

test('the chords keep moving: a new pair with every beat, in an order that never settles', () => {
  let seed = 11;
  const played = perform(24 * 60, () => ({}), () => (seed = (seed * 16807) % 2147483647) / 2147483647);
  const lines = played.filter((r) => r.bar % 8 === 0).map((r) => r.pad.split('-')[1][1]), pairs = [];
  for (const r of played) if (r.bar % 8) assert.equal(r.pad, played[r.bar - 1].pad, 'chords only change on a line of eight');
  for (let i = 0; i < lines.length; i += 3) {
    assert.equal(lines[i], lines[i + 2], 'there, away and back');
    assert.ok(SONGS[0].includes(lines[i] + lines[i + 1]));
    pairs.push(lines[i]);
  }
  for (let i = 1; i < pairs.length; i++) assert.notEqual(pairs[i], pairs[i - 1], 'never the same pair twice in a row');
  for (let i = 0; i + 5 <= pairs.length; i += 5) assert.equal(new Set(pairs.slice(i, i + 5)).size, 5, 'all five before any comes again');
  assert.ok(new Set(Array.from({ length: pairs.length / 5 }, (_, i) => pairs.slice(i * 5, i * 5 + 5).join(''))).size > 6, 'in many orders');
});

test('a whole session goes through all fifteen', () => {
  let seed = 5;
  const played = perform(1060, (bar) => ({ quarter: quarterAt(bar / 1060) }), () => (seed = (seed * 16807) % 2147483647) / 2147483647); // 25 minutes
  assert.equal(new Set(played.map((r) => r.pad.split('-')[1][1])).size, 15);
});

test('every drum and bass beat has one bar of another beat in it, at the end of a line of eight', () => {
  const played = perform(24 * 12, () => ({})), at = [];
  for (let i = 0; i < played.length; i += 24) {
    const guests = played.slice(i, i + 24).filter((r) => TINY.includes(name(r)));
    assert.equal(guests.length, 1, `the beat at bar ${i}`);
    at.push(guests[0].bar - i);
    assert.equal(guests[0].drums.origin, guests[0].bar, 'from its own start');
    assert.equal(name(played[guests[0].bar + 1]), name(played[i]), 'and then the same beat goes on');
    assert.equal(played[guests[0].bar + 1].drums.origin, i, 'in step');
  }
  assert.deepEqual([...new Set(at)].sort((a, b) => a - b), [7, 15], 'not always in the same place');
  assert.equal(new Set(played.map(name).filter((n) => TINY.includes(n))).size, TINY.length);
  assert.ok(!perform(80, () => ({ stage: 'mid' })).some((r) => TINY.includes(name(r))), 'only in drum and bass');
});
