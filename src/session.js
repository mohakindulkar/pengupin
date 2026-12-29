'use strict';
// The shape of a session. The arc comes from which layers play and from the key, never from changing tempo.

const RISE = 600; // building up: seconds from no drums to the slider's level
const ROUND = 720; // then it holds, and at this point drops back to no drums and starts again
const INTRO = 30; // seconds of music alone before the drums drop, in the first session of the day

/** The drums level while building up, in small steps so each change lands on a bar. */
function climb(elapsed, peak) {
  const t = elapsed % ROUND;
  return peak * Math.min(1, Math.floor(t / 30) / (RISE / 30));
}

/** Settle in, build, flow, bring the tune home at full strength, then strip back so the end can be heard coming. */
function phaseAt(progress, elapsed, intro, building) {
  if (progress >= 0.97) return { name: 'close', drums: 0.3, melody: 1 };
  if (progress >= 0.9) return { name: 'home', drums: 0.85, melody: 1 };
  if (building) return { name: 'climb', drums: 0.85, melody: 0.7 };
  if (intro) return elapsed < INTRO ? { name: 'intro', drums: 0, melody: 1 } : { name: 'flow', drums: 0.85, melody: 0.4 };
  if (elapsed < 40) return { name: 'settle', drums: 0.45, melody: 1 };
  if (elapsed < 150) return { name: 'build', drums: 0.75, melody: 0.6 };
  return { name: 'flow', drums: 0.85, melody: 0.4 };
}

/** The key moves up at every quarter of the session, and comes home for the last tenth. */
function quarterAt(progress) {
  return progress >= 0.9 ? 0 : Math.min(3, Math.floor(progress * 4));
}

/** Which kind of beat a level means. 'mid' is the step between half time and drum and bass. */
function stageAt(energy) {
  if (energy <= 0) return 'none';
  if (energy <= 0.35) return 'half';
  return energy <= 0.5 ? 'mid' : 'full';
}

/**
 * Layer levels, 0 to 1. `open` is how open the pad's tone is: closed sounds thin and far away.
 * @param progress 0 to 1 through the session
 * @param elapsed  seconds since the start
 * @param intro    true in the first session of the day: music alone, then everything at once
 * @param building true when `energy` comes from climb(), which makes its own way up
 * @param energy   the one slider, 0 (calm, no drums) to 1 (full drum and bass)
 */
function mixAt({ progress, elapsed = 600, intro = false, building = false, energy, drifted = false, reactions = true }) {
  const phase = phaseAt(progress, elapsed, intro, building);
  // Calm listeners have no drums to lose, so the pad has to close down too or they would never notice.
  if (drifted && reactions) return { pad: 0.45, open: 0, melody: 0, texture: 0.8, half: 0, full: 0, bass: 0 };
  // The same tempo throughout: a half-time beat up to the middle of the slider, the full break above it.
  const half = energy <= 0.5 ? energy * 2 : 0;
  const full = energy > 0.5 ? 0.55 + (energy - 0.5) * 0.9 : 0;
  return {
    pad: 1 - 0.35 * energy,
    open: 1,
    melody: phase.melody,
    texture: 0.8,
    half: half * phase.drums,
    full: full * phase.drums,
    bass: energy * phase.drums,
  };
}

// Shared with the sphere window, which loads this file as a plain script.
if (typeof module !== 'undefined') module.exports = { mixAt, phaseAt, quarterAt, stageAt, climb, INTRO, RISE, ROUND };
