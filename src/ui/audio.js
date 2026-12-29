'use strict';
// Plays the files in src/music in step with each other and makes every musical change on a bar line.
// The files are 170 BPM, centred on D, eight bars long, with 0.05 s of extra sound at each end.
(() => {
  const BAR = (60 / 170) * 4;
  const LOOP = BAR * 8;
  const EDGE = 0.05;
  const SECTION = LOOP * 8; // about 90 seconds, then the drums, bass or tune change
  const TONE = { closed: 260, open: 9000 };

  class Engine {
    constructor(files) {
      // The files' own rate, so nothing is resampled and the loops stay exact.
      this.ctx = new AudioContext({ latencyHint: 'playback', sampleRate: 44100 });
      this.master = new GainNode(this.ctx, { gain: 0 });
      const limiter = new DynamicsCompressorNode(this.ctx, { threshold: -5, knee: 3, ratio: 14, attack: 0.003, release: 0.15 });
      this.master.connect(limiter).connect(this.ctx.destination);
      this.tone = new BiquadFilterNode(this.ctx, { type: 'lowpass', frequency: TONE.open, Q: 0.5 });
      this.meter = new AnalyserNode(this.ctx, { fftSize: 1024, smoothingTimeConstant: 0 });
      this.samples = new Float32Array(1024);
      this.tones = new Float32Array(512);
      // The sphere follows the drums, or all of the music when there are none. The delay matches how late the
      // sound comes out, which can be a lot over Bluetooth.
      this.late = new DelayNode(this.ctx, { maxDelayTime: 1 });
      this.beats = new GainNode(this.ctx);
      this.calm = new GainNode(this.ctx, { gain: 0 });
      this.beats.connect(this.late);
      this.calm.connect(this.late);
      this.late.connect(this.meter);
      this.music = new GainNode(this.ctx);
      this.music.connect(this.master);
      this.music.connect(this.calm);
      this.tone.connect(this.music);
      this.layers = {};
      this.playing = false;
      this.ready = this.load(files);
    }

    async load(files) {
      const names = Object.keys(await files);
      const made = await Promise.all(names.map(async (n) => this.ctx.decodeAudioData(new Uint8Array((await files)[n]).buffer)));
      this.buffers = Object.fromEntries(names.map((n, i) => [n, made[i]]));
    }

    /** Starts every layer together, silent, at bar one. */
    begin() {
      this.end();
      this.t0 = this.ctx.currentTime + 0.1;
      for (const [name, buffer] of Object.entries(this.buffers)) {
        if (name.startsWith('hit-')) continue;
        const weather = name === 'rain' || name === 'pink';
        const src = new AudioBufferSourceNode(this.ctx, { buffer, loop: true, loopStart: EDGE, loopEnd: weather ? buffer.duration - EDGE : EDGE + LOOP });
        const gain = new GainNode(this.ctx, { gain: 0 });
        src.connect(gain).connect(name === 'pad' ? this.tone : weather ? this.master : this.music);
        if (/drums|half/.test(name)) gain.connect(this.beats);
        src.start(this.t0, EDGE);
        this.layers[name] = { src, gain };
      }
      this.playing = true;
      this.last = '';
      this.started = false;
      this.hadDrums = 0;
      this.wasThin = false;
      this.welcome = 0;
      this.ctx.resume();
      this.fade(0.9, 1.5);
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

    hit(name, at, gain) {
      const s = new AudioBufferSourceNode(this.ctx, { buffer: this.buffers[name] });
      s.connect(new GainNode(this.ctx, { gain })).connect(this.music);
      s.start(at);
    }

    /** @param mix from mixAt()  @param texture 'rain' | 'pink' | 'none'  @param thin true while drifted */
    apply(mix, texture, thin) {
      if (!this.playing) return;
      const bar = this.nextBar();
      this.late.delayTime.value = Math.min(0.9, this.ctx.outputLatency || 0);
      const comeback = this.wasThin && !thin;
      if (comeback) this.welcome = bar + LOOP; // the tune comes forward for eight bars
      const section = Math.floor((bar - this.t0) / SECTION + 0.001);
      const welcome = !thin && bar < this.welcome;

      // Called every second. Only a real change moves anything.
      const key = JSON.stringify([mix, texture, thin, section, welcome]);
      if (key === this.last) return;
      this.last = key;
      this.calm.gain.value = mix.half + mix.full > 0 ? 0 : 1;
      this.wasThin = thin;

      const alt = section % 2 === 1;
      const tuneAlt = Math.floor(section / 2) % 2 === 1;
      const melody = welcome ? 1 : mix.melody;
      const longBass = alt || mix.half > 0;
      const levels = {
        pad: mix.pad,
        'drums-a': alt ? 0 : mix.full,
        'drums-b': alt ? mix.full : 0,
        half: mix.half,
        'bass-a': longBass ? 0 : mix.bass,
        'bass-b': longBass ? mix.bass : 0,
        'melody-a': tuneAlt ? 0 : melody,
        'melody-b': tuneAlt ? melody : 0,
        rain: texture === 'rain' ? mix.texture : 0,
        pink: texture === 'pink' ? mix.texture : 0,
      };
      const now = this.ctx.currentTime;
      for (const [name, level] of Object.entries(levels)) {
        const g = this.layers[name].gain.gain;
        g.cancelScheduledValues(now);
        const beat = /drums|half|bass/.test(name);
        if (beat && !thin) g.setTargetAtTime(level, bar - 0.01, 0.004); // in or out exactly on the first beat
        else g.setTargetAtTime(level, comeback ? bar : now, comeback ? 0.15 : 0.7);
      }
      const f = this.tone.frequency;
      f.cancelScheduledValues(now);
      f.setTargetAtTime(mix.open ? TONE.open : TONE.closed, comeback ? bar : now, comeback ? 0.25 : 0.6);
      const drums = mix.full > 0 ? 2 : mix.half > 0 ? 1 : 0;
      if (comeback) this.hit('hit-home', bar, 1);
      if (drums > this.hadDrums && this.started) this.hit('hit-crash', bar, 1); // every drop gets a crash
      this.hadDrums = drums;
      this.started = true;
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
  }

  window.SamAudio = { Engine, BAR };
})();
