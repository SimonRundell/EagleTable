/**
 * Melee resolution, per DESIGN.md section 10.3. A contact is created
 * during the Charge phase and resolved here in the Melee phase; a tied
 * round leaves both sides locked for the next Melee phase rather than
 * ending the fight.
 *
 * Pure data in, data out: no canvas, no DOM.
 */
import { sampleHeight } from './terrain.js'
import { getCoverLevel, getHitArc } from './fire.js'
import { diceFor, rollD6Multiple } from './rng.js'

const CASUALTY_PER_HIT = 10
const MAX_DICE = 8

/** One side's melee dice, modifiers and hits against the other. */
function sideHits({ state, attacker, defender, seed, label, firstRoundBonus }) {
  const perDie = attacker.type === 'cavalry' ? 80 : 100
  const dice = Math.min(MAX_DICE, Math.max(1, Math.round(attacker.men / perDie)))

  let modifier = 0
  const hitArc = getHitArc(defender, { x: attacker.x, y: attacker.y })
  if (hitArc === 'flank') modifier += 1
  if (hitArc === 'rear') modifier += 2
  if (firstRoundBonus && attacker.formation === 'column' && defender.formation === 'line') modifier += 1
  if (sampleHeight(state.raster, attacker.x, attacker.y) > sampleHeight(state.raster, defender.x, defender.y)) {
    modifier += 1
  }
  if (getCoverLevel(state.map, { x: defender.x, y: defender.y }) === 'heavy') modifier -= 1
  if (attacker.status.disordered) modifier -= 1

  const rng = diceFor(seed, label)
  const rolls = rollD6Multiple(rng, dice)
  const hits = rolls.filter((roll) => roll + modifier >= 4).length
  return { dice, modifier, rolls, hits }
}

/**
 * @typedef {object} MeleeResult
 * @property {object} units - Updated copy of `state.units`.
 * @property {object} attackerRoll
 * @property {object} defenderRoll
 * @property {'attacker' | 'defender' | 'tie'} outcome
 * @property {string | null} loserId
 * @property {number} retreatIn - 0 if the round was a tie.
 * @property {boolean} contactResolved - False if a tie keeps the contact
 *   locked for the next Melee phase.
 */

/**
 * Resolves one round of melee between a contact's attacker and
 * defender.
 *
 * @param {object} state - A GameState, with `map`, `raster`.
 * @param {{attackerId: string, defenderId: string, round: number}} contact
 * @param {string} seed
 * @returns {MeleeResult}
 */
export function resolveMelee(state, contact, seed) {
  const units = { ...state.units }
  let attacker = { ...units[contact.attackerId], status: { ...units[contact.attackerId].status } }
  let defender = { ...units[contact.defenderId], status: { ...units[contact.defenderId].status } }

  const attackerRoll = sideHits({
    state,
    attacker,
    defender,
    seed,
    label: `melee:${attacker.id}`,
    firstRoundBonus: contact.round === 0,
  })
  const defenderRoll = sideHits({
    state,
    attacker: defender,
    defender: attacker,
    seed,
    label: `melee:${defender.id}`,
    firstRoundBonus: false,
  })

  defender.men = Math.max(0, defender.men - attackerRoll.hits * CASUALTY_PER_HIT)
  attacker.men = Math.max(0, attacker.men - defenderRoll.hits * CASUALTY_PER_HIT)
  defender.casualtiesThisPhase += attackerRoll.hits * CASUALTY_PER_HIT
  attacker.casualtiesThisPhase += defenderRoll.hits * CASUALTY_PER_HIT
  if (defender.men <= 0) defender.status.cohesion = 'destroyed'
  if (attacker.men <= 0) attacker.status.cohesion = 'destroyed'

  let outcome = 'tie'
  let loserId = null
  let winnerId = null
  let retreatIn = 0
  let contactResolved = false

  if (attackerRoll.hits !== defenderRoll.hits) {
    contactResolved = true
    const rng = diceFor(seed, `melee-retreat:${contact.attackerId}:${contact.defenderId}`)
    retreatIn = rollD6Multiple(rng, 1)[0]
    if (attackerRoll.hits > defenderRoll.hits) {
      outcome = 'attacker'
      loserId = defender.id
      winnerId = attacker.id
    } else {
      outcome = 'defender'
      loserId = attacker.id
      winnerId = defender.id
    }

    const loser = loserId === defender.id ? defender : attacker
    const winner = winnerId === defender.id ? defender : attacker
    if (loser.status.cohesion !== 'destroyed') {
      const dx = loser.x - winner.x
      const dy = loser.y - winner.y
      const length = Math.hypot(dx, dy) || 1
      loser.x += (dx / length) * retreatIn
      loser.y += (dy / length) * retreatIn
      loser.status.disordered = true
    }
    if (winner.type === 'cavalry' && loser.status.cohesion !== 'destroyed') {
      const pursueIn = Math.min(3, retreatIn)
      const dx = loser.x - winner.x
      const dy = loser.y - winner.y
      const length = Math.hypot(dx, dy) || 1
      winner.x += (dx / length) * pursueIn
      winner.y += (dy / length) * pursueIn
    }
  }

  units[attacker.id] = attacker
  units[defender.id] = defender

  return { units, attackerRoll, defenderRoll, outcome, loserId, retreatIn, contactResolved }
}
