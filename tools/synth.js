'use strict';
// Writes the music. Runs inside a hidden window, started by make-music.js, never in the app itself.
// The drums, two of the three basses, the rain and the effects are mixed from a folder of samples (see CREDITS.md). The rest is synthesised.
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
    half: 'Zildjian K Hats/KHats HlfOp-02', open: 'Zildjian K Hats/KHats Open-06', pedal: 'Zildjian K Hats/KHats Pdl-01', crash: 'CYCdh_MultiCrash-02',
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
  async function beat(file, how = {}) {
    const buffer = await tape(file), kit = await kitOf(COLOUR.H[0].concat(COLOUR.O[0], COLOUR.G[0]));
    return loop({
      setup: (ctx) => breakBus(ctx, how),
      notes(ctx, out, t0) {
        lay(ctx, out, buffer, t0, STRAIGHT, how);
        OVER.forEach((bar, b) => rows(ctx, out, kit, t0 + b * BAR, bar, COLOUR));
      },
    });
  }

  // Half time: a top line from the pack over a real kick, with one soft snare in the middle of the bar.
  const SLOW = {
    K: [['kick', 'kick2'], 0.62, {}], S: [['snare', 'snare2'], 0.36, { pan: 0.04 }], G: [['ghost', 'ghost2', 'ghost3'], 0.1, { pan: 0.14 }], X: [['stick'], 0.16, { pan: -0.1 }],
    H: [['hat2', 'hat3'], 0.08, { pan: -0.2 }], O: [['half'], 0.08, { pan: -0.2 }],
  };
  const HALF = [
    [{ K: '9...............', S: '........7.......' }, { K: '9..........6....', S: '........7.......', G: '..............4.' }],
    [{ K: '9.....6.........', S: '........7.......' }, { K: '9..........6....', S: '........7.......', G: '......4......3.4' }],
    [{ K: '9.........5.....', X: '........9.......', G: '...4............' }, { K: '9..........6....', S: '........7.......', O: '..............6.' }],
    [{ K: '9...............', S: '........7.......', H: '..5...5...5...5.' }, { K: '9.....6....6....', S: '........7.......', G: '.............3.4' }],
    [{ K: '9..5............', S: '........7.......' }, { K: '9.........6.....', S: '........7.......', X: '..............5.' }],
  ];
  async function slow(file, bars, how = {}) {
    const buffer = await tape(file), kit = await kitOf(Object.values(SLOW).flatMap((r) => r[0]));
    return loop({
      setup: (ctx) => breakBus(ctx, { wet: 0.3, roof: 10500, ...how }),
      notes(ctx, out, t0) {
        lay(ctx, out, buffer, t0, STRAIGHT, { gain: 0.6, ...how });
        for (let b = 0; b < 8; b++) rows(ctx, out, kit, t0 + b * BAR, bars[b % 2], SLOW);
      },
    });
  }
  // Between the two: the sped-up break with a top line over it.
  async function between(file, how = {}) {
    const [under, over] = [await tape('Beats/Sped Up Break 01 (170BPM)'), await tape(file)];
    return loop({
      setup: (ctx) => breakBus(ctx, { wet: 0.2, roof: 12000 }),
      notes(ctx, out, t0) {
        lay(ctx, out, under, t0, STRAIGHT, { gain: 0.9, late: 0.004 });
        lay(ctx, out, over, t0, STRAIGHT, { gain: 0.34, ...how });
      },
    });
  }

  // --- The way from one beat to the next ------------------------------------------------------------

  /** Something of whole bars that plays once, with the same edges as a loop. */
  function fill(bars, how, play) {
    return once(bars * BAR + EDGE * 2, (ctx) => play(ctx, breakBus(ctx, how), EDGE));
  }
  /** A roll, placed so its last stroke lands right before the drop. `ends`: where that is in the file, in seconds. */
  async function roll(file, bars, ends) {
    const buffer = await tape(file), kit = await kitOf(['kick', 'pedal', 'flam', 'half']);
    return fill(bars, { wet: 0.2, roof: 11000 }, (ctx, out, t0) => {
      const g = new GainNode(ctx, { gain: 0.7 / top(buffer) });
      const s = new AudioBufferSourceNode(ctx, { buffer });
      const end = t0 + bars * BAR, skip = Math.max(0, ends - bars * BAR), at = end - (ends - skip);
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.7 / top(buffer), at + 0.02);
      s.connect(g).connect(out); s.start(at, skip);
      hit(ctx, out, kit.kick, t0, 0.6);
      for (let b = 0; b < bars * 4; b++) hit(ctx, out, kit.pedal, t0 + b * 4 * STEP, 0.08, { pan: -0.2 });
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
  // Soft bars of real drums, to turn a corner in half time.
  const TURNS = [
    { K: '9...............', G: '....3.4.5.5.6677', O: '..............6.' },
    { K: '9.....6.........', X: '..6...6.6.......', G: '...........45677', O: '..............6.' },
    { K: '9...............', H: '6.4.6.4.6.4.....', S: '........5.......', G: '..........445566' },
  ];
  async function turn(bar) {
    const kit = await kitOf(Object.values(SLOW).flatMap((r) => r[0]));
    return fill(1, { wet: 0.35, roof: 10500 }, (ctx, out, t0) => rows(ctx, out, kit, t0, bar, { ...SLOW, G: [SLOW.G[0], 0.34, { pan: 0.1 }] }));
  }

  // --- Harmony -----------------------------------------------------------------------------------

  // Written in D minor. `up` moves everything by semitones, for the climb through a session.
  const CHORD = {
    Dm: { root: 38, notes: [50, 57, 60, 64, 65] }, // D minor 9
    Bb: { root: 34, notes: [50, 53, 57, 60, 65] }, // B flat major 9
    Gm: { root: 31, notes: [46, 53, 57, 58, 62] }, // G minor 9
    Am: { root: 33, notes: [52, 55, 60, 62, 67] }, // A minor 7 with a D on top
    C: { root: 36, notes: [48, 55, 58, 62, 65] }, // C 9 with an F on top
    F: { root: 29, notes: [48, 52, 57, 60, 67] }, // F major 9
  };
  // Five ways round, each with its own tune: [bar, step, note].
  const SONGS = {
    a: { chords: 'Dm Bb Gm Am', tune: [[0, 0, 74], [0, 6, 77], [1, 4, 76], [2, 0, 72], [3, 8, 69], [4, 0, 70], [4, 6, 74], [5, 4, 77], [6, 0, 76], [7, 0, 72], [7, 8, 69]] },
    b: { chords: 'Bb C Am Dm', tune: [[0, 0, 77], [0, 6, 74], [1, 4, 72], [2, 0, 74], [2, 10, 77], [3, 8, 70], [4, 0, 72], [4, 6, 76], [5, 4, 69], [6, 0, 74], [6, 10, 69], [7, 8, 65]] },
    c: { chords: 'Gm C F Bb', tune: [[0, 0, 74], [0, 10, 77], [1, 8, 70], [2, 0, 74], [2, 6, 72], [3, 4, 70], [4, 0, 69], [4, 10, 76], [5, 8, 72], [6, 0, 77], [6, 6, 74], [7, 4, 72], [7, 12, 69]] },
    d: { chords: 'Bb Gm Dm Am', tune: [[0, 0, 69], [0, 6, 74], [1, 4, 77], [2, 0, 74], [3, 0, 70], [3, 8, 69], [4, 0, 77], [4, 10, 76], [5, 4, 74], [6, 0, 72], [6, 6, 76], [7, 8, 67]] },
    e: { chords: 'Dm F Gm Bb', tune: [[0, 0, 74], [1, 0, 69], [1, 8, 72], [2, 0, 76], [2, 10, 72], [3, 8, 69], [4, 0, 70], [4, 6, 77], [5, 4, 74], [6, 0, 72], [6, 10, 74], [7, 8, 65]] },
  };
  const chordsOf = (song, up) => SONGS[song].chords.split(' ').map((n) => ({ root: CHORD[n].root + up, notes: CHORD[n].notes.map((m) => m + up) }));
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

  const pad = (chords, up) => ({
    setup(ctx) {
      const bus = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1900, Q: 0.3 });
      const slow = new OscillatorNode(ctx, { frequency: 1 / LOOP });
      slow.connect(new GainNode(ctx, { gain: 700 })).connect(bus.frequency); slow.start();
      bus.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 110 })).connect(new GainNode(ctx, { gain: 0.6 })).connect(ctx.destination);
      bus.connect(room(ctx, 4, 0.5, 5000));
      // The home note holds under everything, as a tanpura does.
      for (const [m, level] of [[38, 0.05], [45, 0.035], [50, 0.04]]) {
        const o = new OscillatorNode(ctx, { frequency: Math.round(hz(m + up) * LOOP) / LOOP });
        o.connect(new GainNode(ctx, { gain: level })).connect(ctx.destination); o.start();
      }
      return bus;
    },
    notes(ctx, bus, t0) {
      chords.forEach((c, i) => c.notes.forEach((m, n) => {
        for (const d of [-9, 0, 8]) {
          tone(ctx, bus, { type: d ? 'sawtooth' : 'triangle', f: hz(m), detune: d + vary(2), t: t0 + i * 2 * BAR, attack: 0.9, hold: 2 * BAR - 1, release: 1.6, level: d ? 0.026 : 0.06, pan: Math.sign(d) * (0.3 + n * 0.12) });
        }
        // Breath on top, so there is something to lose when the music closes down.
        tone(ctx, bus, { f: hz(m + 24), t: t0 + i * 2 * BAR + 0.25 * n, attack: 1.4, hold: 0.2, release: 1.2, level: 0.012, pan: n % 2 ? 0.7 : -0.7 });
      }));
    },
  });

  // Rows of [step, length in steps, note offset].
  const ROLL = [[0, 5, 0], [6, 3, 0], [10, 4, 0], [14, 2, 12]];
  const LONG = [[0, 11, 0], [12, 4, -2]];
  /** Makes room for the kicks that nearly every beat has. */
  function kicks(duck, t0) {
    for (const s of [0, 10]) {
      duck.gain.setTargetAtTime(0.4, t0 + s * STEP, 0.006);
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
        const root = low(chords[b >> 1].root);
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
            const m = low(chords[b >> 1].root) + up, near = set.reduce((p, n) => (Math.abs(n.m - m) < Math.abs(p.m - m) ? n : p));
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

  const SONG = { 0: 'ab', 1: 'ac', 2: 'de', 3: 'ec' }; // which songs each quarter of a session goes round
  const UP = [0, 1, 3, 4]; // semitones above the home key, in step with KEYS in src/arrange.js

  window.jobs = {
    'jungle-1': () => beat('Beats/Drum Machine Jungle 01 (165BPM)', { bpm: 165, low: -2 }),
    'jungle-9': () => beat('Beats/Drum Machine Jungle 09 (170BPM)', { late: 0.007, low: -4, crack: 1 }),
    'jungle-10': () => beat('Beats/Drum Machine Jungle 10 (170BPM)', {}),
    'jungle-6': () => beat('Beats/Jungle Beat 06 (170BPM)', {}),
    'dnb-4': () => beat('Beats/DnB Beat 04 (170BPM)', { crack: -1 }),
    'dnb-5': () => beat('Beats/DnB Beat 05 (170BPM)', { crack: -1 }),
    'dnb-10': () => beat('Beats/DnB Beat 10 (170BPM)', { crack: -3 }),
    'dnb-fx': () => beat('Beats/FX Beat 05 (170BPM)', { crack: -4.5 }),
    'half-2': () => slow('Beats/Topline 02 (170BPM)', HALF[0], { gain: 1.4 }),
    'half-3': () => slow('Beats/Topline 03 (170BPM)', HALF[1], { gain: 0.46 }),
    'half-4': () => slow('Beats/Topline 04 (175BPM)', HALF[2], { bpm: 175 }),
    'half-5': () => slow('Beats/Topline 05 (170BPM)', HALF[3]),
    'half-6': () => slow('Beats/Topline 06 (170BPM)', HALF[4], { late: 0.009 }),
    'mid-1': () => between('Beats/Topline 01 (170BPM)'),
    'mid-2': () => between('Beats/Topline 05 (170BPM)'),
    'mid-3': () => between('Beats/Topline 02 (170BPM)'),
    'roll2-1': () => roll('Beats/Roll 01', 2, 2.815),
    'roll2-2': () => roll('Beats/Roll 02', 2, 2.31),
    'roll2-3': () => roll('Beats/Roll 03', 2, 2.48),
    'roll2-5': () => roll('Beats/Roll 05', 2, 2.375),
    'roll1-1': () => roll('Beats/Roll 01', 1, 2.815),
    'roll1-2': () => roll('Beats/Roll 02', 1, 2.31),
    'roll1-3': () => roll('Beats/Roll 03', 1, 2.48),
    'roll1-4': () => roll('Beats/Roll 04', 1, 1.35),
    'amen-2': () => amen('Beats/Drum Machine Jungle 02 (165BPM)', { bpm: 165 }, [0, 1, 2, 3]),
    'amen-5': () => amen('Beats/Drum Machine Jungle 05 (170BPM)', { late: 0.006, low: -4 }, [0, 1, 2, 3]),
    'turn-1': () => turn(TURNS[0]),
    'turn-2': () => turn(TURNS[1]),
    'turn-3': () => turn(TURNS[2]),
    rain: () => rain(56),
    pink: () => loop(pink, 12),
    'hit-crash': async () => { const { crash } = await kitOf(['crash']); return once(3, (ctx) => hit(ctx, breakBus(ctx, { wet: 0.4, roof: 9000 }), crash, 0, 0.6, { fade: 0.7 })); },
    'hit-home': () => once(5, (ctx) => { const b = bellBus(ctx); [62, 69, 74, 81].forEach((m, i) => bell(ctx, b, i * 0.018, m, 0.12)); }),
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
    // Four bars of air that swell into a new key.
    rise: async () => {
      const air = await tape('FX/FX 03');
      return once(4 * BAR + 1.5, (ctx) => {
        const s = new AudioBufferSourceNode(ctx, { buffer: air }), g = new GainNode(ctx, { gain: 0.0001 });
        const f = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 600 });
        f.frequency.exponentialRampToValueAtTime(8000, 4 * BAR); g.gain.setValueAtTime(0.01, 0); g.gain.exponentialRampToValueAtTime(0.6, 4 * BAR - 0.05); g.gain.linearRampToValueAtTime(0, 4 * BAR);
        s.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 200 })).connect(f).connect(g); g.connect(ctx.destination); g.connect(room(ctx, 1.4, 0.3, 6000)); s.start();
      });
    },
  };
  for (const [q, songs] of Object.entries(SONG)) {
    for (const song of songs) {
      const c = chordsOf(song, UP[q]), n = `${q}${song}`;
      jobs[`pad-${n}`] = () => loop(pad(c, UP[q]));
      jobs[`melody-${n}`] = () => loop(melody(SONGS[song].tune.map(([b, s, m]) => [b, s, m + UP[q]])));
      jobs[`bass-${n}-roll`] = () => sampled('Multis/Akai Sine Bass', c, ROLL);
      // Deep Chorus only where the home note of the key is one it was recorded on. Elsewhere, our own bass.
      jobs[`bass-${n}-long`] = () => ([1, 4].includes(UP[q]) ? sampled('Deep Chorus', c, LONG) : loop(bass(c, LONG)));
    }
  }
  window.samples = (folder) => { from = folder; };
})();
