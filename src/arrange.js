'use strict';
// Decides what plays, one bar at a time. It knows names and bar numbers only: ui/audio.js makes the sound.
// Everything counts in eights. A beat starts on a line of eight bars and stays for three of them, about 34 seconds.
// Its last four beats are a roll, so the next beat always lands on the one.
(() => {
  const KEYS = [0, 1, 3, 4]; // semitones above the home key, one for each quarter of a session
  const SONGS = ['ab', 'ac', 'de', 'ec']; // the chords for each quarter: new ones each time, and in another order from halfway
  const LINE = 4; // bars: where someone's own change of level can land, so it is quick and still on the count
  const PHRASE = 8; // bars: where everything else changes
  const HOLD = 20; // the least bars a beat stays before the next line of eight
  // Drum and bass is two jungle breaks at a time. The quieter kinds are single breaks, cut or thinned out.
  const BEATS = {
    full: ['jungle-1', 'jungle-2', 'jungle-5', 'jungle-4', 'jungle-3', 'jungle-7', 'jungle-6', 'jungle-8'],
    mid: ['mid-1', 'mid-2', 'mid-3'],
    half: ['half-1', 'half-3', 'half-2', 'half-4'],
  };
  const ROLLS = ['roll-1', 'roll-5', 'roll-3', 'roll-2', 'roll-4'];
  const AMENS = ['amen-2', 'amen-5'];
  const TURNS = ['turn-1', 'turn-2', 'turn-3'];
  const lineAfter = (bar, size) => Math.ceil(bar / size) * size;

  class Arranger {
    constructor(random = Math.random) {
      const some = (list) => Math.floor(random() * list.length);
      this.next = { full: some(BEATS.full), mid: some(BEATS.mid), half: some(BEATS.half), roll: some(ROLLS), amen: some(AMENS), turn: some(TURNS) };
      this.quarter = 0;
      this.moving = null; // { quarter, at }: a new key on its way
      this.beat = null; // { stage, name, origin }
      this.change = null; // { stage, at, fills: { bar: name } }: the next beat, and what leads there
      this.turns = 0;
      this.rested = 0;
      this.last = null; // the bar where the music comes to rest
    }

    take(from, list) { return list[this.next[from]++ % list.length]; }

    /** The session is over: finish on the next line, after a roll if there is a beat. Returns the bar where it lands. */
    land(bar) {
      this.last ??= lineAfter(bar + 1, LINE);
      return this.last;
    }

    /**
     * Called once for every bar, in order. The first is bar -1, which leads into the first beat.
     * @param want { quarter: 0 to 3, stage: 'none' | 'half' | 'mid' | 'full', away: true while drifted }
     * @returns { quarter, up, pad, melody, bass, drums: { name, origin } or null, hold: true when the bass should wait, hits: single sounds on the first beat }
     */
    step(bar, { quarter, stage, away = false }) {
      const hits = [];
      this.want = { quarter, stage };

      // The key moves with at least two bars' notice, so a break and a roll can lead into it.
      if (quarter !== (this.moving ? this.moving.quarter : this.quarter)) {
        this.moving = quarter === this.quarter ? null : { quarter, at: lineAfter(bar + 2, PHRASE) };
      }
      const { moving } = this;
      if (moving && bar >= moving.at) {
        if (moving.quarter < this.quarter && !away) hits.push({ name: 'hit-home' }); // home again
        this.quarter = moving.quarter;
        this.moving = null;
      }

      if (away) { this.change = null; this.rested = bar + 12; } // the same beat is waiting when they come back, for a while
      const drums = away ? null : this.last === null ? this.drums(bar, stage, hits) : this.ending(bar, hits);
      // The bass waits too while a roll leads up to a drop.
      const hold = Boolean(drums && this.change && this.change.fills[bar] && this.change.stage === 'full' && !(this.beat && this.beat.stage === 'full'));
      const flip = Math.floor(Math.max(0, bar) / PHRASE) % 2;
      return { quarter: this.quarter, up: KEYS[this.quarter], ...this.layers(`${this.quarter}${SONGS[this.quarter][flip]}`), drums, hold, hits };
    }

    /** What plays the chords, the tune and the bass. Drum and bass has its own, on the same chords, so they can swap at any bar. */
    layers(song) {
      if (!this.beat || this.beat.stage !== 'full') return { pad: `pad-${song}`, melody: `melody-${song}`, bass: `bass-${song}-long` };
      return { pad: `wash-${song}`, melody: `voice-${song}`, bass: `bass-${song}-${this.next.full % 2 ? 'held' : 'pushed'}` }; // another line with every beat
    }

    drums(bar, stage, hits) {
      if (stage === 'none') { this.beat = this.change = null; return null; }
      const heading = this.change ? this.change.stage : this.beat && this.beat.stage;
      if (stage !== heading) {
        // Someone moved the slider, or the build-up got here. A roll goes up to drum and bass, a quiet bar to anything else.
        const at = lineAfter(bar + 1, LINE);
        this.change = { stage, at, fills: { [at - 1]: stage === 'full' ? this.take('roll', ROLLS) : this.take('turn', TURNS) } };
      } else if (!this.change) {
        const line = lineAfter(Math.max(this.beat.origin + HOLD, this.rested, bar + 1), PHRASE);
        // A new key brings a new beat, unless this one has only just begun: then it carries on through.
        const at = this.moving && this.moving.at - this.beat.origin >= 2 * PHRASE && this.moving.at >= this.rested ? Math.min(line, this.moving.at) : line;
        if (at - bar <= 2) this.lead(stage, bar, at);
      }

      const { change } = this;
      if (change && bar >= change.at) {
        this.beat = { stage: change.stage, name: this.take(change.stage, BEATS[change.stage]), origin: change.at };
        this.change = null;
        if (change.stage === 'full') hits.push({ name: 'hit-crash' });
      } else if (change && change.fills[bar]) return { name: change.fills[bar], origin: bar };
      return this.beat && { name: this.beat.name, origin: this.beat.origin };
    }

    /** The last four beats are always the roll. Every other time, a break takes the four before it. */
    lead(stage, bar, at) {
      const fills = { [at - 1]: stage === 'full' ? this.take('roll', ROLLS) : this.take('turn', TURNS) };
      if (stage === 'full' && at - bar === 2 && this.turns++ % 2 === 0) fills[at - 2] = this.take('amen', AMENS);
      this.change = { stage, at, fills };
    }

    ending(bar, hits) {
      if (bar >= this.last) {
        if (bar === this.last) hits.push({ name: 'hit-home' }, ...(this.beat ? [{ name: 'hit-crash' }] : []));
        this.beat = this.change = null;
        return null;
      }
      if (!this.beat) return null;
      if (bar === this.last - 1) return { name: this.beat.stage === 'full' ? this.take('roll', ROLLS) : this.take('turn', TURNS), origin: bar };
      return { name: this.beat.name, origin: this.beat.origin };
    }

    /** The files that could be needed within the next bars, so they are ready in time. */
    soon() {
      const { next, beat, change, moving } = this;
      const peek = (key, list) => list[next[key] % list.length];
      const quarters = new Set([this.quarter, moving ? moving.quarter : this.quarter, this.want ? this.want.quarter : 0]);
      // The calm kind of this quarter is always at hand, because the drums can be switched off at any bar. Anything else
      // only when it can come up: each file takes four megabytes once it is open.
      const stages = [beat && beat.stage, change && change.stage, this.want && this.want.stage].filter(Boolean);
      const CALM = ['pad-*', 'melody-*', 'bass-*-long'], FULL = ['wash-*', 'voice-*', 'bass-*-held', 'bass-*-pushed'];
      const kinds = [...(!stages.length || stages.some((x) => x !== 'full') ? CALM : []), ...(!stages.length || stages.includes('full') ? FULL : [])];
      const names = [...quarters].flatMap((q) => [...SONGS[q]].flatMap((x) => (q === this.quarter ? [...new Set([...CALM, ...kinds])] : kinds).map((k) => k.replace('*', `${q}${x}`))));
      if (beat) names.push(beat.name);
      if (change) names.push(...Object.values(change.fills));
      names.push(peek('full', BEATS.full), peek('mid', BEATS.mid), peek('half', BEATS.half), peek('roll', ROLLS), peek('amen', AMENS), peek('turn', TURNS));
      return names;
    }
  }

  const api = { Arranger, KEYS, BEATS, ROLLS, AMENS, TURNS, SONGS };
  if (typeof module !== 'undefined') module.exports = api; else window.SamArrange = api;
})();
