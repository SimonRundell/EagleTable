/**
 * Seeded pseudo-random number generation. Used anywhere the project needs
 * a result that is reproducible from a seed rather than true randomness:
 * dice rolls (section 12 of DESIGN.md) and procedural details such as the
 * jitter on a wood's tree crowns, so the trees do not shimmer on every
 * redraw.
 *
 * Deliberately tiny and dependency-free. Not cryptographically secure,
 * and not meant to be: this is for gameplay determinism, not security.
 */

/**
 * Mulberry32, a fast 32-bit PRNG with good-enough statistical quality for
 * dice and jitter. Returns a function that yields successive floats in
 * [0, 1) each time it is called.
 *
 * @param {number} seed - A 32-bit integer seed.
 * @returns {() => number} A function returning the next random float.
 */
export function mulberry32(seed) {
  let a = seed >>> 0
  return function next() {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Turns an arbitrary string (a feature id, a unit id plus a label) into a
 * 32-bit integer seed, so callers can key a PRNG off something readable
 * instead of juggling numbers by hand.
 *
 * @param {string} str - Any string to hash.
 * @returns {number} A 32-bit unsigned integer seed.
 */
export function hashStringToSeed(str) {
  let h = 2166136261
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/**
 * The engine's seeded-dice entry point (DESIGN.md section 4's
 * `diceFor(seed, label)`). One action can need many independent-looking
 * rolls (one per shooter in a group, a morale test, a command roll); all
 * of them are deterministic from the single seed the caller supplied to
 * `applyAction`, decorrelated by giving each roll its own `label` (e.g. a
 * unit id, or a unit id plus "command").
 *
 * @param {string} seed - The seed passed into `applyAction`.
 * @param {string} label - Distinguishes this roll from others sharing
 *   the same seed.
 * @returns {() => number} A PRNG function, see `mulberry32`.
 */
export function diceFor(seed, label) {
  return mulberry32(hashStringToSeed(`${seed}:${label}`))
}

/**
 * Rolls one six-sided die.
 *
 * @param {() => number} rng - A PRNG function, e.g. from `diceFor`.
 * @returns {number} An integer from 1 to 6.
 */
export function rollD6(rng) {
  return Math.floor(rng() * 6) + 1
}

/**
 * Rolls several six-sided dice.
 *
 * @param {() => number} rng
 * @param {number} count
 * @returns {number[]}
 */
export function rollD6Multiple(rng, count) {
  const rolls = []
  for (let i = 0; i < count; i += 1) rolls.push(rollD6(rng))
  return rolls
}
