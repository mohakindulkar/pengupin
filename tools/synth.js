'use strict';
// Writes the music. Runs inside a hidden window, started by make-music.js, never in the app itself.
// Drums are real recordings (see kit/README.md). Everything else is synthesised.
// 170 BPM, key centre D, eight-bar loops, so every file fits every other file.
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

  const kit = {};
  async function loadKit(files) {
    const ctx = new OfflineAudioContext(1, 1, RATE);
    const raw = {};
    for (const [name, bytes] of Object.entries(files)) raw[name] = await ctx.decodeAudioData(new Uint8Array(bytes).buffer);
    kit.kick = raw.kick;
    for (const [name, [from, how]] of Object.entries(SOUNDS)) kit[name] = sampled(raw[from], how);
  }

  // What each hit goes through before it is played, the way old breaks were lifted into a 12-bit sampler.
  // semis: pitch. grain: noise that swells and fades with the hit itself, above `hiss` Hz. rate, bits: how coarse the sampler is.
  // low, high: what is kept, in Hz. bright: extra top going in. drive: overload. fade: seconds until it has died away.
  const SOUNDS = {
    // Eight snares, from six drums: bright, papery, ringing, heavy and broken.
    crack: ['snare-crack', { semis: 3, grain: 0.6, hiss: 2500, rate: 29400, low: 140, high: 11000, bright: 1.8, drive: 2.6, fade: 0.13 }],
    crack2: ['snare-crack2', { semis: 3.5, grain: 0.5, hiss: 2200, rate: 26040, low: 140, high: 10000, bright: 1.5, drive: 2.4, fade: 0.12 }],
    tight: ['snare-tight', { semis: 8, grain: 0.3, hiss: 4000, rate: 29400, low: 320, high: 12000, bright: 2.2, drive: 2.4, fade: 0.055 }],
    rim: ['snare-rim', { semis: 0, grain: 0.18, hiss: 1200, rate: 22050, low: 110, high: 7000, bright: 0.7, drive: 1.8, fade: 0.17 }],
    ring: ['snare-ring', { semis: 5, grain: 0.1, hiss: 2000, rate: 22050, low: 300, high: 6500, bright: 0.4, drive: 1.6, fade: 0.22 }],
    fat: ['snare-fat', { semis: -1.5, grain: 0.9, hiss: 700, rate: 22050, low: 90, high: 5200, bright: 0.8, drive: 3, fade: 0.24 }],
    dirty: ['snare-old', { semis: 0, grain: 1.1, hiss: 500, rate: 9600, bits: 7, low: 120, high: 4200, bright: 1.2, drive: 4.5, fade: 0.16 }],
    dirty2: ['snare-old2', { semis: 10, grain: 0.7, hiss: 1500, rate: 12000, bits: 6, low: 300, high: 7500, bright: 1.6, drive: 4, fade: 0.09 }],
    clap: ['clap', { semis: 1, grain: 0.2, rate: 22050, low: 500, high: 8000, bright: 0.6, drive: 1.8, fade: 0.16 }],
    ghost1: ['ghost1', { semis: 3, grain: 0.45, rate: 22050, low: 220, high: 7500, bright: 1.2, drive: 1.6, fade: 0.09 }],
    ghost2: ['ghost2', { semis: 3, grain: 0.55, rate: 22050, low: 220, high: 7000, bright: 1.2, drive: 1.6, fade: 0.07 }],
    ghost3: ['ghost3', { semis: 5, grain: 0.4, rate: 22050, low: 240, high: 7500, bright: 1.2, drive: 1.6, fade: 0.08 }],
    // Hats keep their body and lose the glassy top.
    hat1: ['hat1', { semis: -2, rate: 26040, low: 700, high: 7200, drive: 2.2, fade: 0.05 }],
    hat2: ['hat2', { semis: -2.6, rate: 26040, low: 700, high: 7000, drive: 2.2, fade: 0.045 }],
    hat3: ['hat3', { semis: -1.5, rate: 26040, low: 700, high: 7400, drive: 2.4, fade: 0.06 }],
    hat4: ['hat4', { semis: -3, rate: 26040, low: 600, high: 6500, drive: 2, fade: 0.035 }],
    loose: ['loose', { semis: -3, rate: 26040, low: 600, high: 6800, drive: 2.6, fade: 0.13 }],
    loose2: ['loose2', { semis: -3.6, rate: 26040, low: 600, high: 6600, drive: 2.6, fade: 0.12 }],
    open: ['open', { semis: -2, rate: 26040, low: 600, high: 7000, drive: 2.4, fade: 0.24 }],
    crash: ['crash', { semis: -1, rate: 26040, low: 350, high: 7500, drive: 2, fade: 1.1 }],
    crash2: ['crash2', { semis: -2, rate: 26040, low: 350, high: 7000, drive: 2, fade: 0.9 }],
  };

  function sampled(raw, { semis = 0, grain = 0, rate = 26040, bits = 12, low = 100, high = 9500, hiss: above = 1600, bright = 0, drive = 1, fade = 0.2 }) {
    const x = raw.getChannelData(0);
    const speed = 2 ** (semis / 12);
    const n = Math.min(Math.floor(x.length / speed) - 1, Math.floor(fade * 3.2 * RATE));
    const y = new Float32Array(n);
    const coef = (f) => 1 - Math.exp((-2 * Math.PI * f) / RATE);
    const [topOf, hissOf] = [coef(1800), coef(above)];
    let [slow, follow, hiss] = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const at = i * speed, j = Math.floor(at);
      const v = x[j] + (x[j + 1] - x[j]) * (at - j);
      slow += (v - slow) * topOf;
      follow = Math.max(Math.abs(v), follow * Math.exp(-1 / (0.03 * RATE)));
      const w = vary(1);
      hiss += (w - hiss) * hissOf;
      y[i] = (v + (v - slow) * bright + (w - hiss) * follow * grain) * Math.exp(-((i / RATE / fade) ** 1.4) * 1.6);
    }
    let peak = 0;
    for (const v of y) peak = Math.max(peak, Math.abs(v));
    // Overload, then hold each value for a few samples and round it off: that is the grain.
    const levels = 2 ** (bits - 1);
    let [held, clock] = [0, 1];
    for (let i = 0; i < n; i++) {
      clock += rate / RATE;
      if (clock >= 1) { clock -= 1; held = Math.round((Math.tanh((y[i] / peak) * drive) / Math.tanh(drive)) * levels) / levels; }
      y[i] = held;
    }
    // Two gentle filters each way, then level.
    for (const [f, keepLow] of [[high, true], [high, true], [low, false], [low, false]]) {
      const k = coef(f);
      let z = 0;
      for (let i = 0; i < n; i++) { z += (y[i] - z) * k; y[i] = keepLow ? z : y[i] - z; }
    }
    peak = 0;
    for (const v of y) peak = Math.max(peak, Math.abs(v));
    const out = new AudioBuffer({ length: n, sampleRate: RATE });
    const d = out.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (y[i] / peak) * Math.min(1, (n - i) / 200);
    return out;
  }

  function hit(ctx, out, name, t, gain, { semis = 0, pan = 0, cut = 1, crisp = 0 } = {}) {
    const s = new AudioBufferSourceNode(ctx, { buffer: kit[name], playbackRate: 2 ** (semis / 12) });
    const g = new GainNode(ctx, { gain });
    let end = s.connect(g);
    if (crisp) end = end.connect(new BiquadFilterNode(ctx, { type: 'highshelf', frequency: 3000, gain: crisp }));
    end.connect(new StereoPannerNode(ctx, { pan })).connect(out);
    const stop = Math.max(0, t) + (kit[name].duration * cut) / s.playbackRate.value;
    g.gain.setValueAtTime(gain, stop - 0.02);
    g.gain.linearRampToValueAtTime(0, stop); // cut short without a click
    s.start(Math.max(0, t));
    s.stop(stop);
  }

  // One break recorded in one room: everything goes through the same drive, squash and top cut.
  function breakBus(ctx, { wet, top }) {
    const bus = new GainNode(ctx, { gain: 0.9 });
    const curve = new Float32Array(1025);
    for (let i = 0; i < curve.length; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 1.5) / Math.tanh(1.5); }
    const drive = new WaveShaperNode(ctx, { curve, oversample: '4x' });
    const low = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 38 });
    const box = new BiquadFilterNode(ctx, { type: 'peaking', frequency: 420, Q: 0.9, gain: -3.5 });
    const crack = new BiquadFilterNode(ctx, { type: 'peaking', frequency: 2600, Q: 0.7, gain: 2 });
    const roof = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: top });
    const squash = new DynamicsCompressorNode(ctx, { threshold: -20, ratio: 4, attack: 0.006, release: 0.08, knee: 8 });
    bus.connect(low).connect(box).connect(crack).connect(drive).connect(roof).connect(squash).connect(new GainNode(ctx, { gain: 0.8 })).connect(ctx.destination);
    const send = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 300 });
    roof.connect(send).connect(room(ctx, 0.9, wet));
    return bus;
  }

  // One row per bar, one character per sixteenth. Every two bars (eight beats) is a new variation.
  // K kick, S snare, G ghost snare, R loose hat, H closed hat, O open hat, C crash. Digits set how hard, 9 is full.
  // kit: the snare on the backbeat, then the ones that answer it, in turn.
  const AMEN = [
    // The original groove, as Gregory Coleman's pattern goes.
    { K: '9.8.......88....', S: '....9.......9...', G: '.......4.4.....4', R: '7.5.7.5.7.5.7.5.', kit: 'crack' },
    { K: '9.8.......88....', S: '....9.......9...', G: '.......4.5.....5', R: '7.5.7.5.7.5.7.5.', kit: 'crack2 tight' },
    // Pushed: a dragging kick and an answering snare.
    { K: '9..8......8.7...', S: '....9.......9.6.', G: '.......5.4.4....', R: '7.5.7.5.7.5.7.5.', kit: 'rim tight' },
    { K: '9.8.......88....', S: '....9..6....9...', G: '.........5.4..45', R: '7.5.7.5.7.5.7.5.', kit: 'rim dirty2' },
    // The original's second half, where the last snare lands late and the crash follows.
    { K: '9.8.......8.....', S: '....9.........9.', G: '.......4.4..4...', R: '7.5.7.5.7.5.7.5.', kit: 'dirty crack' },
    { K: '..98......8.....', S: '......9.......9.', G: '.4.......5..4...', R: '7.5.7.5.7.......', C: '..........7.....', kit: 'dirty ring' },
    // Chopped, then rolling into the top.
    { K: '9.....8...8.....', S: '....9...7.....8.', G: '..4....4.5.4....', R: '7.5.7.5.7.5.7.5.', kit: 'crack2 dirty2 tight' },
    { K: '9.8.............', S: '....9..7..7.6789', G: '.........4.4....', R: '7.5.7.5.7.......', up: true, kit: 'rim tight dirty2 ring crack' },
  ];
  const STEPPER = [
    { K: '9.........9.....', S: '....9.......9...', G: '.......3.......4', H: '7.5.6.5.7.5.6.5.', kit: 'fat' },
    { K: '9.........9.....', S: '....9.......9...', G: '.......3.4......', H: '7.5.6.5.7.5.6...', O: '..............6.', kit: 'fat tight' },
    { K: '9..7......9.....', S: '....9.......9...', G: '......4..4.....4', H: '7.557.5.7.557.5.', kit: 'dirty' },
    { K: '9.....7...9.....', S: '....9.......9..5', G: '.......4.4......', H: '7.557.5.7.557...', O: '..............6.', kit: 'dirty ring' },
    { K: '9.........9.8...', S: '....9.......9...', G: '.......4.4....4.', R: '7...6...7...6...', H: '..5...5...5...5.', kit: 'fat clap' },
    { K: '9.8.......9.....', S: '....9.......9...', G: '.......4.4.4...4', R: '7...6...7...6...', H: '..5...5...5...5.', kit: 'rim tight' },
    { K: '9.........98....', S: '....9..5....9...', G: '.........4....4.', R: '7...6...7...6...', H: '..5...5...5...5.', kit: 'crack dirty2' },
    { K: '9.........8.....', S: '....9.....7.7.88', G: '.......4........', H: '7.5.6.5.7.......', up: true, kit: 'fat tight dirty2 ring crack' },
  ];
  const HALF = [
    { K: '8...............', S: '........7.......', G: '..............2.', H: '..4...4...4...4.', kit: 'fat' },
    { K: '8..........6....', S: '........7.......', G: '......2.........', H: '..4...4...4...4.', kit: 'fat' },
    { K: '8.....6.........', S: '........7.......', G: '.............2.2', H: '4.4...4.4.4...4.', kit: 'dirty' },
    { K: '8..........6....', S: '........7.......', G: '......2...2.....', H: '4.4...4.4.4...4.', kit: 'rim' },
    { K: '8...............', S: '........7.......', G: '..............2.', R: '5.......5.......', H: '..4...4...4...4.', kit: 'fat' },
    { K: '8..........6....', S: '........7.......', G: '.....2..........', R: '5.......5.......', H: '..4...4...4...4.', kit: 'ring' },
    { K: '8.....6.........', S: '........7.......', G: '.............2..', R: '5...3...5...3...', H: '..4...4...4...4.', kit: 'dirty' },
    { K: '8..........6....', S: '........7.....3.', G: '..........2..2..', H: '4.4...4.4.4.....', O: '..............3.', kit: 'fat tight' },
  ];

  const drums = (bars, bus, semis) => ({
    setup: (ctx) => breakBus(ctx, bus),
    notes(ctx, out, t0) {
      let answer = 0;
      bars.forEach((bar, b) => {
        for (let s = 0; s < 16; s++) {
          const t = t0 + b * BAR + s * STEP + (s % 2 ? STEP * 0.1 : 0) + rnd() * 0.002;
          const v = (row) => { const c = (bar[row] || '')[s]; return c && c !== '.' ? (Number(c) / 9) ** 1.6 * (1 + vary(0.06)) : 0; };
          const [K, S, G, R, H, O, C] = 'KSGRHOC'.split('').map(v);
          const bend = bar.up && s > 6 ? (s - 6) * 0.35 : 0; // the last fill climbs, the way a sampler pitches a break up
          if (K) {
            hit(ctx, out, 'kick', t, K * 0.6, { semis: semis + 2, cut: 0.5, crisp: 8 });
            const o = new OscillatorNode(ctx); // a little weight under the recording
            const g = new GainNode(ctx, { gain: 0 });
            o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(52, t + 0.05);
            g.gain.setValueAtTime(K * 0.55, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
            o.connect(g).connect(out); o.start(t); o.stop(t + 0.17);
          }
          if (S) {
            // The backbeat keeps one voice for the bar. Everything around it changes drum.
            const names = bar.kit.split(' ');
            const back = bars === HALF ? s === 8 : s === 4 || s === 12;
            const name = back || names.length === 1 ? names[0] : names[1 + (answer++ % (names.length - 1))];
            hit(ctx, out, name, t, S * 0.62, { semis: semis + bend + vary(0.25), pan: back ? 0.03 : vary(0.18) });
            if (back && name === 'fat') hit(ctx, out, 'clap', t + 0.004, S * 0.16, { pan: -0.12 });
          }
          if (G) hit(ctx, out, ['ghost1', 'ghost2', 'ghost3'][Math.floor(rnd() * 3)], t, G * 0.42, { semis: semis + vary(0.6), pan: 0.08 });
          // The off-beats lean back a little, so the hats swing instead of ticking.
          if (R) hit(ctx, out, s % 4 ? 'loose2' : 'loose', t + (s % 4 ? 0.004 : 0), R * 0.23, { semis: vary(0.5), pan: 0.16 });
          if (H) hit(ctx, out, `hat${1 + Math.floor(rnd() * 4)}`, t + (s % 4 ? 0.003 : 0), H * 0.27 * (1 + vary(0.15)), { semis: vary(0.6), pan: -0.14 });
          if (O) hit(ctx, out, 'open', t, O * 0.26, { pan: -0.14 });
          if (C) hit(ctx, out, 'crash', t, C * 0.32, { pan: 0.14 });
        }
      });
    },
  });

  // --- Harmony -----------------------------------------------------------------------------------

  const CHORDS = [
    { root: 38, notes: [50, 57, 60, 64, 65] }, // D minor 9
    { root: 34, notes: [50, 53, 57, 60, 65] }, // B flat major 9
    { root: 31, notes: [46, 53, 57, 58, 62] }, // G minor 9
    { root: 33, notes: [52, 55, 60, 62, 67] }, // A minor 7 with a D on top
  ];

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

  const pad = {
    setup(ctx) {
      const bus = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1900, Q: 0.3 });
      const slow = new OscillatorNode(ctx, { frequency: 1 / LOOP });
      slow.connect(new GainNode(ctx, { gain: 700 })).connect(bus.frequency); slow.start();
      bus.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 110 })).connect(new GainNode(ctx, { gain: 0.6 })).connect(ctx.destination);
      bus.connect(room(ctx, 4, 0.5, 5000));
      // The home note holds under everything, as a tanpura does.
      for (const [m, level] of [[38, 0.05], [45, 0.035], [50, 0.04]]) {
        const o = new OscillatorNode(ctx, { frequency: Math.round(hz(m) * LOOP) / LOOP });
        o.connect(new GainNode(ctx, { gain: level })).connect(ctx.destination); o.start();
      }
      return bus;
    },
    notes(ctx, bus, t0) {
      CHORDS.forEach((c, i) => c.notes.forEach((m, n) => {
        for (const d of [-9, 0, 8]) {
          tone(ctx, bus, { type: d ? 'sawtooth' : 'triangle', f: hz(m), detune: d + vary(2), t: t0 + i * 2 * BAR, attack: 0.9, hold: 2 * BAR - 1, release: 1.6, level: d ? 0.026 : 0.06, pan: Math.sign(d) * (0.3 + n * 0.12) });
        }
        // Breath on top, so there is something to lose when the music closes down.
        tone(ctx, bus, { f: hz(m + 24), t: t0 + i * 2 * BAR + 0.25 * n, attack: 1.4, hold: 0.2, release: 1.2, level: 0.012, pan: n % 2 ? 0.7 : -0.7 });
      }));
    },
  };

  // Rows of [step, length in steps, note offset].
  const ROLL = [[0, 5, 0], [6, 3, 0], [10, 4, 0], [14, 2, 12]];
  const LONG = [[0, 11, 0], [12, 4, -2]];
  const bass = (riff, bars) => ({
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
        const root = CHORDS[b >> 1].root + (CHORDS[b >> 1].root < 34 ? 12 : 0);
        for (const [s, len, up] of riff) {
          const t = t0 + b * BAR + s * STEP;
          const f = hz(root + up);
          tone(ctx, sub, { f, t, attack: 0.012, hold: len * STEP - 0.052, release: 0.04, level: 0.3 });
          for (const d of [-14, 13]) tone(ctx, grit, { type: 'sawtooth', f, detune: d, t, attack: 0.012, hold: len * STEP - 0.052, release: 0.04, level: 0.22 });
        }
        // Make room for each kick.
        [...bars[b].K].forEach((c, s) => {
          if (c === '.') return;
          const t = t0 + b * BAR + s * STEP;
          duck.gain.setTargetAtTime(0.35, t, 0.006);
          duck.gain.setTargetAtTime(1, t + 0.05, 0.05);
        });
      }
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
  // [bar, step, note]. The first opens the session and closes it. The second is its answer.
  const TUNE = [[0, 0, 74], [0, 6, 77], [1, 4, 76], [2, 0, 72], [3, 8, 69], [4, 0, 70], [4, 6, 74], [5, 4, 77], [6, 0, 76], [7, 0, 72], [7, 8, 69]];
  const REPLY = [[0, 8, 69], [1, 0, 74], [1, 10, 72], [2, 6, 65], [3, 0, 69], [4, 8, 74], [5, 2, 70], [5, 12, 69], [6, 6, 67], [7, 4, 64], [7, 10, 72]];
  const melody = (tune) => ({
    setup: bellBus,
    notes(ctx, bus, t0) { for (const [b, s, m] of tune) bell(ctx, bus, t0 + b * BAR + s * STEP, m, 0.13); },
  });

  // --- Weather -----------------------------------------------------------------------------------

  // Rain is separate drops with space between them. Pink noise is one even sheet. They must not be confused.
  const RAIN_SECONDS = 24;
  const rain = {
    setup(ctx) {
      const b = ctx.createBuffer(2, RAIN_SECONDS * RATE, RATE);
      const [L, R] = [b.getChannelData(0), b.getChannelData(1)];
      const n = L.length;
      const put = (i, x, pan) => { L[i % n] += x * (1 - pan) * 0.5; R[i % n] += x * (1 + pan) * 0.5; };
      // Patter: a click of noise ringing briefly at its own pitch.
      for (let k = 0; k < RAIN_SECONDS * 70; k++) {
        const at = Math.floor(rnd() * n), pan = vary(0.9), len = RATE * (0.01 + rnd() * 0.02);
        const w = (2 * Math.PI * (900 + rnd() ** 2 * 5200)) / RATE, r = 0.97, gain = 0.02 + rnd() ** 2 * 0.05;
        let y1 = 0, y2 = 0;
        for (let i = 0; i < len; i++) {
          const y = vary(1) * Math.exp((-6 * i) / len) + 2 * r * Math.cos(w) * y1 - r * r * y2;
          y2 = y1; y1 = y;
          put(at + i, y * gain * (1 - i / len), pan);
        }
      }
      // Fat drops into water: a short tone that slides up as the bubble closes.
      for (let k = 0; k < RAIN_SECONDS * 2; k++) {
        const at = Math.floor(rnd() * n), pan = vary(0.8), f = 500 + rnd() * 1300, gain = 0.04 + rnd() * 0.08, len = RATE * 0.09;
        let phase = 0;
        for (let i = 0; i < len; i++) {
          phase += (2 * Math.PI * f * 1.7 ** Math.min(1, i / (RATE * 0.07))) / RATE;
          put(at + i, Math.sin(phase) * gain * Math.min(1, i / 180) * Math.exp((-5 * i) / len) * (1 - i / len), pan);
        }
      }
      // Round off the loudest drops, so none of them makes anyone jump.
      const level = Math.sqrt(L.reduce((a, x) => a + x * x, 0) / n) * 5;
      for (const d of [L, R]) for (let i = 0; i < n; i++) d[i] = level * Math.tanh(d[i] / level);
      const src = new AudioBufferSourceNode(ctx, { buffer: b, loop: true });
      src.connect(ctx.destination);
      src.connect(room(ctx, 1.6, 0.35, 5000));
      src.start();
      return null;
    },
    notes() {},
  };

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

  window.makeMusic = async (files) => {
    await loadKit(files);
    const jobs = {
      'drums-a': () => loop(drums(AMEN, { wet: 0.3, top: 10500 }, 2.5)),
      'drums-b': () => loop(drums(STEPPER, { wet: 0.22, top: 11500 }, 1)),
      half: () => loop(drums(HALF, { wet: 0.6, top: 7500 }, -1)),
      'bass-a': () => loop(bass(ROLL, AMEN)),
      'bass-b': () => loop(bass(LONG, STEPPER)),
      pad: () => loop(pad),
      'melody-a': () => loop(melody(TUNE)),
      'melody-b': () => loop(melody(REPLY)),
      rain: () => loop(rain, RAIN_SECONDS),
      pink: () => loop(pink, 12),
      'hit-crash': () => once(3, (ctx) => hit(ctx, breakBus(ctx, { wet: 0.5, top: 9000 }), 'crash2', 0, 0.6)),
      'hit-home': () => once(5, (ctx) => { const b = bellBus(ctx); [62, 69, 74, 81].forEach((m, i) => bell(ctx, b, i * 0.018, m, 0.12)); }),
    };
    return Object.entries(jobs);
  };
})();
