// Seeded random numbers. Everything random in the simulation goes through one
// of these generators, which is what makes a run reproducible from its seed.

/** FNV-1a hash of a string to an unsigned 32-bit integer. */
export function hashString(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Turn what the user typed into a numeric seed. Digits are used as is, words are hashed. */
export function parseSeed(text) {
  const trimmed = String(text).trim();
  return /^\d+$/.test(trimmed) ? Number(trimmed) >>> 0 : hashString(trimmed);
}

/**
 * mulberry32: a tiny generator with 32 bits of state.
 * @returns {() => number} function returning uniform values in [0, 1)
 */
export function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Uniform integer in [0, max). */
export function randomInt(rng, max) {
  return Math.floor(rng() * max);
}

/** Standard normal sample (mean 0, deviation 1) using the Box-Muller transform. */
export function gaussian(rng) {
  const radius = Math.sqrt(-2 * Math.log(1 - rng())); // 1 - u avoids log(0)
  return radius * Math.cos(2 * Math.PI * rng());
}
