'use strict';
// Writes the music. Runs inside a hidden window, started by make-music.js, never in the app itself.
// The drums, one of the basses, the rain and the effects are mixed from a folder of samples (see CREDITS.md). The rest is synthesised.
// 170 BPM, eight-bar loops, so every beat fits every chord.
(() => {
  const RATE = 44100;
  const STEP = 60 / 170 / 4;
  const BAR = STEP * 16;
  const LOOP = BAR * 8;
  const EDGE = 0.05; // extra sound at both ends of each file, so lossy encoding cannot click at the loop point
  const hz = (m) => 440 * 2 ** ((m - 69) / 12);

  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const vary = (n) => (rnd() * 2 - 1) * n;

  function noise(ctx, seconds) {
    const b = ctx.createBuffer(1, Math.ceil(seconds * RATE), RATE);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;
    return b;
  }
  function room(ctx, seconds, level, dark = 9000) {
    const b = ctx.createBuffer(2, seconds * RATE, RATE);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = vary(1) * (1 - i / d.length) ** 3.5;
    }
    const v = new ConvolverNode(ctx, { buffer: b });
    v.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: dark })).connect(new GainNode(ctx, { gain: level })).connect(ctx.destination);
    return v;
  }

  // Plays the loop three times and keeps the middle, plus an edge on each side.
  async function loop(play, length = LOOP) {
    const ctx = new OfflineAudioContext(2, Math.ceil(length * 3 * RATE), RATE);
    const start = seed;
    const bus = play.setup(ctx);
    for (let pass = 0; pass < 3; pass++) { seed = start; play.notes(ctx, bus, pass * length); }
    const all = await ctx.startRendering();
    const from = Math.round((length - EDGE) * RATE);
    const n = Math.round((length + EDGE * 2) * RATE);
    return [0, 1].map((c) => all.getChannelData(c).slice(from, from + n));
  }

  // --- Drums -------------------------------------------------------------------------------------

  const fs = require('fs');
  let from = '';
  const tapes = {};
  /** A recording from the sample folder, by its path without .wav. */
  async function tape(name) {
    tapes[name] ??= new OfflineAudioContext(2, 1, RATE).decodeAudioData(new Uint8Array(fs.readFileSync(`${from}/${name}${/\.\w+$/.test(name) ? '' : '.wav'}`)).buffer);
    return tapes[name];
  }
  const top = (b) => { let p = 0; for (let c = 0; c < b.numberOfChannels; c++) for (const v of b.getChannelData(c)) p = Math.max(p, Math.abs(v)); return p; };

  // Acoustic hits, to sit in and around the breaks.
  const HITS = {
    kick: 'Acoustic Kick/CYCdh_AcouKick-05', kick2: 'Acoustic Kick/CYCdh_AcouKick-09',
    snare: 'Tama Wood/CYCdh_TamSnr-06', snare2: 'Acoustic Snare/Acoustic Snare-03', rim: 'Tama Wood/CYCdh_TamRim-05', stick: 'Tama Wood/CYCdh_TamSdSt-06',
    ghost: 'Tama Wood/CYCdh_TamSnr-03', ghost2: 'Tama Wood/CYCdh_TamSnr-04', ghost3: 'Tama Wood/CYCdh_TamSnrEd-04', flam: 'Tama Wood/CYCdh_TamFlam-02',
    hat: 'Zildjian K Hats/KHats Clsd-04', hat2: 'Zildjian K Hats/KHats Clsd-06', hat3: 'Zildjian K Hats/KHats Clsd-10', hat4: 'Zildjian K Hats/KHats Clsd-11',
    half: 'Zildjian K Hats/KHats HlfOp-02', open: 'Zildjian K Hats/KHats Open-06', pedal: 'Zildjian K Hats/KHats Pdl-01', crash: 'CYCdh_MultiCrash-02', one: 'Acoustic Kick/CYCdh_AcouKick-09',
  };
  async function kitOf(names) { return Object.fromEntries(await Promise.all(names.map(async (n) => [n, await tape(HITS[n])]))); }

  function hit(ctx, out, buffer, t, gain, { semis = 0, pan = 0, fade = 0 } = {}) {
    const at = Math.max(0, t);
    const s = new AudioBufferSourceNode(ctx, { buffer, playbackRate: 2 ** (semis / 12) });
    const g = new GainNode(ctx, { gain: gain / top(buffer) });
    s.connect(g).connect(new StereoPannerNode(ctx, { pan })).connect(out);
    if (fade) g.gain.setTargetAtTime(0, at + 0.01, fade);
    s.start(at);
  }

  // One break recorded in one room: everything goes through the same warmth, squash and top cut.
  function breakBus(ctx, { wet = 0.12, roof = 13000, low = 0, crack = 0 } = {}) {
    const bus = new GainNode(ctx, { gain: 0.8 });
    const curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) { const x = i / 1024 - 1; curve[i] = Math.tanh(x * 1.3) / Math.tanh(1.3); }
    const end = bus.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 38 }))
      .connect(new BiquadFilterNode(ctx, { type: 'lowshelf', frequency: 110, gain: low }))
      .connect(new BiquadFilterNode(ctx, { type: 'peaking', frequency: 2400, Q: 0.6, gain: crack }))
      .connect(new DynamicsCompressorNode(ctx, { threshold: -16, ratio: 3, attack: 0.004, release: 0.09, knee: 10 }))
      .connect(new WaveShaperNode(ctx, { curve, oversample: '4x' }))
      .connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: roof }));
    end.connect(new GainNode(ctx, { gain: 0.8 })).connect(ctx.destination);
    end.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 350 })).connect(room(ctx, 0.8, wet));
    return bus;
  }

  /**
   * Lays half-bars of a two-bar break end to end. `late` is how far its first hit is behind the start of the file.
   * order: which half-bars, 0 to 3. A half always keeps its place in the bar, so the groove never trips.
   */
  function lay(ctx, out, buffer, t0, order, { bpm = 170, late = 0, gain = 1 }) {
    const rate = 170 / bpm, half = BAR / 2, level = gain / top(buffer);
    for (let i = 0, n; i < order.length; i += n) {
      for (n = 1; i + n < order.length && order[i + n] === order[i] + n;) n++; // neighbours play on without a cut
      const t = t0 + i * half, end = t + n * half;
      const s = new AudioBufferSourceNode(ctx, { buffer, playbackRate: rate });
      const g = new GainNode(ctx, { gain: level });
      g.gain.setValueAtTime(level, end - 0.004);
      g.gain.linearRampToValueAtTime(0, end);
      s.connect(g).connect(out);
      s.start(t, late + order[i] * half * rate);
      s.stop(end);
    }
  }
  const STRAIGHT = [0, 1, 2, 3, 0, 1, 0, 3, 0, 1, 2, 3, 0, 1, 2, 1];

  // One row per sound, one character per sixteenth. Digits set how hard, 9 is full.
  function rows(ctx, out, kit, t, bar, sounds) {
    for (const [row, [names, gain, how]] of Object.entries(sounds)) {
      [...(bar[row] || '')].forEach((c, s) => {
        if (c === '.') return;
        const name = names[Math.floor(rnd() * names.length)];
        hit(ctx, out, kit[name], t + s * STEP + (s % 2 ? STEP * 0.08 : 0) + rnd() * 0.002, gain * (Number(c) / 9) ** 1.5 * (1 + vary(0.08)), { ...how, semis: vary(0.3) + (how.semis || 0) });
      });
    }
  }

  // The full beats. The break carries them. Real hats and soft ghost notes come and go, so four rounds are never the same.
  const COLOUR = {
    H: [['hat', 'hat2', 'hat3', 'hat4'], 0.13, { pan: -0.2 }], O: [['half'], 0.12, { pan: -0.2 }], G: [['ghost', 'ghost2', 'ghost3'], 0.16, { pan: 0.12 }],
  };
  const OVER = [
    {}, { G: '.......3........' }, { H: '4.3.4.3.4.3.4.3.' }, { H: '4.3.4.3.4.3.4...', O: '..............5.', G: '.........4.....3' },
    { H: '5.3.5.3.5.3.5.3.' }, { H: '5.3.5.3.5.3.5.3.', G: '.......3.4......' }, { H: '5.335.3.5.335.3.' }, { H: '5.3.5.3.5.......', O: '..............6.', G: '.......3.4....56' },
  ];
  // `one` puts a real kick on the first beat of every bar, for breaks that blur it.
  async function beat(file, { order = STRAIGHT, one = 0, ...how } = {}) {
    const buffer = await tape(file), kit = await kitOf(COLOUR.H[0].concat(COLOUR.O[0], COLOUR.G[0], 'one'));
    return loop({
      setup: (ctx) => breakBus(ctx, how),
      notes(ctx, out, t0) {
        lay(ctx, out, buffer, t0, order, how);
        if (one) for (let b = 0; b < 8; b++) hit(ctx, out, kit.one, t0 + b * BAR, one);
        OVER.forEach((bar, b) => rows(ctx, out, kit, t0 + b * BAR, bar, COLOUR));
      },
    });
  }

  // Every break as [file, how], so they can be cut into each other.
  const JUNGLE = {
    2: ['Beats/Drum Machine Jungle 02 (165BPM)', { bpm: 165 }],
    5: ['Beats/Drum Machine Jungle 05 (170BPM)', { late: 0.006 }],
    6: ['Beats/Jungle Beat 06 (170BPM)', {}],
    9: ['Beats/Drum Machine Jungle 09 (170BPM)', { late: 0.007 }],
    10: ['Beats/Drum Machine Jungle 10 (170BPM)', {}],
  };
  /** How much to turn a break up so they all sound equally loud above the bass, whatever their kicks do. */
  function even(buffer) {
    const k = 1 - Math.exp((-2 * Math.PI * 200) / RATE), x = buffer.getChannelData(0);
    let z = 0, sum = 0;
    for (const v of x) { z += (v - z) * k; sum += (v - z) ** 2; }
    return Math.min(1.2, (0.13 / Math.sqrt(sum / x.length)) * top(buffer));
  }

  /** A new beat out of two breaks: [break, which half-bars of it], one after another. A half always keeps its place in the bar. */
  async function blend(parts, { one = 0, ...how }) {
    const names = [...new Set(parts.map(([n]) => n))];
    const set = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await tape(JUNGLE[n][0])])));
    const kit = await kitOf(COLOUR.H[0].concat(COLOUR.O[0], COLOUR.G[0], 'one'));
    return loop({
      setup: (ctx) => breakBus(ctx, how),
      notes(ctx, out, t0) {
        let i = 0;
        for (const [name, halves] of parts) {
          lay(ctx, out, set[name], t0 + (i * BAR) / 2, halves, { ...JUNGLE[name][1], gain: even(set[name]) });
          i += halves.length;
        }
        if (one) for (let b = 0; b < 8; b++) hit(ctx, out, kit.one, t0 + b * BAR, one);
        OVER.forEach((bar, b) => rows(ctx, out, kit, t0 + b * BAR, bar, COLOUR));
      },
    });
  }

  /** Plays pieces of a break: [at step, from step, how many, how hard]. */
  function chop(ctx, out, buffer, t0, pieces, { bpm = 170, late = 0, semis = 0 }) {
    const rate = 170 / bpm, level = even(buffer) / top(buffer);
    for (const [at, first, n, hard] of pieces) {
      const t = t0 + at * STEP, end = t + n * STEP;
      const s = new AudioBufferSourceNode(ctx, { buffer, playbackRate: rate * 2 ** (semis / 12) }), g = new GainNode(ctx, { gain: level * hard });
      g.gain.setValueAtTime(level * hard, end - 0.03);
      g.gain.linearRampToValueAtTime(0, end);
      s.connect(g).connect(out); s.start(t, late + first * STEP * rate); s.stop(end);
    }
  }
  // Half time, cut from the same jungle breaks: the kick on the one, the snare on the three, and the hats still at full speed.
  // One letter for each piece of a break, which rings until the next letter: k its kick, j its second kick, s the snare,
  // h hats, g a ghost note, t the run-up to the next bar. From n on, the break plays as it was.
  const HALF = {
    a: 'k...h.j.s.h.h.t.',
    b: 'k...h.h.s.j...h.',
    c: 'k..jh.h.s.h.hgj.',
    d: 'k.j.h.h.s.hj..hg',
    e: 'k...h.j.s.n.....', // for the last bar of eight
    f: 'k...h.h.s.h..gj.',
  };
  const LONGEST = { k: 4, j: 4, s: 2, h: 2, g: 1, t: 2 }; // sixteenths, or the next hit of the break would come along
  // Where each break has those pieces, in sixteenths. `one` is for a break whose second bar has no snare to take.
  const PIECES = {
    6: { k: 0, j: 6, s: 4, h: 8, g: 13, t: 14 }, 2: { k: 0, j: 6, s: 4, h: 8, g: 13, t: 14 }, 9: { k: 0, j: 6, s: 4, h: 2, g: 12, t: 14 },
    1: { k: 0, j: 6, s: 4, h: 8, g: 13, t: 8, one: true }, 10: { k: 0, j: 0, s: 4, h: 2, g: 12, t: 14, one: true }, 5: { k: 0, j: 14, s: 4, h: 2, g: 7, t: 2, one: true },
  };
  /** `front` is the break that plays, `snare` the one that gives its snare more body, `hats` the one that keeps running underneath. */
  async function slow({ front, snare, hats, bars, deep = -4 }) {
    const [f, o, b] = [FRONT[front], FRONT[snare], FRONT[hats]], [main, body, back] = [await tape(f[0]), await tape(o[0]), await tape(b[0])];
    const [low, short, tick] = [await tape('Drum Hits/Jungle Kick 09'), await tape('Drum Hits/Jungle Kick 05'), await tape('Drum Hits/Jungle Hat 05')], where = PIECES[front];
    return levelled((trim) => loop({
      setup: (ctx) => desk(ctx, { drive: 1.4, crush: 0.35, air: -2, wet: 0.24, roof: 10500 }),
      notes(ctx, out, t0) {
        [...bars].forEach((letter, bar) => {
          const t = t0 + bar * BAR, half = (bar % 2) * 16, level = new GainNode(ctx, { gain: trim[bar] });
          const mid = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 95, Q: 0.6 }), air = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 2500 });
          level.connect(out); air.connect(new StereoPannerNode(ctx, { pan: -0.15 })).connect(level);
          mid.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 95 })).connect(level); // the jungle kicks bring the low end, the same in all six
          const line = HALF[letter], run = line.indexOf('n'), hits = [...line].flatMap((c, at) => (c === '.' ? [] : [[c, at]]));
          chop(ctx, mid, main, t, hits.map(([c, at], i) => {
            const n = (hits[i + 1] || [0, 16])[1] - at;
            return c === 'n' ? [at, (where.one ? 0 : half) + at, n, 0.6] : [at, (where.one ? 0 : half) + where[c], Math.min(n, LONGEST[c]), { k: 1, j: 0.8, s: 1.15, h: 0.6, g: 0.4, t: 0.6 }[c]];
          }), f[1]);
          chop(ctx, mid, body, t, [[8, 4, 2, 0.75]], { ...o[1], semis: deep });
          chop(ctx, air, back, t, [[0, half, 4, 0.5], [4, half + 6, 4, 0.5], [8, half, 4, 0.5], [12, half + 6, run < 0 ? 4 : 1, 0.5]], b[1]);
          for (const [c, at] of hits) {
            if (c === 'k') hit(ctx, level, low, t + at * STEP - 0.012, 0.5); // it takes a moment to speak
            if (c === 'j') hit(ctx, level, short, t + at * STEP, 0.3);
          }
          for (let at = 2; at < 16; at += 4) hit(ctx, level, tick, t + at * STEP, 0.05 * (1 + vary(0.2)), { pan: 0.25 });
        });
      },
    }));
  }
  // The step before drum and bass: a whole jungle break with its low end taken out, so there is something left to drop.
  async function between(name, late, order) {
    const buffer = await tape('Beats/Sped Up Break 01 (170BPM)'), over = await tape(`Beats/${name}`), { one } = await kitOf(['one']);
    return loop({
      setup: (ctx) => breakBus(ctx, { wet: 0.22, roof: 10000, low: -4 }),
      notes(ctx, out, t0) {
        lay(ctx, out, buffer, t0, order, { late: 0.006, gain: 0.5 });
        order.forEach((half, i) => { if (i % 2 === 0 && half) hit(ctx, out, one, t0 + (i / 2) * BAR, 0.4); }); // only its first bar has a kick on the one
        const air = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 300 }); air.connect(out);
        lay(ctx, air, over, t0, STRAIGHT, { gain: 0.14, late, bpm: Number(name.match(/(\d+)BPM/)[1]) });
      },
    });
  }

  /** One bar of another beat, dropped into a long one. */
  async function tiny(file, bar, late) {
    const buffer = await tape(file);
    return fill(1, { wet: 0.12, low: -3, roof: 8500 }, (ctx, out, t0) => lay(ctx, out, buffer, t0, [bar * 2, bar * 2 + 1], { late, gain: 0.8 }));
  }

  // --- Drum and bass ------------------------------------------------------------------------------

  // Each beat is two jungle breaks at once: one in front, chopped a little differently in every bar, and one behind
  // that only fills the air between its hits. Their low end is taken out, and a deep kick of our own takes its place.
  const made = {};
  /** A short sound of our own, as a buffer. */
  async function make(name, seconds, play) {
    made[name] ??= once(seconds, play).then((x) => { const b = new AudioBuffer({ numberOfChannels: 2, length: x[0].length, sampleRate: RATE }); x.forEach((d, c) => b.copyToChannel(d, c)); return b; });
    return made[name];
  }
  /** A kick that falls to a deep note. The longer it rings, the more it is felt. */
  const thump = (name, to, ring) => make(name, 0.7, (ctx) => {
    const o = new OscillatorNode(ctx, { frequency: 210 }), g = new GainNode(ctx, { gain: 0 });
    o.frequency.setValueAtTime(210, 0); o.frequency.exponentialRampToValueAtTime(82, 0.022); o.frequency.exponentialRampToValueAtTime(to, 0.11);
    g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(0.9, 0.0015); g.gain.setTargetAtTime(0, 0.03, ring);
    o.connect(g).connect(ctx.destination); o.start(0);
    const tick = new AudioBufferSourceNode(ctx, { buffer: noise(ctx, 0.02) }), t = new GainNode(ctx, { gain: 0.16 });
    t.gain.setTargetAtTime(0, 0.001, 0.003);
    tick.connect(new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 3200, Q: 0.6 })).connect(t).connect(ctx.destination); tick.start(0);
  });

  /** One desk for all of it: glue, a crushed copy underneath that lifts the quiet hits, a little drive and air. */
  function desk(ctx, { drive = 1.5, crush = 0.5, air = -1, wet = 0.1, roof = 13500 } = {}) {
    const bus = new GainNode(ctx, { gain: 0.8 }), sum = new GainNode(ctx), curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) { const x = i / 1024 - 1; curve[i] = Math.tanh(x * drive) / Math.tanh(drive); }
    bus.connect(new DynamicsCompressorNode(ctx, { threshold: -14, ratio: 2.5, attack: 0.008, release: 0.08, knee: 8 })).connect(sum);
    bus.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 220 }))
      .connect(new DynamicsCompressorNode(ctx, { threshold: -38, ratio: 10, attack: 0.002, release: 0.06, knee: 6 }))
      .connect(new BiquadFilterNode(ctx, { type: 'highshelf', frequency: 5000, gain: -4 })) // or every hat would hiss
      .connect(new GainNode(ctx, { gain: crush })).connect(sum);
    const end = sum.connect(new WaveShaperNode(ctx, { curve, oversample: '4x' }))
      .connect(new BiquadFilterNode(ctx, { type: 'highshelf', frequency: 7000, gain: air }))
      .connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: roof }));
    end.connect(ctx.destination);
    end.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 400 })).connect(room(ctx, 0.6, wet));
    return bus;
  }

  /** How loud each bar of a loop is, leaving out the lows, which ears barely count. */
  function loudness([left, right]) {
    const k = 1 - Math.exp((-2 * Math.PI * 160) / RATE), sums = Array(8).fill(0);
    for (const d of [left, right]) {
      let z = 0;
      for (let i = 0; i < d.length; i++) { z += (d[i] - z) * k; const bar = Math.floor((i / RATE - EDGE) / BAR); if (bar >= 0 && bar < 8) sums[bar] += (d[i] - z) ** 2; }
    }
    return sums.map(Math.sqrt);
  }

  const FRONT = {
    // `late` lines their snares up with ours to within three milliseconds, or every one would be heard twice.
    2: [JUNGLE[2][0], { bpm: 165, late: 0.011 }], 5: [JUNGLE[5][0], { late: 0.009 }], 6: JUNGLE[6], 9: [JUNGLE[9][0], { late: 0.015 }], 10: JUNGLE[10],
    1: ['Beats/Drum Machine Jungle 01 (165BPM)', { bpm: 165 }],
    s: ['Beats/Sped Up Break 01 (170BPM)', {}],
    t: ['Beats/Topline 03 (170BPM)', {}],
    r: ['Beats/Topline 05 (170BPM)', {}],
  };
  // Ways to cut a bar, as [at step, from step, how many, how hard]. The snare is always on two and four.
  const CUT = {
    a: [[0, 0, 16, 1]], // as it was played
    b: [[0, 0, 8, 1], [8, 8, 2, 1], [10, 6, 2, 0.8], [12, 12, 4, 1]], // its middle doubles back
    c: [[0, 0, 4, 1], [4, 4, 4, 1], [8, 6, 2, 0.8], [10, 8, 2, 0.9], [12, 4, 2, 1], [14, 6, 2, 0.8]],
    d: [[0, 0, 6, 1], [6, 2, 2, 0.8], [8, 8, 4, 1], [12, 12, 2, 1], [14, 14, 1, 0.8], [15, 14, 1, 0.65]],
    e: [[0, 0, 8, 1], [8, 8, 4, 0.9], [12, 4, 1, 1], [13, 5, 1, 0.8], [14, 4, 1, 0.55], [15, 4, 1, 0.75]], // its last beat trips over itself
    f: [[0, 0, 2, 1], [2, 0, 2, 0.8], [4, 4, 4, 1], [8, 8, 4, 1], [12, 12, 4, 1]], // a double kick to start
    g: [[0, 8, 4, 0.9], [4, 4, 4, 1], [8, 0, 4, 1], [12, 12, 4, 1]], // its halves trade places
    h: [[0, 0, 4, 1], [4, 4, 2, 1], [6, 14, 2, 0.8], [8, 9, 1, 0.7], [9, 9, 3, 0.9], [12, 12, 2, 1], [14, 6, 2, 0.8]],
  };
  const DEEP = {
    K: [['kick'], 0.45, {}], S: [['snare'], 0.19, {}], T: [['snare2'], 0.12, { pan: 0.05 }], G: [['ghost', 'ghost2', 'ghost3'], 0.34, { pan: 0.12 }],
    H: [['hat', 'hat2', 'hat3', 'hat4'], 0.13, { pan: -0.22 }], O: [['open', 'half'], 0.12, { pan: 0.25 }], R: [['ride'], 0.1, { pan: 0.3 }],
  };
  const SNARES = '....9.......9...';
  /** Some breaks are quieter than others. Listens to each bar twice and turns it up or down, so none of them jumps out. */
  async function levelled(play) {
    let trim = Array(8).fill(1);
    for (let round = 0; round < 2; round++) {
      const heard = loudness(await play(trim)), mean = heard.reduce((a, x) => a + x, 0) / 8;
      trim = trim.map((g, bar) => Math.max(0.5, Math.min(2.2, g * (mean / heard[bar]) ** 1.3)));
    }
    return play(trim);
  }

  /**
   * @param front  the break in front  @param other the one that takes over in the bars with a capital  @param behind the one in the air
   * @param cuts   how each of the eight bars is cut, so no two of them are the same
   * @param kicks, ghosts patterns that take turns, bar by bar  @param top the same for hats, open hats or a ride
   */
  async function rolling({ front, other, behind, cuts, kicks, ghosts, top: over = {}, snare = 1, ring = 0.07, note = 46, gap = 0.4, ...how }) {
    const [f, o, b] = [FRONT[front], FRONT[other], FRONT[behind]], [main, second, back] = [await tape(f[0]), await tape(o[0]), await tape(b[0])];
    const kit = { ...await kitOf(['snare', 'snare2', 'ghost', 'ghost2', 'ghost3', 'hat', 'hat2', 'hat3', 'hat4', 'open', 'half']), kick: await thump(`kick ${note} ${ring}`, note, ring), ride: await tape('Drum Hits/D_B Cymbal 04') };
    const play = (trim) => loop({
      setup: (ctx) => desk(ctx, how),
      notes(ctx, out, t0) {
        const body = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 150, Q: 0.5 }), air = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 900 });
        body.connect(out); air.connect(new GainNode(ctx, { gain: gap })).connect(new StereoPannerNode(ctx, { pan: -0.15 })).connect(out);
        [...cuts].forEach((c, bar) => {
          const t = t0 + bar * BAR, half = (bar % 2) * 16;
          const level = new GainNode(ctx, { gain: trim[bar] }), high = new GainNode(ctx, { gain: trim[bar] });
          level.connect(body); high.connect(air);
          const swap = c < 'a', turn = (list) => list[bar % list.length];
          chop(ctx, level, swap ? second : main, t, CUT[c.toLowerCase()].map(([at, first, n, hard]) => [at, half + first, n, hard]), (swap ? o : f)[1]);
          chop(ctx, high, back, t, [[0, half, 16, 1]], b[1]);
          rows(ctx, out, kit, t, { K: turn(kicks), S: SNARES, T: SNARES, G: turn(ghosts), ...Object.fromEntries(Object.entries(over).map(([k, v]) => [k, turn(v)])) }, { ...DEEP, S: [DEEP.S[0], DEEP.S[1] * snare, {}], T: [DEEP.T[0], DEEP.T[1] * snare, DEEP.T[2]] });
        });
      },
    });
    return levelled(play);
  }

  // --- The way from one beat to the next ------------------------------------------------------------

  /** Something of whole bars that plays once, with the same edges as a loop. */
  function fill(bars, how, play) {
    return once(bars * BAR + EDGE * 2, (ctx) => play(ctx, breakBus(ctx, how), EDGE));
  }
  /**
   * A roll for the last four beats before the drop. A kick counts them out, and the last stroke lands right before the one.
   * ends: where that stroke is in the file, in seconds. A roll shorter than the bar is led in by a break.
   */
  async function roll(file, ends, lead) {
    const buffer = await tape(file), kit = await kitOf(['kick', 'pedal', 'half']), before = lead && await tape(JUNGLE[lead][0]);
    return fill(1, { wet: 0.2, roof: 11000 }, (ctx, out, t0) => {
      const g = new GainNode(ctx, { gain: 0 });
      const s = new AudioBufferSourceNode(ctx, { buffer });
      const end = t0 + BAR, skip = Math.max(0, ends - BAR), at = end - (ends - skip);
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.7 / top(buffer), at + 0.005);
      s.connect(g).connect(out); s.start(at, skip);
      if (before) chop(ctx, out, before, t0, [[0, 0, Math.round((at - t0) / STEP), 0.7]], JUNGLE[lead][1]);
      for (let b = 0; b < 4; b++) {
        hit(ctx, out, kit.kick, t0 + b * 4 * STEP, b ? 0.45 : 0.6);
        hit(ctx, out, kit.pedal, t0 + b * 4 * STEP, 0.1, { pan: -0.2 });
      }
      hit(ctx, out, kit.half, end - 2 * STEP, 0.1, { pan: -0.2 });
    });
  }
  async function amen(file, how, order) {
    const buffer = await tape(file), kit = await kitOf(['flam', 'half', 'ghost2']);
    return fill(order.length / 2, how, (ctx, out, t0) => {
      lay(ctx, out, buffer, t0, order, how);
      const end = t0 + (order.length / 2) * BAR;
      hit(ctx, out, kit.half, end - 2 * STEP, 0.14, { pan: -0.2 });
      hit(ctx, out, kit.ghost2, end - 3 * STEP, 0.12); hit(ctx, out, kit.flam, end - STEP, 0.16);
    });
  }
  // Quiet bars of a break stumbling over itself, to turn a corner in half time.
  async function turn(name, pieces) {
    const [file, how] = JUNGLE[name], buffer = await tape(file);
    return fill(1, { wet: 0.35, roof: 9000 }, (ctx, out, t0) => {
      const air = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 160 }); air.connect(out);
      chop(ctx, air, buffer, t0, pieces, how);
    });
  }

  // --- Harmony -----------------------------------------------------------------------------------

  // Around D. `up` moves everything by semitones, for the climb through a session.
  // None of these stays inside one scale, because a loop that does sounds like any pop song. One shape slides to the next
  // key, or the bass moves under chords that hardly do, and a tune made of notes that all the chords share ties it together.
  //   chords: [bars, bass, notes from low to high, notes for the plucked pattern]
  //   comp:   where the keys play, over four bars: [step, how hard]. The chord always lands on the one.
  //   pluck:  one bar: [step, which of the chord's four notes]
  //   lead:   [bar, step, length in steps, note]     bells: the tune when it is calm: [bar, step, note]
  const SONGS = {
    // Four open chords, each a step or half a step below the last.
    a: {
      chords: [
        [2, 38, [53, 57, 64, 69, 74], [69, 72, 76, 79]], // D minor 9
        [2, 37, [53, 56, 63, 67, 72], [68, 72, 75, 79]], // D flat major 9 sharp 11
        [2, 36, [52, 55, 62, 67, 71], [67, 71, 74, 79]], // C major 9
        [2, 34, [50, 53, 60, 65, 69], [65, 69, 72, 77]], // B flat major 9
      ],
      comp: [[0, 1], [11, 0.4], [16, 0.75], [22, 0.45], [32, 1], [38, 0.4], [48, 0.75], [54, 0.45], [59, 0.35]],
      pluck: [[0, 0], [3, 2], [6, 1], [8, 3], [11, 2], [14, 1]],
      lead: [[0, 10, 3, 72], [0, 14, 2, 74], [1, 0, 6, 79], [1, 8, 5, 76], [2, 10, 3, 72], [2, 14, 2, 75], [3, 0, 12, 79], [4, 10, 3, 71], [4, 14, 2, 74], [5, 0, 6, 79], [5, 8, 5, 74], [6, 10, 3, 72], [6, 14, 2, 74], [7, 0, 5, 77], [7, 6, 8, 72]],
      bells: [[0, 10, 72], [1, 0, 79], [1, 8, 76], [3, 0, 79], [4, 10, 71], [5, 0, 79], [5, 8, 74], [7, 0, 77], [7, 6, 72]],
    },
    // Climbing in fifths, brighter with every chord, then the lights go out for two bars. The tune stays on one note.
    b: {
      chords: [
        [1, 27, [55, 58, 65, 70, 74], [67, 70, 74, 77]], // E flat major 9
        [1, 26, [53, 60, 65, 70, 74], [65, 70, 72, 77]], // B flat over D
        [1, 29, [57, 60, 67, 72, 76], [69, 72, 76, 79]], // F major 9
        [1, 28, [55, 62, 67, 72, 76], [67, 72, 74, 79]], // C over E
        [1, 27, [55, 58, 65, 70, 74], [67, 70, 74, 77]],
        [1, 26, [53, 60, 65, 70, 74], [65, 70, 72, 77]],
        [1, 25, [53, 56, 63, 68, 72], [68, 72, 75, 77]], // D flat major 9
        [1, 32, [55, 60, 63, 67, 74], [67, 72, 74, 79]], // A flat major 7 sharp 11
      ],
      comp: [[0, 1], [6, 0.4], [16, 1], [23, 0.4], [32, 1], [38, 0.4], [48, 1], [54, 0.35], [57, 0.45]],
      pluck: [[2, 1], [4, 2], [6, 3], [10, 2], [12, 3], [14, 1]],
      lead: [[0, 4, 7, 79], [0, 12, 3, 77], [1, 0, 11, 74], [2, 4, 7, 79], [2, 12, 3, 77], [3, 0, 13, 76], [4, 4, 7, 79], [4, 12, 3, 82], [5, 0, 11, 77], [6, 4, 7, 79], [6, 12, 3, 77], [7, 0, 13, 74]],
      bells: [[0, 4, 79], [1, 0, 74], [2, 4, 79], [3, 0, 76], [4, 4, 79], [4, 12, 82], [5, 0, 77], [6, 4, 79], [7, 0, 74]],
    },
    // The top hardly moves. The bass crawls around under it: chords that float, and never quite land.
    c: {
      chords: [
        [2, 26, [55, 60, 65, 69, 74], [67, 69, 74, 77]], // F over D
        [2, 27, [55, 60, 65, 69, 74], [67, 70, 74, 77]], // the same over E flat
        [2, 25, [56, 60, 65, 67, 75], [68, 72, 75, 77]], // E flat over D flat
        [2, 24, [53, 58, 62, 67, 74], [67, 70, 74, 77]], // B flat over C
      ],
      comp: [[0, 2], [14, 0.4], [16, 1.2], [22, 0.4], [32, 2], [42, 0.35], [48, 1.2], [51, 0.35], [54, 0.4]],
      pluck: [[0, 0], [3, 1], [6, 0], [9, 2], [12, 3], [14, 1]],
      lead: [[0, 6, 2, 67], [0, 8, 2, 72], [0, 10, 11, 77], [2, 6, 2, 67], [2, 8, 2, 72], [2, 10, 6, 79], [3, 2, 8, 77], [4, 6, 2, 67], [4, 8, 2, 72], [4, 10, 11, 77], [5, 8, 6, 75], [6, 6, 2, 67], [6, 8, 2, 72], [6, 10, 14, 74]],
      bells: [[0, 6, 67], [0, 8, 72], [0, 10, 77], [2, 6, 67], [2, 8, 72], [2, 10, 79], [4, 6, 67], [4, 8, 72], [4, 10, 77], [5, 8, 75], [6, 8, 72], [6, 10, 74]],
    },
    // The dark one: down in thirds, with the second chord from another key.
    d: {
      chords: [
        [2, 26, [53, 60, 64, 69, 74], [69, 72, 76, 81]], // D minor 9
        [2, 34, [53, 61, 65, 68, 72], [68, 72, 77, 80]], // B flat minor 9
        [2, 31, [53, 58, 62, 69, 74], [70, 74, 77, 81]], // G minor 9
        [1, 27, [55, 58, 65, 70, 74], [70, 74, 79, 82]], // E flat major 9
        [1, 25, [53, 56, 63, 67, 72], [68, 72, 75, 80]], // D flat major 9 sharp 11
      ],
      comp: [[0, 1], [10, 0.45], [16, 0.7], [26, 0.45], [32, 1], [42, 0.45], [48, 0.85], [55, 0.35], [58, 0.4]],
      pluck: [[0, 0], [3, 1], [5, 2], [8, 3], [11, 2], [13, 1]],
      lead: [[0, 8, 4, 77], [0, 12, 4, 76], [1, 0, 12, 72], [2, 8, 4, 77], [2, 12, 4, 73], [3, 0, 12, 72], [4, 8, 4, 77], [4, 12, 4, 74], [5, 0, 12, 69], [6, 6, 2, 74], [6, 8, 4, 77], [6, 12, 4, 79], [7, 0, 13, 75]],
      bells: [[0, 8, 77], [0, 12, 76], [1, 0, 72], [2, 8, 77], [2, 12, 73], [3, 0, 72], [4, 8, 77], [4, 12, 74], [5, 0, 69], [6, 8, 77], [6, 12, 79], [7, 0, 75]],
    },
    // A new chord every bar, sinking by half steps under a quick, off-beat tune that does not care.
    e: {
      chords: [
        [1, 34, [57, 62, 65, 69, 72], [69, 72, 74, 77]], // B flat major 9
        [1, 33, [55, 60, 64, 67, 74], [67, 72, 74, 76]], // A minor 11
        [1, 32, [55, 60, 63, 70, 74], [67, 70, 72, 74]], // A flat major 9 sharp 11
        [1, 31, [53, 58, 62, 65, 72], [65, 70, 72, 74]], // G minor 11
        [1, 34, [57, 62, 65, 69, 72], [69, 72, 74, 77]],
        [1, 33, [55, 60, 64, 67, 74], [67, 72, 74, 76]],
        [1, 24, [58, 63, 67, 70, 74], [67, 70, 74, 75]], // C minor 9
        [1, 27, [55, 58, 65, 69, 74], [67, 69, 74, 77]], // E flat major 9 sharp 11
      ],
      comp: [[0, 1], [7, 0.45], [16, 1], [22, 0.4], [26, 0.35], [32, 1], [39, 0.45], [48, 1], [54, 0.4], [61, 0.35]],
      pluck: [[4, 3], [7, 2], [10, 1], [12, 3], [15, 0]],
      lead: [[0, 1, 2, 74], [0, 3, 2, 72], [0, 6, 3, 74], [0, 9, 2, 67], [0, 11, 2, 72], [0, 14, 2, 74], [1, 1, 4, 79], [1, 6, 6, 76], [2, 1, 2, 74], [2, 3, 2, 72], [2, 6, 3, 74], [2, 9, 2, 67], [2, 11, 2, 72], [2, 14, 2, 74], [3, 1, 9, 70],
        [4, 1, 2, 74], [4, 3, 2, 72], [4, 6, 3, 74], [4, 9, 2, 67], [4, 11, 2, 72], [4, 14, 2, 74], [5, 1, 4, 79], [5, 6, 6, 76], [6, 6, 3, 74], [6, 9, 2, 75], [6, 11, 3, 77], [6, 14, 2, 79], [7, 1, 12, 77]],
      bells: [[0, 6, 74], [0, 11, 72], [1, 1, 79], [1, 6, 76], [2, 6, 74], [2, 11, 72], [3, 1, 70], [4, 6, 74], [4, 11, 72], [5, 1, 79], [5, 6, 76], [6, 6, 74], [6, 11, 77], [7, 1, 77]],
    },
  };
  // Ten more, so that a long session keeps moving. Each follows a way of moving between chords that drum and bass uses.
  Object.assign(SONGS, {
    // One minor shape, slid up three half steps and back, over a bass that is never its root.
    f: {
      chords: [
        [2, 26, [55, 60, 63, 67, 74], [67, 70, 74, 77]], // C minor 9 over D
        [2, 35, [54, 58, 63, 70, 77], [66, 70, 75, 77]], // E flat minor 9 over B
        [2, 26, [55, 60, 63, 67, 74], [67, 70, 74, 77]],
        [1, 35, [54, 58, 63, 70, 77], [66, 70, 75, 77]],
        [1, 29, [53, 58, 61, 65, 72], [65, 70, 72, 77]], // B flat minor 9 over F
      ],
      comp: [[0, 1], [16, 0.7], [27, 0.35], [32, 1], [48, 0.7], [54, 0.35]],
      pluck: [[0, 0], [2, 0], [4, 1], [6, 0], [8, 2], [10, 0], [12, 3], [14, 1]],
      lead: [[0, 8, 3, 77], [0, 11, 3, 74], [0, 14, 12, 70], [2, 8, 3, 77], [2, 11, 3, 75], [2, 14, 12, 70], [4, 8, 3, 77], [4, 11, 3, 74], [4, 14, 6, 79], [5, 6, 9, 77], [6, 8, 3, 77], [6, 11, 3, 75], [7, 0, 13, 72]],
    },
    // Nothing but stacked fifths and fourths: neither happy nor sad.
    k: {
      chords: [
        [2, 33, [57, 62, 69, 76], [69, 74, 76, 81]],
        [2, 26, [53, 60, 67, 74], [67, 72, 74, 79]],
        [2, 33, [57, 64, 71, 74], [69, 71, 74, 76]],
        [1, 31, [55, 62, 69, 76], [67, 69, 74, 76]],
        [1, 34, [53, 58, 67, 72], [65, 70, 72, 77]],
      ],
      comp: [[0, 1], [6, 0.5], [12, 0.4], [16, 0.8], [22, 0.5], [32, 1], [38, 0.5], [44, 0.4], [48, 0.8], [54, 0.5], [59, 0.35]],
      pluck: [[0, 0], [3, 1], [6, 2], [9, 1], [12, 3]],
      lead: [[0, 0, 3, 74], [0, 3, 3, 74], [0, 6, 9, 69], [2, 0, 3, 74], [2, 3, 3, 74], [2, 6, 10, 79], [4, 0, 3, 74], [4, 3, 3, 74], [4, 6, 9, 69], [6, 0, 3, 74], [6, 3, 3, 76], [6, 6, 8, 79], [7, 4, 10, 72]],
    },
    // Minor, then its bright fourth, then a dark step below home.
    g: {
      chords: [
        [2, 26, [50, 60, 65, 69, 74], [69, 72, 74, 77]], // D minor 7
        [2, 31, [55, 59, 66, 69, 74], [66, 69, 71, 74]], // G major 9
        [2, 26, [53, 58, 62, 65, 72], [65, 70, 72, 74]], // B flat over D
        [2, 24, [51, 58, 62, 67, 74], [67, 70, 74, 75]], // C minor 9
      ],
      comp: [[0, 1], [10, 0.35], [16, 0.75], [32, 1], [42, 0.35], [48, 0.75], [62, 0.3]],
      pluck: [[0, 1], [2, 2], [4, 0], [6, 3], [8, 1], [10, 2], [13, 0]],
      lead: [[0, 10, 6, 74], [1, 0, 14, 72], [2, 10, 6, 74], [3, 0, 14, 71], [4, 10, 6, 74], [5, 0, 12, 77], [6, 10, 3, 74], [6, 13, 3, 75], [7, 0, 14, 74]],
    },
    // Starts from the dark step and climbs out of it.
    l: {
      chords: [
        [2, 24, [55, 58, 63, 70, 74], [67, 70, 74, 75]], // C minor 9
        [2, 26, [53, 60, 67, 69, 74], [67, 69, 72, 77]], // D minor 11
        [2, 31, [54, 59, 62, 69, 74], [66, 69, 71, 74]], // G major 9
        [1, 26, [53, 57, 60, 69, 74], [69, 72, 74, 77]], // D minor 7
        [1, 29, [57, 60, 64, 67, 72], [67, 69, 72, 76]], // F major 9
      ],
      comp: [[0, 1], [7, 0.4], [16, 0.7], [26, 0.4], [32, 1], [39, 0.4], [48, 0.8], [58, 0.4]],
      pluck: [[2, 1], [5, 2], [8, 0], [10, 3], [13, 2]],
      lead: [[0, 12, 4, 70], [1, 0, 12, 74], [2, 12, 4, 72], [3, 0, 12, 77], [4, 12, 4, 74], [5, 0, 12, 78], [6, 8, 8, 77], [7, 0, 12, 76]],
    },
    // Four fifths up, then the same start again and a step aside.
    h: {
      chords: [
        [1, 29, [57, 64, 67, 72, 76], [67, 72, 76, 79]], // F major 9
        [1, 24, [55, 62, 64, 69, 76], [67, 69, 74, 76]], // C 6/9
        [1, 31, [59, 62, 66, 69, 74], [66, 69, 71, 74]], // G major 9
        [1, 26, [57, 62, 66, 69, 76], [66, 69, 74, 76]], // D with a 9
        [1, 29, [57, 64, 67, 72, 76], [67, 72, 76, 79]],
        [1, 24, [55, 62, 64, 69, 76], [67, 69, 74, 76]],
        [1, 27, [55, 58, 65, 70, 74], [67, 70, 74, 77]], // E flat major 9
        [1, 34, [53, 58, 62, 65, 72], [65, 70, 72, 77]], // B flat with a 9
      ],
      comp: [[0, 1], [10, 0.4], [16, 1], [26, 0.35], [32, 1], [42, 0.4], [48, 1], [54, 0.35], [58, 0.4]],
      pluck: [[0, 0], [3, 1], [5, 2], [8, 3], [10, 2], [13, 1]],
      lead: [[0, 6, 2, 74], [0, 8, 8, 69], [1, 6, 2, 74], [1, 8, 8, 76], [2, 6, 2, 74], [2, 8, 8, 69], [3, 6, 2, 74], [3, 8, 8, 78], [4, 6, 2, 74], [4, 8, 8, 69], [5, 6, 2, 74], [5, 8, 8, 76], [6, 6, 2, 74], [6, 8, 7, 79], [7, 0, 13, 77]],
    },
    // Two keys take turns, two bars each.
    m: {
      chords: [
        [1, 27, [55, 58, 62, 67, 74], [67, 70, 74, 79]], // E flat major 7
        [1, 34, [53, 58, 62, 69, 72], [65, 69, 72, 77]], // B flat major 9
        [1, 29, [52, 57, 60, 67, 72], [67, 69, 72, 76]], // F major 9
        [1, 28, [55, 59, 62, 67, 71], [67, 71, 74, 76]], // E minor 7
        [1, 31, [54, 59, 62, 69, 74], [66, 69, 74, 78]], // G major 9
        [1, 26, [54, 57, 64, 69, 73], [66, 69, 73, 76]], // D major 9
        [1, 29, [52, 57, 60, 67, 72], [67, 69, 72, 76]],
        [1, 31, [55, 59, 64, 69, 74], [67, 69, 74, 76]], // G 6/9
      ],
      comp: [[0, 1], [16, 1], [30, 0.35], [32, 1], [48, 1], [58, 0.4], [62, 0.35]],
      pluck: [[6, 3], [9, 2], [12, 1], [14, 3]],
      lead: [[0, 4, 10, 79], [1, 0, 12, 77], [2, 4, 10, 76], [3, 0, 12, 74], [4, 4, 10, 78], [5, 0, 12, 76], [6, 4, 10, 76], [7, 0, 12, 74]],
    },
    // Plain chords, each a whole step above its bass note, over a bass that keeps coming back.
    i: {
      chords: [
        [1, 34, [57, 62, 65, 72, 77], [69, 72, 74, 77]], // B flat major 9
        [1, 34, [56, 60, 65, 70, 75], [68, 70, 72, 75]], // B flat 9 sus
        [1, 32, [58, 62, 65, 72, 74], [70, 72, 74, 77]], // B flat over A flat
        [1, 27, [57, 60, 65, 69, 74], [69, 72, 74, 77]], // F over E flat
        [1, 34, [57, 62, 65, 72, 77], [69, 72, 74, 77]],
        [1, 34, [56, 60, 65, 70, 75], [68, 70, 72, 75]],
        [1, 27, [57, 60, 65, 69, 74], [69, 72, 74, 77]],
        [1, 32, [58, 62, 65, 72, 74], [70, 72, 74, 77]],
      ],
      comp: [[0, 1], [11, 0.4], [16, 1], [32, 1], [38, 0.35], [43, 0.4], [48, 1], [54, 0.4]],
      pluck: [[0, 0], [3, 1], [6, 2], [9, 3], [12, 2], [15, 1]],
      lead: [[0, 2, 3, 77], [0, 5, 9, 72], [2, 2, 3, 77], [2, 5, 9, 74], [3, 8, 7, 69], [4, 2, 3, 77], [4, 5, 9, 72], [6, 2, 3, 77], [6, 5, 9, 79], [7, 4, 11, 74]],
    },
    // The bass climbs like a blues, the top barely follows.
    n: {
      chords: [
        [2, 29, [57, 60, 64, 67, 72], [67, 69, 72, 76]], // F major 9
        [1, 32, [55, 60, 63, 67, 72], [67, 70, 72, 75]], // A flat major 7
        [1, 34, [53, 58, 62, 67, 72], [65, 67, 72, 74]], // B flat 6/9
        [2, 29, [57, 64, 67, 72, 76], [67, 72, 76, 79]],
        [1, 24, [53, 58, 62, 67, 74], [67, 70, 74, 77]], // C 9 sus
        [1, 34, [57, 62, 65, 69, 74], [69, 72, 74, 77]], // B flat major 7
      ],
      comp: [[0, 1], [6, 0.4], [16, 0.7], [32, 1], [42, 0.4], [48, 1], [55, 0.35], [58, 0.4]],
      pluck: [[0, 0], [2, 2], [5, 1], [7, 3], [10, 2], [12, 0]],
      lead: [[0, 6, 2, 72], [0, 8, 2, 74], [0, 10, 12, 79], [2, 6, 2, 72], [2, 8, 2, 74], [2, 10, 6, 75], [3, 0, 11, 74], [4, 6, 2, 72], [4, 8, 2, 74], [4, 10, 12, 79], [6, 6, 2, 72], [6, 8, 2, 74], [6, 10, 6, 77], [7, 0, 13, 74]],
    },
    // A new chord every bar that never goes where it seems to be going, and quick notes off the beat.
    j: {
      chords: [
        [1, 34, [53, 57, 62, 69, 72], [65, 69, 72, 77]], // B flat major 9
        [1, 31, [53, 58, 62, 65, 70], [65, 70, 74, 77]], // G minor 7
        [1, 33, [52, 55, 60, 67, 74], [64, 67, 72, 76]], // A minor 11
        [1, 24, [53, 58, 62, 67, 72], [65, 70, 72, 74]], // C 9 sus
        [1, 34, [53, 57, 62, 69, 72], [65, 69, 72, 77]],
        [1, 26, [53, 57, 60, 64, 69], [65, 69, 72, 76]], // D minor 9
        [1, 34, [53, 57, 62, 69, 72], [65, 69, 72, 77]],
        [1, 31, [53, 58, 60, 69, 74], [65, 70, 72, 74]], // G minor 11
      ],
      comp: [[0, 1], [5, 0.35], [7, 0.5], [16, 1], [23, 0.4], [29, 0.35], [32, 1], [37, 0.35], [39, 0.5], [48, 1], [55, 0.4], [61, 0.4]],
      pluck: [[1, 2], [5, 3], [7, 1], [11, 2], [13, 0]],
      lead: [[0, 2, 2, 69], [0, 5, 2, 72], [0, 7, 3, 77], [0, 11, 2, 76], [0, 13, 3, 72], [1, 2, 9, 74], [2, 2, 2, 69], [2, 5, 2, 72], [2, 7, 3, 79], [2, 11, 2, 76], [2, 13, 3, 72], [3, 2, 9, 70],
        [4, 2, 2, 69], [4, 5, 2, 72], [4, 7, 3, 77], [4, 11, 2, 76], [4, 13, 3, 72], [5, 2, 9, 76], [6, 2, 2, 69], [6, 5, 2, 72], [6, 7, 3, 77], [6, 11, 2, 76], [6, 13, 3, 72], [7, 2, 11, 74]],
    },
    // The same three notes on top all the way, while the bass wanders where it likes.
    o: {
      chords: [
        [1, 26, [53, 57, 60, 67, 72], [67, 69, 72, 77]],
        [1, 27, [53, 58, 60, 67, 72], [67, 70, 72, 77]],
        [1, 32, [55, 60, 63, 67, 72], [67, 72, 75, 79]],
        [1, 31, [53, 58, 62, 67, 72], [65, 70, 72, 74]],
        [1, 29, [53, 57, 60, 67, 72], [67, 69, 72, 76]],
        [1, 34, [53, 57, 62, 67, 72], [65, 69, 72, 74]],
        [1, 33, [52, 57, 60, 67, 72], [67, 69, 72, 76]],
        [1, 25, [53, 56, 63, 67, 72], [68, 72, 75, 77]],
      ],
      comp: [[0, 1.4], [3, 0.3], [6, 0.45], [16, 1.4], [22, 0.4], [32, 1.4], [38, 0.45], [48, 1.4], [51, 0.3], [54, 0.4]],
      pluck: [[0, 0], [3, 2], [6, 3], [8, 1], [11, 3], [14, 2]],
      lead: [[0, 1, 2, 67], [0, 3, 2, 72], [0, 6, 4, 79], [0, 11, 2, 77], [0, 13, 2, 72], [1, 2, 10, 74], [2, 1, 2, 67], [2, 3, 2, 72], [2, 6, 4, 79], [2, 11, 2, 77], [2, 13, 2, 72], [3, 2, 10, 70],
        [4, 1, 2, 67], [4, 3, 2, 72], [4, 6, 4, 79], [4, 11, 2, 77], [4, 13, 2, 72], [5, 2, 10, 74], [6, 1, 2, 67], [6, 3, 2, 72], [6, 6, 4, 79], [6, 11, 2, 76], [6, 13, 2, 72], [7, 2, 11, 75]],
    },
  });

  /** A song in the key it is played in: its chords, each with the bar it starts on. */
  const inKey = (song, up) => {
    const { chords, comp, pluck, lead, bells = lead.filter(([, , len]) => len > 3).map(([b, st, , m]) => [b, st, m]) } = SONGS[song]; // when it is calm, only the longer notes
    let at = 0;
    return {
      comp, pluck,
      chords: chords.map(([bars, root, notes, high]) => { const c = { at, bars, root: root + up, notes: notes.map((m) => m + up), high: high.map((m) => m + up) }; at += bars; return c; }),
      lead: lead.map(([b, st, len, m]) => [b, st, len, m + up]), bells: bells.map(([b, st, m]) => [b, st, m + up]),
    };
  };
  const chordAt = (chords, bar) => chords.find((c) => bar >= c.at && bar < c.at + c.bars);
  /** The octave where small speakers still play a bass note and it still feels low. */
  const low = (m) => { while (m < 34) m += 12; while (m > 45) m -= 12; return m; };

  function tone(ctx, out, { type = 'sine', f, detune = 0, t, attack, hold, release, level, pan = 0 }) {
    const o = new OscillatorNode(ctx, { type, frequency: f, detune });
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + attack);
    g.gain.setValueAtTime(level, t + attack + hold);
    g.gain.linearRampToValueAtTime(0, t + attack + hold + release);
    o.connect(g).connect(new StereoPannerNode(ctx, { pan })).connect(out);
    o.start(t); o.stop(t + attack + hold + release);
    return o;
  }

  const pad = ({ chords }) => ({
    setup(ctx) {
      const bus = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1900, Q: 0.3 });
      const slow = new OscillatorNode(ctx, { frequency: 1 / LOOP });
      slow.connect(new GainNode(ctx, { gain: 700 })).connect(bus.frequency); slow.start();
      bus.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 110 })).connect(new GainNode(ctx, { gain: 0.6 })).connect(ctx.destination);
      bus.connect(room(ctx, 4, 0.5, 5000));
      return bus;
    },
    notes(ctx, bus, t0) {
      for (const c of chords) {
        const t = t0 + c.at * BAR, long = c.bars * BAR;
        c.notes.forEach((m, n) => {
          struck(ctx, bus, { m, t: t + n * 0.012, level: 0.07, long: 0.7, bite: 0.35, pan: n * 0.2 - 0.4 }); // so the change is heard on the one
          for (const d of [-9, 0, 8]) tone(ctx, bus, { type: d ? 'sawtooth' : 'triangle', f: hz(m), detune: d + vary(2), t, attack: 0.12, hold: long - 0.2, release: 1.3, level: d ? 0.026 : 0.06, pan: Math.sign(d) * (0.3 + n * 0.12) });
          // Breath on top, so there is something to lose when the music closes down.
          tone(ctx, bus, { f: hz(m + 12), t: t + 0.12 * n, attack: 0.7, hold: 0.2, release: 1.2, level: 0.012, pan: n % 2 ? 0.7 : -0.7 });
        });
        tone(ctx, bus, { type: 'triangle', f: hz(low(c.root) + 12), t, attack: 0.05, hold: long - 0.15, release: 0.8, level: 0.05 });
      }
    },
  });

  // Rows of [step, length in steps, note offset].
  const LONG = [[0, 11, 0], [12, 4, -5]];
  /** Makes room for the kicks that nearly every beat has. */
  function kicks(duck, t0, depth = 0.4) {
    for (const s of [0, 10]) {
      duck.gain.setTargetAtTime(depth, t0 + s * STEP, 0.006);
      duck.gain.setTargetAtTime(1, t0 + s * STEP + 0.05, 0.05);
    }
  }
  const bass = (chords, riff) => ({
    setup(ctx) {
      const duck = new GainNode(ctx, { gain: 1 });
      const grit = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 480, Q: 3 });
      const wobble = new OscillatorNode(ctx, { frequency: 4 / LOOP });
      wobble.connect(new GainNode(ctx, { gain: 260 })).connect(grit.frequency); wobble.start();
      const curve = new Float32Array(1025);
      for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh((i / 512 - 1) * 2.4);
      grit.connect(new WaveShaperNode(ctx, { curve })).connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 90 })).connect(new GainNode(ctx, { gain: 0.3 })).connect(duck);
      duck.connect(ctx.destination);
      const sub = new GainNode(ctx, { gain: 1 });
      sub.connect(duck);
      return { duck, grit, sub };
    },
    notes(ctx, { duck, grit, sub }, t0) {
      for (let b = 0; b < 8; b++) {
        const root = low(chordAt(chords, b).root);
        for (const [s, len, up] of riff) {
          const t = t0 + b * BAR + s * STEP;
          const f = hz(root + up);
          tone(ctx, sub, { f, t, attack: 0.012, hold: len * STEP - 0.052, release: 0.04, level: 0.3 });
          for (const d of [-14, 13]) tone(ctx, grit, { type: 'sawtooth', f, detune: d, t, attack: 0.012, hold: len * STEP - 0.052, release: 0.04, level: 0.22 });
        }
        kicks(duck, t0 + b * BAR);
      }
    },
  });

  // The pack's basses sound an octave above the note in their name. One Deep Chorus note is a little flat.
  const NOTES = { C1: 36, 'D#1': 39, 'F#1': 42, A1: 45, C2: 48 };
  async function sampled(folder, chords, riff) {
    const set = await Promise.all(Object.entries(NOTES).map(async ([n, m]) => ({ m, buffer: await tape(`${folder}/${folder.split('/').pop().replace(' Bass', '')} ${n}`) })));
    return loop({
      setup(ctx) { const duck = new GainNode(ctx); duck.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 32 })).connect(ctx.destination); return duck; },
      notes(ctx, duck, t0) {
        for (let b = 0; b < 8; b++) {
          for (const [s, len, up] of riff) {
            const m = low(chordAt(chords, b).root) + up, near = set.reduce((p, n) => (Math.abs(n.m - m) < Math.abs(p.m - m) ? n : p));
            const t = t0 + b * BAR + s * STEP, end = t + len * STEP - 0.012;
            const src = new AudioBufferSourceNode(ctx, { buffer: near.buffer, playbackRate: 2 ** ((m - near.m + (near.m === 39 && folder === 'Deep Chorus' ? 0.2 : 0)) / 12) });
            const g = new GainNode(ctx, { gain: 0 });
            g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.008);
            g.gain.setValueAtTime(0.5, end - 0.04); g.gain.linearRampToValueAtTime(0, end);
            src.connect(g).connect(duck); src.start(t); src.stop(end);
          }
          kicks(duck, t0 + b * BAR);
        }
      },
    });
  }

  // --- Bass, chords and tune for drum and bass ------------------------------------------------------

  // For a chord of one bar and of two, as [step, length, note]. f is the fifth: below the root if there is room, or above it.
  // n leads into the next chord from half a step away.
  const HELD = { 1: [[0, 10, 0], [10, 4, 'f'], [14, 2, 'n']], 2: [[0, 22, 0], [22, 4, 'f'], [26, 6, 0]] };
  const PUSHED = { 1: [[0, 6, 0], [6, 4, 0], [10, 6, 'f']], 2: [[0, 6, 0], [6, 4, 'f'], [10, 6, 0], [16, 10, 0], [26, 4, 'f'], [30, 2, 'n']] };
  const under = (chords, riff) => ({
    setup(ctx) {
      const duck = new GainNode(ctx), warm = new Float32Array(1025), sum = new GainNode(ctx);
      for (let i = 0; i < warm.length; i++) warm[i] = Math.tanh((i / 512 - 1) * 1.7) / Math.tanh(1.7);
      sum.connect(new WaveShaperNode(ctx, { curve: warm, oversample: '2x' })).connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 420 })).connect(duck);
      // A quiet growl an octave up, slowly opening and closing, so the line is there on small speakers too.
      const growl = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 420, Q: 1.5 }), slow = new OscillatorNode(ctx, { frequency: 2 / LOOP });
      slow.connect(new GainNode(ctx, { gain: 190 })).connect(growl.frequency); slow.start();
      growl.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 65 })).connect(new GainNode(ctx, { gain: 0.42 })).connect(duck);
      duck.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 26 })).connect(ctx.destination);
      return { duck, sum, growl };
    },
    notes(ctx, { duck, sum, growl }, t0) {
      const g = new GainNode(ctx, { gain: 0 }), sub = new OscillatorNode(ctx), saws = [-11, 9].map((detune) => new OscillatorNode(ctx, { type: 'sawtooth', detune }));
      sub.connect(g); g.connect(sum);
      const h = new GainNode(ctx, { gain: 0 });
      for (const o of saws) o.connect(h);
      h.connect(growl);
      let first = true;
      chords.forEach((c, i) => riff[c.bars].forEach(([s, len, up]) => {
        const { root } = c, next = chords[(i + 1) % chords.length].root, m = up === 'f' ? (root - 5 >= 26 ? root - 5 : root + 7) : up === 'n' ? next + (next < root ? 1 : -1) : root + up, t = t0 + c.at * BAR + s * STEP, end = t + len * STEP;
        for (const [o, f] of [[sub, hz(m)], ...saws.map((x) => [x, hz(m + 12)])]) { if (first) o.frequency.setValueAtTime(f, 0); else o.frequency.setTargetAtTime(f, t, 0.012); } // it slides from note to note
        for (const [p, level] of [[g.gain, 0.62], [h.gain, 0.3]]) { p.setValueAtTime(0, t); p.linearRampToValueAtTime(level, t + 0.012); p.setValueAtTime(level, end - 0.03); p.linearRampToValueAtTime(0, end - 0.004); }
        first = false;
      }));
      for (const o of [sub, ...saws]) { o.start(t0); o.stop(t0 + LOOP); }
      for (let b = 0; b < 8; b++) kicks(duck, t0 + b * BAR, 0.25);
    },
  });

  /** An electric piano note: bright when it is struck, then round. */
  function struck(ctx, out, { m, t, level, long = 0.28, bite = 1.1, ratio = 2, pan = 0 }) {
    const o = new OscillatorNode(ctx, { frequency: hz(m) }), mod = new OscillatorNode(ctx, { frequency: hz(m) * ratio }), depth = new GainNode(ctx, { gain: 0 }), g = new GainNode(ctx, { gain: 0 });
    depth.gain.setValueAtTime(hz(m) * bite, t); depth.gain.setTargetAtTime(hz(m) * bite * 0.12, t, 0.1);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + 0.004); g.gain.setTargetAtTime(0, t + 0.02, long);
    mod.connect(depth).connect(o.frequency); o.connect(g).connect(new StereoPannerNode(ctx, { pan })).connect(out);
    for (const x of [o, mod]) { x.start(t); x.stop(t + long * 7); }
  }

  /** The chords for drum and bass: a wide sound that opens on the one and closes again, and keys that play around the beat. */
  const wash = ({ chords, comp }) => ({
    setup(ctx) {
      const pump = new GainNode(ctx), open = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1500, Q: 0.7 });
      // A dip where the tune is.
      open.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 170 })).connect(new BiquadFilterNode(ctx, { type: 'peaking', frequency: 750, Q: 0.7, gain: -4 })).connect(pump);
      pump.connect(new GainNode(ctx, { gain: 0.6 })).connect(ctx.destination); pump.connect(room(ctx, 3.5, 0.45, 6500));
      const keys = new GainNode(ctx), echo = new DelayNode(ctx, { delayTime: STEP * 3, maxDelayTime: 2 }), back = new GainNode(ctx, { gain: 0.3 });
      keys.connect(new GainNode(ctx, { gain: 0.8 })).connect(ctx.destination); keys.connect(room(ctx, 2.5, 0.3, 6000));
      keys.connect(echo).connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1800 })).connect(back).connect(echo); back.connect(ctx.destination);
      return { pump, open, keys };
    },
    notes(ctx, { pump, open, keys }, t0) {
      for (const c of chords) {
        const t = t0 + c.at * BAR, long = c.bars * BAR;
        open.frequency.setTargetAtTime(4600, t, 0.003); open.frequency.setTargetAtTime(1250 + 90 * c.bars, t + 0.05, 0.28);
        c.notes.forEach((m, n) => {
          for (const d of [-11, 10]) tone(ctx, open, { type: 'sawtooth', f: hz(m), detune: d + vary(2), t, attack: 0.006, hold: long - 0.06, release: 0.5, level: 0.034, pan: Math.sign(d) * (0.4 + n * 0.1) });
          tone(ctx, open, { type: 'sawtooth', f: hz(m + 12), detune: vary(5), t, attack: 0.006, hold: 0.1, release: 0.8, level: 0.016, pan: n % 2 ? 0.8 : -0.8 });
        });
      }
      for (let half = 0; half < 2; half++) for (const [s, hard] of comp) {
        const c = chordAt(chords, half * 4 + Math.floor(s / 16));
        c.notes.forEach((m, n) => struck(ctx, keys, { m, t: t0 + (half * 64 + s) * STEP + n * 0.002, level: 0.075 * hard ** 0.65, long: hard > 0.6 ? 0.5 : 0.12, bite: 0.5 + 0.9 * hard, pan: n * 0.2 - 0.4 }));
      }
      // It breathes with the second kick. On the one the chord itself is what should be heard.
      for (let b = 0; b < 8; b++) { pump.gain.setTargetAtTime(0.55, t0 + b * BAR + 10 * STEP, 0.008); pump.gain.setTargetAtTime(1, t0 + b * BAR + 10 * STEP + 0.06, 0.09); }
    },
  });

  /** The tune for drum and bass: something like a voice, a long way off, over a small plucked pattern. */
  const voice = ({ chords, pluck, lead }) => ({
    setup(ctx) {
      const bus = new GainNode(ctx), mouth = new GainNode(ctx), echo = new DelayNode(ctx, { delayTime: STEP * 6, maxDelayTime: 2 }), back = new GainNode(ctx, { gain: 0.42 });
      for (const [frequency, Q, gain] of [[480, 2, 0.8], [980, 3, 0.5], [2700, 3, 0.3]]) mouth.connect(new BiquadFilterNode(ctx, { type: 'bandpass', frequency, Q })).connect(new GainNode(ctx, { gain })).connect(bus);
      bus.connect(new GainNode(ctx, { gain: 0.8 })).connect(ctx.destination); bus.connect(room(ctx, 3.5, 0.6, 6000));
      bus.connect(echo).connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 2200 })).connect(back).connect(echo); back.connect(ctx.destination);
      // The pattern goes from side to side.
      const drops = new GainNode(ctx), left = new DelayNode(ctx, { delayTime: STEP * 3, maxDelayTime: 2 }), right = new DelayNode(ctx, { delayTime: STEP * 3, maxDelayTime: 2 }), again = new GainNode(ctx, { gain: 0.35 });
      drops.connect(ctx.destination); drops.connect(room(ctx, 2, 0.35, 7000));
      drops.connect(again).connect(left).connect(new StereoPannerNode(ctx, { pan: -0.8 })).connect(ctx.destination);
      left.connect(new GainNode(ctx, { gain: 0.6 })).connect(right).connect(new StereoPannerNode(ctx, { pan: 0.8 })).connect(ctx.destination);
      return { mouth, drops };
    },
    notes(ctx, { mouth, drops }, t0) {
      for (let b = 0; b < 8; b++) for (const [s, i] of pluck) struck(ctx, drops, { m: chordAt(chords, b).high[i], t: t0 + b * BAR + s * STEP, level: s % 8 ? 0.028 : 0.036, long: 0.07, bite: 1.6, ratio: 3, pan: i * 0.3 - 0.45 });
      // One clear voice, and two quiet ones around it. As loud as each other, they would make it throb.
      const singers = [0, -9, 8].map((detune) => new OscillatorNode(ctx, { type: 'sawtooth', detune })), g = new GainNode(ctx, { gain: 0 });
      const shake = new OscillatorNode(ctx, { frequency: 5.1 }), much = new GainNode(ctx, { gain: 0 });
      shake.connect(much); shake.start(t0); shake.stop(t0 + LOOP);
      singers.forEach((o, i) => { much.connect(o.detune); o.connect(new GainNode(ctx, { gain: i ? 0.16 : 1 })).connect(g); });
      g.connect(mouth);
      lead.forEach(([b, s, len, m], i) => {
        const t = t0 + b * BAR + s * STEP, end = t + len * STEP, short = len < 5;
        // It slides up into every note, more so into the long ones.
        for (const o of singers) { o.frequency.setValueAtTime(hz(m - (short ? 0.7 : 2)), i ? t : t0); o.frequency.setTargetAtTime(hz(m), t + 0.005, short ? 0.012 : 0.035); }
        g.gain.setTargetAtTime(0.3, t, short ? 0.012 : 0.035); g.gain.setTargetAtTime(0, end - (short ? 0.05 : 0.18), short ? 0.02 : 0.07);
        much.gain.setTargetAtTime(0, t, 0.02); if (!short) much.gain.setTargetAtTime(14, t + 0.35, 0.2);
      });
      for (const o of singers) { o.start(t0); o.stop(t0 + LOOP); }
    },
  });

  function bell(ctx, bus, t, m, level) {
    const o = new OscillatorNode(ctx, { frequency: hz(m) });
    const mod = new OscillatorNode(ctx, { frequency: hz(m) * 3.01 });
    const depth = new GainNode(ctx, { gain: 0 });
    depth.gain.setValueAtTime(hz(m) * 0.9, t); depth.gain.exponentialRampToValueAtTime(0.5, t + 0.35);
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
    mod.connect(depth).connect(o.frequency);
    o.connect(g).connect(bus);
    for (const n of [o, mod]) { n.start(t); n.stop(t + 2.5); }
  }
  function bellBus(ctx) {
    const bus = new GainNode(ctx);
    const echo = new DelayNode(ctx, { delayTime: STEP * 6, maxDelayTime: 2 });
    const back = new GainNode(ctx, { gain: 0.42 });
    const soft = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 2600 });
    bus.connect(ctx.destination);
    bus.connect(echo).connect(soft).connect(back).connect(echo);
    back.connect(ctx.destination);
    bus.connect(room(ctx, 3.5, 0.5, 6000));
    return bus;
  }
  const melody = (tune) => ({
    setup: bellBus,
    notes(ctx, bus, t0) { for (const [b, s, m] of tune) bell(ctx, bus, t0 + b * BAR + s * STEP, m, 0.13); },
  });

  // --- Weather -----------------------------------------------------------------------------------

  /** A recording that goes round for ever: its last seconds melt into its first. */
  async function rain(ctxSeconds, melt = 4) {
    const b = await tape('rain.mp3'), n = Math.round(ctxSeconds * RATE), m = melt * RATE, skip = RATE;
    const ctx = new OfflineAudioContext(2, n, RATE);
    const round = ctx.createBuffer(2, n, RATE);
    for (let c = 0; c < 2; c++) {
      const [x, d] = [b.getChannelData(c), round.getChannelData(c)];
      for (let i = 0; i < n; i++) d[i] = x[skip + i];
      for (let i = 0; i < m; i++) d[i] = d[i] * Math.sqrt(i / m) + x[skip + n + i] * Math.sqrt(1 - i / m);
    }
    return loop({
      setup(c) {
        const src = new AudioBufferSourceNode(c, { buffer: round, loop: true });
        src.connect(new BiquadFilterNode(c, { type: 'highpass', frequency: 90 })).connect(c.destination); src.start();
      },
      notes() {},
    }, ctxSeconds);
  }

  // Paul Kellet's filter.
  const pink = {
    setup(ctx) {
      const seconds = 12;
      const b = ctx.createBuffer(2, seconds * RATE, RATE);
      for (let c = 0; c < 2; c++) {
        const d = b.getChannelData(c);
        const extra = RATE;
        const raw = new Float32Array(d.length + extra);
        let [p, q, r, s, u, v, w] = [0, 0, 0, 0, 0, 0, 0];
        for (let i = 0; i < raw.length; i++) {
          const x = vary(1);
          p = 0.99886 * p + x * 0.0555179; q = 0.99332 * q + x * 0.0750759; r = 0.969 * r + x * 0.153852;
          s = 0.8665 * s + x * 0.3104856; u = 0.55 * u + x * 0.5329522; v = -0.7616 * v - x * 0.016898;
          raw[i] = (p + q + r + s + u + v + w + x * 0.5362) * 0.05;
          w = x * 0.115926;
        }
        for (let i = 0; i < d.length; i++) { const k = Math.min(1, i / extra); d[i] = raw[i] * Math.sqrt(k) + (i < extra ? raw[d.length + i] * Math.sqrt(1 - k) : 0); }
      }
      const src = new AudioBufferSourceNode(ctx, { buffer: b, loop: true });
      src.connect(ctx.destination); src.start();
      return null;
    },
    notes() {},
  };

  // --- One-shots, for the moment someone comes back -------------------------------------------------

  async function once(seconds, play) {
    const ctx = new OfflineAudioContext(2, seconds * RATE, RATE);
    play(ctx);
    const b = await ctx.startRendering();
    return [0, 1].map((c) => b.getChannelData(c).slice());
  }

  const SONG = { 0: 'fagdhbicje', 1: 'kflgmhnioj', 2: 'akdlbmcneo', 3: 'fkglhminjo' }; // which songs each quarter of a session can play: SONGS in src/arrange.js
  const UP = [0, 1, 3, 4]; // semitones above the home key, in step with KEYS in src/arrange.js

  window.jobs = {
    'jungle-1': () => rolling({ front: 6, other: 5, behind: 't', cuts: 'abAdgBhe', kicks: ['9.........8.....', '9.........8...4.', '9.5.......8.....'], ghosts: ['.......4.5....3.', '..3....4.5....46', '.......3.4..3...', '.......5.4.3...4'], gap: 0.35 }),
    'jungle-2': () => rolling({ front: 9, other: 10, behind: 6, cuts: 'aBhAgbDe', kicks: ['9.........9.....', '9..4......9.....', '9.........8..4..'], ghosts: ['..2....5.4....3.', '.......5.4.3..5.', '...3...4.......4', '.......4.5.3.3..'], top: { H: ['5.3.5.3.5.3.5.3.', '5.3.5.335.3.5...', '5.3.5.3.5.335.3.'], O: ['................', '..............4.'] }, ring: 0.08, note: 43, drive: 1.3, air: -2, gap: 0.5 }),
    'jungle-3': () => rolling({ front: 2, other: 6, behind: 's', cuts: 'aGbAdHce', kicks: ['9.........8.....', '9.5.......8.....', '9.........8....4'], ghosts: ['.......3.4......', '.......3.4....5.', '..3......4.3....', '.......4....3.34'], top: { R: ['6...7...6...7...', '6...7...6...7.4.'] }, drive: 2, crush: 0.6, gap: 0.4 }),
    'jungle-4': () => rolling({ front: 10, other: 9, behind: 6, cuts: 'abAdBagE', kicks: ['9..5......9.....', '9.........9.....', '9......3..9.....'], ghosts: ['.......4..3...4.', '..2....4.5....46', '.......3.4.....3', '...3...4.5..3...'], top: { H: ['6.4.6.4.6.4.6.4.', '6.4.6.446.4.6.4.', '6.4.6...6.4.6.44'], O: ['......4.......5.', '..............5.', '......4.........'] }, ring: 0.09, note: 41, air: 0.5, gap: 0.55 }),
    'jungle-5': () => rolling({ front: 5, other: 2, behind: 6, cuts: 'aBfdGcAe', kicks: ['9.........8.....', '9.5.......84....', '9.........8.....'], ghosts: ['.......4.5......', '.......4.5....34', '..3....3........', '.......5.4..3..4'], gap: 0.4 }),
    'jungle-6': () => rolling({ front: 6, other: 1, behind: 9, cuts: 'fAcbGdhE', kicks: ['9.5.......8.....', '9.........8..4..', '9.........8.....'], ghosts: ['.......4.4....3.', '..3....4.5......', '.......4...3...4', '.......5.4....35'], top: { O: ['..5...5...5...5.', '..5...5...5.....', '..5.......5...5.'] }, drive: 1.8, gap: 0.45 }),
    'jungle-7': () => rolling({ front: 1, other: 6, behind: 2, cuts: 'aBdGbAhE', kicks: ['9.........9.....', '9......4..9.....', '9.........9..3..'], ghosts: ['..3....4.5....3.', '.......4.5.3..45', '.......3.4......', '...3...4...3..4.'], top: { H: ['5.3.5.3.5.3.5.3.', '5.335.3.5.3.5.3.', '5.3.5.3.5...5.33'] }, ring: 0.08, note: 44, gap: 0.55 }),
    'jungle-8': () => rolling({ front: 2, other: 5, behind: 't', cuts: 'fAdBghaE', kicks: ['9.5.......8.....', '9.........9.....', '9.........8...4.'], ghosts: ['.......4.3....4.', '.......4.3..3.56', '..3......4......', '.......4.5.3....'], top: { R: ['..5...5...5...5.', '..5...5...5.....'] }, ring: 0.08, note: 43, air: 0, gap: 0.35 }),
    'half-1': () => slow({ front: 6, snare: 9, hats: 2, bars: 'abacabde' }),
    'half-2': () => slow({ front: 2, snare: 6, hats: 9, bars: 'bcbabcde', deep: -3 }),
    'half-3': () => slow({ front: 9, snare: 2, hats: 6, bars: 'afabafce' }),
    'half-4': () => slow({ front: 10, snare: 6, hats: 2, bars: 'babdbafe', deep: -5 }),
    'half-5': () => slow({ front: 1, snare: 2, hats: 6, bars: 'cacbcade' }),
    'half-6': () => slow({ front: 5, snare: 9, hats: 6, bars: 'fbfafbce', deep: -3 }),
    'mid-1': () => between('Topline 05 (170BPM)', 0.001, [0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 0, 3]),
    'mid-2': () => between('Topline 01 (170BPM)', 0, [0, 1, 2, 3, 0, 1, 0, 3, 0, 1, 2, 3, 2, 1, 2, 3]),
    'mid-3': () => between('Topline 04 (175BPM)', 0.008, [0, 1, 2, 3, 0, 3, 2, 1, 0, 1, 2, 3, 0, 1, 2, 3]),
    'mid-4': () => between('Topline 02 (170BPM)', 0, [0, 1, 0, 3, 0, 1, 2, 3, 0, 1, 0, 3, 2, 1, 2, 3]),
    'tiny-1': () => tiny('Beats/DnB Beat 10 (170BPM)', 0, 0.005),
    'tiny-2': () => tiny('Beats/FX Beat 05 (170BPM)', 0, 0.007), // only its first bar: the second is loose
    'tiny-3': () => tiny('Beats/DnB Beat 10 (170BPM)', 1, 0.005),
    'roll-1': () => roll('Beats/Roll 01', 2.815),
    'roll-2': () => roll('Beats/Roll 02', 2.31),
    'roll-3': () => roll('Beats/Roll 03', 2.48),
    'roll-4': () => roll('Beats/Roll 04', 0.9, 2),
    'roll-5': () => roll('Beats/Roll 05', 2.375),
    'amen-2': () => amen(JUNGLE[2][0], { bpm: 165 }, [2, 3]),
    'amen-5': () => amen(JUNGLE[5][0], { late: 0.006, low: -4 }, [2, 3]),
    'turn-1': () => turn(2, [[0, 16, 4, 0.8], [4, 20, 4, 0.7], [8, 24, 4, 0.7], [12, 28, 2, 0.8], [14, 28, 2, 0.9]]),
    'turn-2': () => turn(6, [[0, 16, 4, 0.8], [4, 20, 2, 0.6], [6, 20, 2, 0.6], [8, 28, 4, 0.7], [12, 28, 4, 0.8]]),
    'turn-3': () => turn(10, [[0, 0, 4, 0.8], [4, 4, 4, 0.7], [8, 24, 4, 0.7], [12, 4, 1, 0.5], [13, 4, 1, 0.6], [14, 4, 1, 0.7], [15, 4, 1, 0.8]]),
    rain: () => rain(56),
    pink: () => loop(pink, 12),
    'hit-crash': async () => { const { crash } = await kitOf(['crash']); return once(3, (ctx) => hit(ctx, breakBus(ctx, { wet: 0.4, roof: 9000 }), crash, 0, 0.6, { fade: 0.7 })); },
    // C and G: notes that every chord can take.
    'hit-home': () => once(5, (ctx) => { const b = bellBus(ctx); [60, 67, 72, 79].forEach((m, i) => bell(ctx, b, i * 0.018, m, 0.12)); }),
    // Tuned to D, with an echo in time.
    'hit-horn': async () => {
      const [horn, { crash }] = [await tape('FX/Jungle FX Airhorn 02'), await kitOf(['crash'])];
      return once(5, (ctx) => {
        const bus = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 7000 });
        const echo = new DelayNode(ctx, { delayTime: STEP * 6, maxDelayTime: 2 }), back = new GainNode(ctx, { gain: 0.45 });
        bus.connect(ctx.destination); bus.connect(room(ctx, 2.2, 0.35, 5000));
        bus.connect(echo).connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 2200 })).connect(back).connect(echo); back.connect(ctx.destination);
        hit(ctx, bus, horn, 0, 0.6, { semis: -0.48 });
        hit(ctx, bus, crash, 0, 0.12, { fade: 0.5 });
      });
    },
  };
  for (const [q, songs] of Object.entries(SONG)) {
    for (const song of songs) {
      const music = inKey(song, UP[q]), c = music.chords, n = `${q}${song}`;
      jobs[`pad-${n}`] = () => loop(pad(music));
      jobs[`melody-${n}`] = () => loop(melody(music.bells));
      jobs[`bass-${n}-held`] = () => loop(under(c, HELD));
      jobs[`bass-${n}-pushed`] = () => loop(under(c, PUSHED));
      jobs[`wash-${n}`] = () => loop(wash(music));
      jobs[`voice-${n}`] = () => loop(voice(music));
      // Deep Chorus only where the home note of the key is one it was recorded on. Elsewhere, our own bass.
      jobs[`bass-${n}-long`] = () => ([1, 4].includes(UP[q]) ? sampled('Deep Chorus', c, LONG) : loop(bass(c, LONG)));
    }
  }
  window.samples = (folder) => { from = folder; };
})();
