/**
 * Morale tests and rallying, per DESIGN.md section 10.4. A test is
 * queued whenever fire or melee triggers one and resolved in the Morale
 * phase; rallying happens at the start of a unit's own Rally phase using
 * the same modifiers.
 *
 * Pure data in, data out: no canvas, no DOM.
 */
import { diceFor, rollD6Multiple } from './rng.js'

const QUALITY_MODIFIER = { elite: 2, veteran: 1, trained: 0, raw: -1 }

/** Whether a unit is within its parent leader's command radius (used for both command rolls and the rally/morale +1). */
export function isWithinCommandRadius(state, unit) {
  if (!unit.parentId) return false
  const leader = state.units[unit.parentId]
  if (!leader || leader.status.cohesion === 'destroyed') return false
  const radius = state.rules.formations.leader.default.commandRadiusIn ?? 12
  return Math.hypot(unit.x - leader.x, unit.y - leader.y) <= radius
}

/** The modifiers shared by a morale test and a rally roll (DESIGN.md section 10.4). */
function sharedModifier(state, unit) {
  let modifier = QUALITY_MODIFIER[unit.quality] ?? 0
  if (isWithinCommandRadius(state, unit)) modifier += 1
  if (unit.status.disordered) modifier -= 1
  const casualtyPercent = unit.maxMen > 0 ? (unit.casualtiesThisPhase / unit.maxMen) * 100 : 0
  if (casualtyPercent > 15) modifier -= 1
  return modifier
}

/**
 * @typedef {object} MoraleRollResult
 * @property {number} roll
 * @property {number} modifier
 * @property {number} total
 */

/**
 * Rolls a morale test: 4 or more passes, 2-3 makes the unit shaken (or
 * routing, if it was already shaken), 1 or less routs it outright.
 *
 * @param {object} state - A GameState.
 * @param {object} unit
 * @param {string} seed
 * @returns {MoraleRollResult & {result: 'pass' | 'shaken' | 'routing'}}
 */
export function rollMoraleTest(state, unit, seed) {
  const modifier = sharedModifier(state, unit)
  const rng = diceFor(seed, `morale:${unit.id}`)
  const roll = rollD6Multiple(rng, 1)[0]
  const total = roll + modifier
  const result = total >= 4 ? 'pass' : total >= 2 ? 'shaken' : 'routing'
  return { roll, modifier, total, result }
}

/**
 * Applies a morale test's result to a unit (does not mutate the input).
 * A unit already shaken that fails again routs outright, per DESIGN.md
 * section 10.4's "a second failure while shaken becomes a rout".
 *
 * @param {object} unit
 * @param {'pass' | 'shaken' | 'routing'} result
 * @returns {object} The updated unit.
 */
export function applyMoraleResult(unit, result) {
  if (result === 'pass') return unit
  if (result === 'routing' || unit.status.cohesion === 'shaken') {
    return { ...unit, status: { ...unit.status, cohesion: 'routing', disordered: true } }
  }
  return { ...unit, status: { ...unit.status, cohesion: 'shaken', disordered: true } }
}

/**
 * Rolls a rally attempt for a shaken or routing unit, using the same
 * modifiers as a morale test.
 *
 * @param {object} state
 * @param {object} unit
 * @param {string} seed
 * @returns {MoraleRollResult & {passed: boolean}}
 */
export function rollRally(state, unit, seed) {
  const modifier = sharedModifier(state, unit)
  const rng = diceFor(seed, `rally:${unit.id}`)
  const roll = rollD6Multiple(rng, 1)[0]
  const total = roll + modifier
  return { roll, modifier, total, passed: total >= 4 }
}

/**
 * Applies a rally result: a pass steps a unit one rung back toward
 * steady (routing to shaken, shaken to steady); a failure leaves it as
 * it was.
 *
 * @param {object} unit
 * @param {boolean} passed
 * @returns {object} The updated unit.
 */
export function applyRallyResult(unit, passed) {
  if (!passed) return unit
  if (unit.status.cohesion === 'routing') {
    return { ...unit, status: { ...unit.status, cohesion: 'shaken' } }
  }
  if (unit.status.cohesion === 'shaken') {
    return { ...unit, status: { ...unit.status, cohesion: 'steady', disordered: false } }
  }
  return unit
}
