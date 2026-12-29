'use strict';
// Decides what plays, one bar at a time. It knows names and bar numbers only: ui/audio.js makes the sound.
// A beat stays for about 30 seconds. Then a roll or a break leads into the next one, always on a line of eight bars.
(() => {
  const KEYS = [0, 1, 3, 4]; // semitones above the home key, one for each quarter of a session
  const SONGS = ['ab', 'ac', 'de', 'ec']; // the chords for each quarter: new ones each time, and in another order from halfway
  const HOLD = 20; // the least bars a beat stays. With the wait for the next line of eight that makes 28 to 38 seconds
  const RISE = 4; // bars of air before a new key
  // Jungle all the way: whole breaks, breaks cut into each other (a to d), and quieter cuts of them on the way up.
  const BEATS = {
    full: ['jungle-9', 'jungle-a', 'jungle-1', 'jungle-d', 'jungle-10', 'jungle-c', 'jungle-6', 'jungle-b'],
    mid: ['mid-1', 'mid-2', 'mid-3'],
    half: ['half-1', 'half-3', 'half-2', 'half-4'],
  };
  const ROLLS = { 1: ['roll1-1', 'roll1-4', 'roll1-3', 'roll1-2'], 2: ['roll2-1', 'roll2-5', 'roll2-3', 'roll2-2'] };
  const AMENS = ['amen-2', 'amen-5'];
  // One effect with every new beat, softer in half time. A new key gets the drop instead.
  const EFFECTS = { full: ['fx-sweep', 'fx-tone', 'fx-roll', 'fx-stab'], soft: ['fx-tone', 'fx-stab'] };
  const TURNS = ['turn-1', 'turn-2', 'turn-3'];
  const bars = (fill) => (/^(amen|roll2)/.test(fill) ? 2 : 1);

  class Arranger {
    constructor(random = Math.random) {
      const some = (list) => Math.floor(random() * list.length);
      this.next = { full: some(BEATS.full), mid: some(BEATS.mid), half: some(BEATS.half), 1: some(ROLLS[1]), 2: some(ROLLS[2]), amen: some(AMENS), turn: some(TURNS), loud: some(EFFECTS.full), soft: some(EFFECTS.soft) };
      this.quarter = 0;
      this.moving = null; // { quarter, at }: a new key on its way
      this.beat = null; // { stage, name, origin }
      this.change = null; // { stage, fill, from, at }: the next beat and the fill that leads there
      this.turns = 0;
      this.rested = 0;
    }

    take(from, list) { return list[this.next[from]++ % list.length]; }

    /**
     * Called once for every bar, in order.
     * @param want { quarter: 0 to 3, stage: 'none' | 'half' | 'mid' | 'full', away: true while drifted }
     * @returns { quarter, up, song, flip, drums: { name, origin } or null, hold: true when the bass should wait, hits: single sounds on the first beat }
     */
    step(bar, { quarter, stage, away = false }) {
      const hits = [];
      this.want = { quarter, stage };

      // The key moves on a line of eight bars, with at least two bars' notice so a break can lead into it.
      if (quarter !== (this.moving ? this.moving.quarter : this.quarter)) {
        this.moving = quarter === this.quarter ? null : { quarter, at: Math.ceil((bar + 2) / 8) * 8 };
      }
      const { moving } = this;
      if (moving && !moving.risen && moving.quarter > this.quarter && !away && bar >= moving.at - RISE) {
        moving.risen = true;
        hits.push({ name: 'rise', skip: RISE - (moving.at - bar) });
      }
      if (moving && bar >= moving.at) {
        if (!away) hits.push({ name: moving.quarter < this.quarter ? 'hit-home' : 'fx-drop' }); // home again, or up
        this.quarter = moving.quarter;
        this.moving = null;
      }

      if (away) { this.change = null; this.rested = bar + 12; } // the same beat is waiting when they come back, for a while
      const drums = away ? null : this.drums(bar, stage, hits);
      // The bass waits too while a roll leads up to a drop.
      const hold = Boolean(drums && this.change && this.change.stage === 'full' && !(this.beat && this.beat.stage === 'full'));
      const flip = Math.floor(bar / 8) % 2;
      return { quarter: this.quarter, up: KEYS[this.quarter], song: `${this.quarter}${SONGS[this.quarter][flip]}`, drums, hold, hits };
    }

    drums(bar, stage, hits) {
      if (stage === 'none') { this.beat = this.change = null; return null; }
      const even = bar % 2 === 0;
      const start = (s) => { this.beat = { stage: s, name: this.take(s, BEATS[s]), origin: bar - (bar % 2), since: bar }; this.change = null; };

      const heading = this.change ? this.change.stage : this.beat && this.beat.stage;
      if (stage !== heading) {
        if (stage === 'full') {
          // Into drum and bass there is always a roll, as long as it takes to land on an even bar.
          const n = even ? 2 : 1;
          this.change = { stage, fill: this.take(n, ROLLS[n]), from: bar, at: bar + n };
        } else if (!this.beat) {
          start(stage);
          hits.push({ name: 'hit-crash' });
        } else this.change = { stage, fill: null, from: bar, at: even ? bar : bar + 1 };
      } else if (!this.change) {
        const { since } = this.beat;
        const line = Math.ceil(Math.max(since + HOLD, this.rested, bar + 1) / 8) * 8;
        // A new key brings a new beat, unless this one has only just begun.
        const at = this.moving && this.moving.at - since >= 8 && this.moving.at >= this.rested ? Math.min(line, this.moving.at) : line;
        if (at - bar <= 2 && at > bar) this.lead(stage, bar, at);
      }

      if (this.change && bar >= this.change.at) {
        const loud = this.change.stage === 'full';
        start(this.change.stage);
        if (loud) hits.push({ name: 'hit-crash' });
        if (!hits.some((h) => h.name === 'fx-drop')) hits.push(loud ? { name: this.take('loud', EFFECTS.full) } : { name: this.take('soft', EFFECTS.soft), gain: 0.5 });
      }
      const { change } = this;
      if (change && change.fill && bar >= change.from) return { name: change.fill, origin: change.from };
      return this.beat && { name: this.beat.name, origin: this.beat.origin };
    }

    /** Picks what leads from this beat to the next: a break and a roll in turn, or a soft bar of real drums in half time. */
    lead(stage, bar, at) {
      let fill;
      if (stage !== 'full') fill = this.take('turn', TURNS);
      else if (at - bar < 2) fill = this.take(1, ROLLS[1]);
      else {
        const n = this.turns++ % 4;
        fill = n % 2 === 0 ? this.take('amen', AMENS) : n === 1 ? this.take(2, ROLLS[2]) : this.take(1, ROLLS[1]);
      }
      this.change = { stage, fill, from: at - bars(fill), at };
    }

    /** The files that could be needed within the next bars, so they are ready in time. */
    soon() {
      const { next, beat, change, moving } = this;
      const peek = (key, list) => list[next[key] % list.length];
      const quarters = new Set([this.quarter, moving ? moving.quarter : this.quarter, this.want ? this.want.quarter : 0]);
      const names = [...quarters].flatMap((q) => [...SONGS[q]].flatMap((s) => [`pad-${q}${s}`, `melody-${q}${s}`, `bass-${q}${s}-roll`, `bass-${q}${s}-long`]));
      if (beat) names.push(beat.name);
      if (change && change.fill) names.push(change.fill);
      names.push(peek('full', BEATS.full), peek('mid', BEATS.mid), peek('half', BEATS.half), peek(1, ROLLS[1]), peek(2, ROLLS[2]), peek('amen', AMENS), peek('turn', TURNS));
      return names;
    }

    /** Drum and bass swaps between a rolling bass and long notes every other beat. Half time keeps the long notes. */
    get rolling() { return Boolean(this.beat && this.beat.stage === 'full' && (this.next.full >> 1) % 2 === 0); }
  }

  const api = { Arranger, KEYS, BEATS, ROLLS, AMENS, TURNS, EFFECTS, SONGS };
  if (typeof module !== 'undefined') module.exports = api; else window.SamArrange = api;
})();
