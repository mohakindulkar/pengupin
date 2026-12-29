'use strict';
// The shape of a session. The arc comes from which layers play, never from changing key or tempo.

const PHASES = [
  { name: 'settle', until: 0.1, drums: 0.25, melody: 1 },
  { name: 'build', until: 0.25, drums: 0.65, melody: 0.55 },
  { name: 'flow', until: 0.9, drums: 1, melody: 0.3 },
  { name: 'return', until: Infinity, drums: 0.12, melody: 1 },
];

function phaseAt(progress) {
  return PHASES.find((p) => progress < p.until);
}

/**
 * Layer levels, 0 to 1.
 * @param progress 0 to 1 through the session
 * @param energy   the one slider, 0 (no drums) to 1 (full drum and bass)
 */
function mixAt({ progress, energy, drifted = false, paused = false, reactions = true }) {
  if (paused) return { pad: 0, melody: 0, texture: 0, half: 0, full: 0, bass: 0 };
  const phase = phaseAt(progress);
  const thin = drifted && reactions;
  // The same tempo throughout: a half-time beat up to the middle of the slider, the full break above it.
  const half = energy <= 0.5 ? energy * 2 : 0;
  const full = energy > 0.5 ? 0.55 + (energy - 0.5) * 0.9 : 0;
  const d = thin ? 0 : phase.drums;
  return {
    pad: 0.8,
    melody: thin ? 0 : phase.melody,
    texture: 0.6,
    half: half * d,
    full: full * d,
    bass: thin ? 0 : energy * phase.drums,
  };
}

// Shared with the sphere window, which loads this file as a plain script.
if (typeof module !== 'undefined') module.exports = { mixAt, phaseAt, PHASES };
