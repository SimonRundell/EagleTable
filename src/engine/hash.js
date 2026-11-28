/**
 * A stable hash of a game state, for desync checks (DESIGN.md section 4
 * and 13.6): both machines in a PvP game apply the same seeded action
 * and compare `stateHash` results afterward. Not used yet (no
 * networking until Phase 5) but part of the engine's public surface
 * from the start, per section 4.
 */
import { hashStringToSeed } from './rng.js'

/**
 * A deterministic string form of a value: object keys are sorted so the
 * same state always serialises identically regardless of insertion
 * order (plain `JSON.stringify` does not guarantee that across engines
 * or after a round trip through a different JS implementation).
 *
 * @param {*} value
 * @returns {string}
 */
function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  const keys = Object.keys(value).sort()
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`
}

/**
 * @param {object} state - A GameState.
 * @returns {string} An 8-character hex hash, stable across machines for
 *   the same state.
 */
export function stateHash(state) {
  const text = stableStringify(state)
  // Two independent 32-bit hashes (the string itself and its reverse)
  // concatenated, for a lower collision rate than one hash alone while
  // staying a few cheap passes over the text.
  const forward = hashStringToSeed(text)
  const backward = hashStringToSeed([...text].reverse().join(''))
  return forward.toString(16).padStart(8, '0') + backward.toString(16).padStart(8, '0')
}
