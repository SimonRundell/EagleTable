/**
 * Command rolls, per DESIGN.md section 8.1. A unit inside its leader's
 * command radius acts freely; a unit outside it must roll to advance
 * that turn. Leaders themselves never roll.
 *
 * Pure data in, data out: no canvas, no DOM.
 */
import { diceFor, rollD6Multiple } from './rng.js'
import { isWithinCommandRadius } from './morale.js'

const QUALITY_MODIFIER = { veteran: 1, elite: 1, raw: -1 }

/**
 * @param {object} state - A GameState.
 * @param {object} unit
 * @param {string} seed
 * @returns {{roll: number, modifier: number, passed: boolean} | null} Null
 *   if the unit doesn't need to roll (a leader, or already in radius).
 */
export function rollCommand(state, unit, seed) {
  if (unit.type === 'leader') return null
  if (isWithinCommandRadius(state, unit)) return null

  const modifier = QUALITY_MODIFIER[unit.quality] ?? 0
  const rng = diceFor(seed, `command:${unit.id}`)
  const roll = rollD6Multiple(rng, 1)[0]
  return { roll, modifier, passed: roll + modifier >= 4 }
}

/**
 * Whether moving a unit to `destination` would bring it closer to the
 * nearest live enemy unit — the test for "cannot move toward the enemy"
 * applied to a unit that failed its command roll this turn.
 *
 * @param {object} state
 * @param {object} unit
 * @param {{x: number, y: number}} destination
 * @returns {boolean}
 */
export function wouldAdvanceTowardEnemy(state, unit, destination) {
  const enemies = Object.values(state.units).filter(
    (u) => u.side !== unit.side && u.status.cohesion !== 'destroyed',
  )
  if (enemies.length === 0) return false

  const nearestNow = Math.min(...enemies.map((e) => Math.hypot(e.x - unit.x, e.y - unit.y)))
  const nearestAfter = Math.min(...enemies.map((e) => Math.hypot(e.x - destination.x, e.y - destination.y)))
  return nearestAfter < nearestNow
}
