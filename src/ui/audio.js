'use strict';
// Plays the files in src/music. arrange.js says what each bar holds, and every musical change lands on a bar line.
// The files are 170 BPM with 0.05 s of extra sound at each end. Loops are eight bars long.
(() => {
  const BAR = (60 / 170) * 4;
  const EDGE = 0.05;
  const AHEAD = 0.3; // seconds a bar is set up before it starts
  const CUT = 0.004; // seconds to swap one beat for another without a click
  const TONE = { closed: 260, open: 9000 };
  const ALWAYS = /^(hit-|rain|pink)/; // short, or in use all the time

  class Engine {
    // `files` holds each sound by name: its bytes, or a function that reads them.
    // The files' own rate, so nothing is resampled and the loops stay exact.
    constructor(files, ctx = new AudioContext({ latencyHint: 'playback', sampleRate: 44100 }), random = Math.random) {
      this.ctx = ctx;
      this.random = random;
      this.master = new GainNode(ctx, { gain: 0 });
      const limiter = new DynamicsCompressorNode(ctx, { threshold: -5, knee: 3, ratio: 14, attack: 0.003, release: 0.15 });
      // The listener's own volume comes last, so turning it down changes nothing else and the sphere still moves.
      this.volume = new GainNode(ctx);
      this.master.connect(limiter).connect(this.volume).connect(ctx.destination);
      this.tone = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: TONE.open, Q: 0.5 });
      this.meter = new AnalyserNode(ctx, { fftSize: 1024, smoothingTimeConstant: 0 });
      this.samples = new Float32Array(1024);
      this.tones = new Float32Array(512);
      // The sphere follows the drums, or all of the music when there are none. The delay matches how late the
      // sound comes out, which can be a lot over Bluetooth.
      this.late = new DelayNode(ctx, { maxDelayTime: 1 });
      this.beats = new GainNode(ctx);
      this.calm = new GainNode(ctx, { gain: 0 });
      this.beats.connect(this.late);
      this.calm.connect(this.late);
      this.late.connect(this.meter);
      this.music = new GainNode(ctx);
      this.music.connect(this.master);
      this.music.connect(this.calm);
      this.tone.connect(this.music);
      // How loud each part is. What it plays comes and goes underneath.
      this.parts = {};
      for (const name of ['pad', 'melody', 'bass', 'drums', 'rain', 'pink']) {
        this.parts[name] = new GainNode(ctx, { gain: 0 });
        this.parts[name].connect(name === 'pad' ? this.tone : name === 'rain' || name === 'pink' ? this.master : this.music);
      }
      this.parts.drums.connect(this.beats);
      this.buffers = new Map(); // decoded, or on its way
      this.voices = {};
      this.playing = false;
      this.ready = Promise.resolve(files).then((f) => {
        this.files = f;
        return Promise.all([...Object.keys(f).filter((n) => ALWAYS.test(n)).map((n) => this.load(n)), this.prepare()]);
      });
    }

    /** Opens a file, once. Resolves to its sound. */
    load(name) {
      if (!this.buffers.has(name)) {
        const entry = { buffer: null };
        const file = this.files[name];
        entry.done = Promise.resolve(typeof file === 'function' ? file() : file).then((b) => this.ctx.decodeAudioData(new Uint8Array(b).buffer)).then((b) => { entry.buffer = b; return b; });
        this.buffers.set(name, entry);
      }
      return this.buffers.get(name).done;
    }

    /** Opens what the next bars could need and lets go of the rest, so only a few minutes of sound are ever in memory. */
    async stock() {
      const names = new Set(this.arranger.soon());
      for (const v of Object.values(this.voices)) if (v) names.add(v.name);
      for (const n of this.buffers.keys()) if (!names.has(n) && !ALWAYS.test(n)) this.buffers.delete(n);
      await Promise.all([...names].map((n) => this.load(n)));
    }

    prepare() {
      this.arranger = new SamArrange.Arranger(this.random);
      return this.stock();
    }

    /** Starts with one bar that leads in, silent until the first apply(). Bar 0 is at t0. */
    begin() {
      this.end();
      this.t0 = this.ctx.currentTime + 0.4 + BAR;
      this.bar = -1;
      this.playing = true;
      this.want = null;
      this.wanted = {};
      this.played = []; // the last few beats and fills, for the tests
      this.last = '';
      this.away = false;
      this.back = false;
      this.welcome = 0;
      for (const p of Object.values(this.parts)) { p.gain.cancelScheduledValues(0); p.gain.value = 0; }
      for (const name of ['rain', 'pink']) this.play(name, name, 0, this.ctx.currentTime + 0.1, 1);
      this.timer = setInterval(() => this.plan(), 100);
      this.ctx.resume();
      this.fade(0.9, 1.5);
    }

    end() {
      clearInterval(this.timer);
      for (const v of Object.values(this.voices)) if (v) v.src.stop();
      this.voices = {};
      if (this.playing) this.prepare();
      this.playing = false;
    }

    fade(level, seconds, at = this.ctx.currentTime) {
      const g = this.master.gain;
      g.cancelScheduledValues(this.ctx.currentTime);
      g.setTargetAtTime(level, at, seconds / 3);
    }

    /** @param level 0 to 1 on the slider. Ears hear loudness by ratio, so it is squared. */
    setVolume(level) { this.volume.gain.setTargetAtTime(level ** 2, this.ctx.currentTime, 0.03); }

    /** Brings the music to rest on the count and lets it ring. Returns how many seconds that takes. */
    land() {
      if (!this.playing) return 0;
      const at = this.t0 + this.arranger.land(this.bar) * BAR;
      this.fade(0, 4.5, at + 0.2);
      return at + 5 - this.ctx.currentTime;
    }

    /** Sets up every bar that is about to start. */
    plan() {
      if (!this.playing || !this.want) return;
      while (this.t0 + this.bar * BAR < this.ctx.currentTime + AHEAD) this.setUp(this.bar++);
    }

    setUp(bar) {
      const { mix, away, quarter, stage } = this.want;
      const at = Math.max(this.ctx.currentTime + 0.01, this.t0 + bar * BAR);
      const { up, pad, melody, bass, drums, hold, hits } = this.arranger.step(bar, { quarter, stage, away });
      this.up = up;
      this.stock();

      this.play('pad', pad, 0, at, CUT, 0.5); // a new chord lands on the one, while the last one rings out
      this.play('melody', melody, 0, at, CUT, 0.03); // the first note falls on the line, so it cannot fade in
      this.play('bass', bass, 0, at, 0.012);
      if (drums) this.play('drums', drums.name, drums.origin, at, CUT);
      else this.stop('drums', at, CUT);
      const rest = this.arranger.last !== null && bar >= this.arranger.last;
      if (!away) {
        this.parts.drums.gain.setTargetAtTime(mix.half + mix.full, at - 0.01, 0.003);
        this.parts.bass.gain.setTargetAtTime(hold || rest ? 0 : mix.bass, at - 0.01, 0.004);
      }

      if (this.back && !away) {
        this.back = false;
        this.welcome = bar + 8; // the tune comes forward for eight bars
        this.levels(at, 0.15);
        hits.push({ name: 'hit-home' });
      } else if (this.welcome && bar >= this.welcome) { this.welcome = 0; this.levels(at, 0.7); }
      for (const h of hits) this.hit(h.name, at);
    }

    /** Swaps what a part plays. `origin` is the bar where it began, so it carries on from the right place. */
    play(part, name, origin, at, fade, out = fade) {
      const now = this.voices[part];
      this.wanted[part] = name; // first, so that a file which opens too late never cuts in on what plays now
      if (now && now.name === name && now.origin === origin) return;
      const { buffer } = this.buffers.get(name) || {};
      if (!buffer) {
        // Not open yet: come in late, but in time.
        this.load(name).then(() => { if (this.playing && this.wanted[part] === name) this.play(part, name, origin, Math.max(at, this.ctx.currentTime + 0.02), Math.max(fade, 0.02), out); });
        return;
      }
      this.stop(part, at, out);
      this.wanted[part] = name; // stop() cleared it
      const length = buffer.duration - EDGE * 2;
      const loop = part !== 'drums' || length > BAR * 7;
      const src = new AudioBufferSourceNode(this.ctx, { buffer, loop, loopStart: EDGE, loopEnd: EDGE + length });
      const gain = new GainNode(this.ctx, { gain: 0 });
      src.connect(gain).connect(this.parts[part]);
      gain.gain.setValueAtTime(0, at - CUT);
      gain.gain.linearRampToValueAtTime(1, at - CUT + fade);
      const into = at - this.t0 - origin * BAR; // below zero in the bar that leads in, which is then the loop's last
      src.start(at - CUT, Math.max(0, EDGE - CUT + (loop ? ((into % length) + length) % length : Math.max(0, into))));
      this.voices[part] = { name, origin, src, gain };
      if (part === 'drums') this.played = [...this.played, name].slice(-6);
    }

    stop(part, at, fade) {
      const v = this.voices[part];
      this.wanted[part] = null;
      if (!v) return;
      this.voices[part] = null;
      v.gain.gain.cancelScheduledValues(at - CUT);
      v.gain.gain.setValueAtTime(1, at - CUT);
      v.gain.gain.linearRampToValueAtTime(0, at - CUT + fade);
      v.src.stop(at + fade);
    }

    /** One sound on its own, in the key of the moment. */
    hit(name, at) {
      const { buffer } = this.buffers.get(name) || {};
      if (!buffer) return;
      const tuned = /home|horn/.test(name);
      const s = new AudioBufferSourceNode(this.ctx, { buffer, playbackRate: tuned ? 2 ** ((this.up || 0) / 12) : 1 });
      s.connect(this.music);
      s.start(at);
    }

    /**
     * What the music should be from now on. Called every second, and only a real change moves anything.
     * @param mix from mixAt()  @param want { texture: 'rain' | 'pink' | 'none', away: true while drifted, horn: true when that is another app, quarter, stage }
     */
    apply(mix, { texture, away, horn, quarter, stage }) {
      if (!this.playing) return;
      this.late.delayTime.value = Math.min(0.9, this.ctx.outputLatency || 0);
      const first = !this.want;
      this.want = { mix, texture, away, quarter, stage };
      const key = JSON.stringify(this.want);
      if (key !== this.last) {
        this.last = key;
        const now = this.ctx.currentTime;
        this.calm.gain.value = mix.half + mix.full > 0 ? 0 : 1;
        if (away && !this.away) {
          this.back = false;
          if (horn) this.hit('hit-horn', now + 0.02);
          this.stop('drums', now + 0.02, 1.8);
          const g = this.parts.bass.gain;
          g.cancelScheduledValues(now);
          g.setTargetAtTime(0, now, 0.5);
        }
        if (!away && this.away) this.back = true; // the next bar opens everything up again
        if (!this.back) this.levels(now, first ? 0.3 : 0.7);
        this.away = away;
      }
      this.plan();
    }

    /** The parts that move slowly: everything but the drums and the bass. */
    levels(at, speed) {
      const { mix, texture } = this.want;
      const glide = (param, value) => { param.cancelScheduledValues(at); param.setTargetAtTime(value, at, speed); };
      glide(this.parts.pad.gain, mix.pad);
      glide(this.parts.melody.gain, this.welcome ? 1 : mix.melody);
      glide(this.parts.rain.gain, texture === 'rain' ? mix.texture : 0);
      glide(this.parts.pink.gain, texture === 'pink' ? mix.texture : 0);
      glide(this.tone.frequency, mix.open ? TONE.open : TONE.closed);
    }

    /** How loud the drums are right now, or the music when there are none: overall, then low, middle and high sounds. */
    hear() {
      if (!this.playing) return [0, 0, 0, 0];
      this.meter.getFloatTimeDomainData(this.samples);
      this.meter.getFloatFrequencyData(this.tones);
      let sum = 0;
      for (const x of this.samples) sum += x * x;
      const width = this.ctx.sampleRate / this.meter.fftSize;
      const band = (from, to) => {
        let p = 0;
        for (let i = Math.round(from / width); i <= Math.round(to / width); i++) p += 10 ** (this.tones[i] / 10);
        return Math.sqrt(p);
      };
      // Kick, snare and hats sit in these three ranges.
      return [Math.sqrt(sum / this.samples.length), band(40, 130), band(1200, 4000), band(6000, 10000)];
    }

    /** True when it is following drums, which move much more than a pad does. */
    get drumming() { return this.calm.gain.value === 0; }

    /** For the tests: the level of each part, and what it is playing. */
    get status() {
      const level = Object.fromEntries(Object.entries(this.parts).map(([k, p]) => [k, p.gain.value]));
      const plays = Object.fromEntries(Object.entries(this.voices).map(([k, v]) => [k, v && v.name]));
      if (!plays.drums) level.drums = 0;
      return { level, plays, played: this.played, up: this.up, bar: this.bar, open: this.buffers.size };
    }
  }

  window.SamAudio = { Engine, BAR };
})();
