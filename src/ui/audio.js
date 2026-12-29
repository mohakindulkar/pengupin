'use strict';
// Every sound is synthesised here at launch, so there are no samples to license.
// All stems share one tempo, one key centre (D) and one loop length, so any mix of them fits.
(() => {
  const BPM = 170;
  const STEP = 60 / BPM / 4;
  const BAR = STEP * 16;
  const BARS = 8;
  const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

  // Seeded, so the music is the same at every launch.
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  function noiseBuffer(ctx, seconds) {
    const b = ctx.createBuffer(1, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;
    return b;
  }

  function reverb(ctx, seconds, level) {
    const b = ctx.createBuffer(2, seconds * ctx.sampleRate, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = (rnd() * 2 - 1) * (1 - i / d.length) ** 3;
    }
    const v = new ConvolverNode(ctx, { buffer: b });
    const g = new GainNode(ctx, { gain: level });
    v.connect(g).connect(ctx.destination);
    return v;
  }

  // Renders two passes and keeps the second, so tails from the end carry over into the start of the loop.
  async function loop(rate, play) {
    const len = Math.round(BARS * BAR * rate);
    const ctx = new OfflineAudioContext(2, len * 2, rate);
    for (let pass = 0; pass < 2; pass++) play(ctx, pass * BARS * BAR, pass);
    const full = await ctx.startRendering();
    const out = new AudioBuffer({ numberOfChannels: 2, length: len, sampleRate: rate });
    for (let c = 0; c < 2; c++) out.copyToChannel(full.getChannelData(c).subarray(len), c);
    return out;
  }

  function hit(ctx, out, t, { noise, type = 'highpass', freq, q = 0.7, decay, gain, pan = 0 }) {
    const s = new AudioBufferSourceNode(ctx, { buffer: noise });
    const f = new BiquadFilterNode(ctx, { type, frequency: freq, Q: q });
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    s.connect(f).connect(g).connect(new StereoPannerNode(ctx, { pan })).connect(out);
    s.start(t, rnd() * 0.5, decay + 0.02);
  }

  function kick(ctx, out, t, gain) {
    const o = new OscillatorNode(ctx);
    const g = new GainNode(ctx, { gain: 0 });
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(50, t + 0.07);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + 0.3);
  }

  function snare(ctx, out, t, gain, noise) {
    const o = new OscillatorNode(ctx, { type: 'triangle', frequency: 200 });
    const g = new GainNode(ctx, { gain: 0 });
    o.frequency.setValueAtTime(230, t);
    o.frequency.exponentialRampToValueAtTime(170, t + 0.05);
    g.gain.setValueAtTime(gain * 0.6, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + 0.12);
    hit(ctx, out, t, { noise, type: 'bandpass', freq: 2100, q: 0.5, decay: 0.05 + 0.12 * gain, gain: gain * 0.9 });
  }

  // Two buses: one dry, one into a room, for the "atmospheric" part of atmospheric drum and bass.
  function drumBus(ctx, wet) {
    const bus = new GainNode(ctx);
    const soft = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 9000 });
    const comp = new DynamicsCompressorNode(ctx, { threshold: -16, ratio: 3, attack: 0.004, release: 0.09 });
    bus.connect(soft).connect(comp).connect(ctx.destination);
    const send = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 400 });
    soft.connect(send).connect(reverb(ctx, 1.4, wet));
    return bus;
  }

  const BREAKS = [
    { k: [0, 2, 10, 11], s: [4, 12], g: [7, 9, 15] },
    { k: [0, 2, 10], s: [4, 14], g: [7, 9, 12] },
    { k: [0, 2, 10, 11], s: [4, 12], g: [7, 9, 15] },
    { k: [0, 10], s: [4, 12, 14], g: [6, 7, 9, 15] },
  ];

  const makeFull = (rate) => {
    let bus, noise;
    return loop(rate, (ctx, t0, pass) => {
      if (!pass) { bus = drumBus(ctx, 0.22); noise = noiseBuffer(ctx, 1); }
      for (let b = 0; b < BARS; b++) {
        const p = BREAKS[b % 4];
        const at = (s) => t0 + b * BAR + s * STEP + (s % 2 ? STEP * 0.12 : 0);
        p.k.forEach((s, i) => kick(ctx, bus, at(s), i ? 0.7 : 0.95));
        p.s.forEach((s) => snare(ctx, bus, at(s), 0.72, noise));
        p.g.forEach((s) => snare(ctx, bus, at(s), 0.13 + rnd() * 0.08, noise));
        for (let s = 0; s < 16; s++) {
          if (s % 2 && rnd() > 0.35) continue;
          hit(ctx, bus, at(s), { noise, freq: 7000, decay: s % 4 === 2 ? 0.09 : 0.04, gain: (s % 4 ? 0.12 : 0.18) + rnd() * 0.05, pan: 0.2 });
        }
      }
    });
  };

  const makeHalf = (rate) => {
    let bus, noise;
    return loop(rate, (ctx, t0, pass) => {
      if (!pass) { bus = drumBus(ctx, 0.3); noise = noiseBuffer(ctx, 1); }
      for (let b = 0; b < BARS; b++) {
        const at = (s) => t0 + b * BAR + s * STEP;
        kick(ctx, bus, at(0), 0.8);
        if (b % 2) kick(ctx, bus, at(11), 0.5);
        snare(ctx, bus, at(8), 0.45, noise);
        for (const s of [2, 4, 6, 10, 12, 14]) hit(ctx, bus, at(s), { noise, freq: 6000, decay: 0.05, gain: 0.07 + rnd() * 0.04, pan: -0.2 });
      }
    });
  };

  const CHORDS = [
    { root: 38, notes: [50, 53, 57, 60, 64] }, // D minor 9
    { root: 34, notes: [50, 53, 57, 58, 62] }, // B flat major 7
    { root: 31, notes: [50, 53, 55, 58, 62] }, // G minor 7
    { root: 33, notes: [52, 55, 57, 60, 62] }, // A minor 7 with a D on top
  ];

  const makePad = (rate) => {
    let bus;
    return loop(rate, (ctx, t0, pass) => {
      const span = BARS * BAR;
      if (!pass) {
        bus = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 850, Q: 0.4 });
        bus.connect(new GainNode(ctx, { gain: 0.95 })).connect(ctx.destination);
        bus.connect(reverb(ctx, 3, 0.35));
        // The drone holds the home note under everything, as a tanpura does. Whole cycles only, so it loops cleanly.
        for (const [m, level] of [[38, 0.07], [45, 0.045], [50, 0.05]]) {
          const f = Math.round(hz(m) * span) / span;
          const o = new OscillatorNode(ctx, { frequency: f });
          const g = new GainNode(ctx, { gain: level });
          const lfo = new OscillatorNode(ctx, { frequency: 3 / span });
          lfo.connect(new GainNode(ctx, { gain: level * 0.4 })).connect(g.gain);
          o.connect(g).connect(ctx.destination);
          o.start(); lfo.start();
        }
      }
      CHORDS.forEach((c, i) => {
        const t = t0 + i * 2 * BAR;
        c.notes.forEach((m, n) => {
          for (const cents of [-7, 6]) {
            const o = new OscillatorNode(ctx, { type: 'sawtooth', frequency: hz(m), detune: cents });
            const g = new GainNode(ctx, { gain: 0 });
            g.gain.setValueAtTime(0, t);
            g.gain.linearRampToValueAtTime(0.045, t + 1.1);
            g.gain.setValueAtTime(0.045, t + 2 * BAR - 0.3);
            g.gain.linearRampToValueAtTime(0, t + 2 * BAR + 1);
            o.connect(g).connect(new StereoPannerNode(ctx, { pan: (n - 2) * 0.25 * Math.sign(cents) })).connect(bus);
            o.start(t); o.stop(t + 2 * BAR + 1.1);
          }
        });
      });
    });
  };

  const makeBass = (rate) => {
    let bus;
    return loop(rate, (ctx, t0, pass) => {
      if (!pass) {
        bus = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 320, Q: 1.5 });
        bus.connect(ctx.destination);
      }
      for (let b = 0; b < BARS; b++) {
        const f = hz(CHORDS[b >> 1].root + (CHORDS[b >> 1].root < 34 ? 12 : 0));
        for (const [s, len] of [[0, 7], [10, 4]]) {
          const t = t0 + b * BAR + s * STEP;
          const end = t + len * STEP;
          for (const [type, detune, level] of [['sine', 0, 0.26], ['sawtooth', -9, 0.07], ['sawtooth', 9, 0.07]]) {
            const o = new OscillatorNode(ctx, { type, frequency: f, detune });
            const g = new GainNode(ctx, { gain: 0 });
            g.gain.setValueAtTime(0, t);
            g.gain.linearRampToValueAtTime(level, t + 0.02);
            g.gain.setValueAtTime(level, end - 0.05);
            g.gain.linearRampToValueAtTime(0, end);
            o.connect(g).connect(bus);
            o.start(t); o.stop(end + 0.01);
          }
        }
      }
    });
  };

  // Starts on the home note at the first beat. It opens the session, and comes back to close it.
  const TUNE = [[0, 0, 74], [0, 6, 77], [1, 4, 76], [2, 0, 72], [3, 8, 69], [4, 0, 70], [4, 6, 74], [5, 4, 77], [6, 0, 76], [7, 0, 72], [7, 8, 69]];

  const makeMelody = (rate) => {
    let bus;
    return loop(rate, (ctx, t0, pass) => {
      if (!pass) {
        bus = new GainNode(ctx);
        const echo = new DelayNode(ctx, { delayTime: STEP * 6, maxDelayTime: 2 });
        const back = new GainNode(ctx, { gain: 0.38 });
        bus.connect(ctx.destination);
        bus.connect(echo).connect(back).connect(echo);
        back.connect(ctx.destination);
        bus.connect(reverb(ctx, 3, 0.4));
      }
      for (const [b, s, m] of TUNE) {
        const t = t0 + b * BAR + s * STEP;
        const mod = new OscillatorNode(ctx, { frequency: hz(m) * 2 });
        const depth = new GainNode(ctx, { gain: 0 });
        depth.gain.setValueAtTime(hz(m) * 1.3, t);
        depth.gain.exponentialRampToValueAtTime(1, t + 0.5);
        const o = new OscillatorNode(ctx, { frequency: hz(m) });
        const g = new GainNode(ctx, { gain: 0 });
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.16, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
        mod.connect(depth).connect(o.frequency);
        o.connect(g).connect(bus);
        for (const n of [o, mod]) { n.start(t); n.stop(t + 1.9); }
      }
    });
  };

  // Pink noise (Paul Kellet's filter), with the end faded over the start so the loop has no click.
  function pinkNoise(rate, seconds, level) {
    const len = Math.round(seconds * rate);
    const fade = rate;
    const out = new AudioBuffer({ numberOfChannels: 2, length: len, sampleRate: rate });
    for (let c = 0; c < 2; c++) {
      const b = [0, 0, 0, 0, 0, 0, 0];
      const raw = new Float32Array(len + fade);
      for (let i = 0; i < raw.length; i++) {
        const w = rnd() * 2 - 1;
        b[0] = 0.99886 * b[0] + w * 0.0555179; b[1] = 0.99332 * b[1] + w * 0.0750759;
        b[2] = 0.969 * b[2] + w * 0.153852; b[3] = 0.8665 * b[3] + w * 0.3104856;
        b[4] = 0.55 * b[4] + w * 0.5329522; b[5] = -0.7616 * b[5] - w * 0.016898;
        raw[i] = (b[0] + b[1] + b[2] + b[3] + b[4] + b[5] + b[6] + w * 0.5362) * level;
        b[6] = w * 0.115926;
      }
      const d = out.getChannelData(c);
      for (let i = 0; i < len; i++) {
        const k = i < fade ? i / fade : 1;
        d[i] = raw[i] * Math.sqrt(k) + (i < fade ? raw[len + i] * Math.sqrt(1 - k) : 0);
      }
    }
    return out;
  }

  const makeRain = async (rate) => {
    const bed = pinkNoise(rate, BARS * BAR, 0.05);
    let bus, noise;
    return loop(rate, (ctx, t0, pass) => {
      if (!pass) {
        const src = new AudioBufferSourceNode(ctx, { buffer: bed, loop: true });
        const hp = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 500 });
        src.connect(hp).connect(ctx.destination);
        src.start();
        bus = new GainNode(ctx);
        bus.connect(ctx.destination);
        bus.connect(reverb(ctx, 1, 0.3));
        noise = noiseBuffer(ctx, 1);
      }
      seed = 99; // the same drops in both passes
      for (let i = 0; i < 260; i++) {
        hit(ctx, bus, t0 + rnd() * (BARS * BAR - 0.1), { noise, type: 'bandpass', freq: 1800 + rnd() * 4500, q: 9, decay: 0.012 + rnd() * 0.03, gain: 0.08 + rnd() * 0.22, pan: rnd() * 1.6 - 0.8 });
      }
    });
  };

  const makeCrash = async (rate) => {
    const ctx = new OfflineAudioContext(2, rate * 2, rate);
    const noise = noiseBuffer(ctx, 2);
    hit(ctx, ctx.destination, 0, { noise, freq: 4500, decay: 1.7, gain: 0.16 });
    kick(ctx, ctx.destination, 0, 0.5);
    return ctx.startRendering();
  };

  class Engine {
    constructor() {
      this.ctx = new AudioContext({ latencyHint: 'playback' });
      this.master = new GainNode(this.ctx, { gain: 0 });
      const limiter = new DynamicsCompressorNode(this.ctx, { threshold: -6, knee: 4, ratio: 12, attack: 0.003, release: 0.2 });
      this.master.connect(limiter).connect(this.ctx.destination);
      this.layers = {};
      this.playing = false;
      this.wasThin = false;
      this.last = '';
      this.ready = this.load();
    }

    async load() {
      const r = this.ctx.sampleRate;
      const names = ['pad', 'melody', 'bass', 'half', 'full', 'rain'];
      const made = await Promise.all([makePad, makeMelody, makeBass, makeHalf, makeFull, makeRain].map((f) => f(r)));
      this.buffers = Object.fromEntries(names.map((n, i) => [n, made[i]]));
      this.buffers.pink = pinkNoise(r, BARS * BAR, 0.06);
      this.crash = await makeCrash(r);
    }

    /** Starts every layer together, silent, at bar one. */
    begin() {
      this.end();
      this.t0 = this.ctx.currentTime + 0.1;
      for (const [name, buffer] of Object.entries(this.buffers)) {
        const src = new AudioBufferSourceNode(this.ctx, { buffer, loop: true });
        const gain = new GainNode(this.ctx, { gain: 0 });
        src.connect(gain).connect(this.master);
        src.start(this.t0);
        this.layers[name] = { src, gain };
      }
      this.playing = true;
      this.last = '';
      this.wasThin = false;
      this.ctx.resume();
      this.fade(0.8, 1.5);
    }

    end() {
      for (const { src } of Object.values(this.layers)) src.stop();
      this.layers = {};
      this.playing = false;
    }

    fade(level, seconds) {
      const g = this.master.gain;
      g.cancelScheduledValues(this.ctx.currentTime);
      g.setTargetAtTime(level, this.ctx.currentTime, seconds / 3);
    }

    nextBar() {
      const now = this.ctx.currentTime + 0.05;
      return this.t0 + Math.max(0, Math.ceil((now - this.t0) / BAR)) * BAR;
    }

    /** @param mix from mixAt()  @param texture 'rain' | 'pink' | 'none'  @param thin true while drifted */
    apply(mix, texture, thin) {
      if (!this.playing) return;
      const key = JSON.stringify([mix, texture, thin]);
      if (key === this.last) return; // called every second; only a real change moves anything
      this.last = key;
      const { texture: bed, ...levels } = mix;
      levels.rain = texture === 'rain' ? bed : 0;
      levels.pink = texture === 'pink' ? bed : 0;

      const bar = this.nextBar();
      const comeback = this.wasThin && !thin;
      for (const [name, level] of Object.entries(levels)) {
        const g = this.layers[name].gain.gain;
        const drums = name === 'half' || name === 'full' || name === 'bass';
        g.cancelScheduledValues(this.ctx.currentTime);
        if (drums && comeback) g.setValueAtTime(level, bar); // the drop: all at once, on the first beat
        else if (drums && !thin) g.setTargetAtTime(level, bar, 0.02); // the beat only ever changes on a bar line
        else g.setTargetAtTime(level, this.ctx.currentTime, 0.9);
      }
      if (comeback && levels.half + levels.full > 0) {
        const s = new AudioBufferSourceNode(this.ctx, { buffer: this.crash });
        s.connect(this.master);
        s.start(bar);
      }
      this.wasThin = thin;
    }
  }

  window.SamAudio = { Engine, BAR, makers: { makePad, makeMelody, makeBass, makeHalf, makeFull, makeRain, makeCrash } };
})();
