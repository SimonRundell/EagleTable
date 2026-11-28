/**
 * Scoring heuristics for the computer opponent (DESIGN.md section 12.2).
 * Each function returns a plain number, higher is better, so
 * `marshal.js` can compare candidate actions without caring how any one
 * score was worked out. Kept separately tunable, as the brief asks:
 * these are deliberately simple and readable rather than "optimal".
 *
 * Pure data in, data out: reads a GameState, never mutates it, no DOM.
 */
import { distancePointToPolygon } from '../engine/geometry.js'
import { getUnitFootprint, getUnitFrontCentre } from '../engine/units.js'
import { getCoverLevel, getHitArc, pickWeaponForShooter } from '../engine/fire.js'
import { getWeapon } from '../engine/rules.js'
import { sampleHeight } from '../engine/terrain.js'
import { isWithinCommandRadius } from '../engine/morale.js'

/**
 * Objectives not already held (uncontested) by `side`, nearest first.
 *
 * @param {object} state
 * @param {string} side
 * @returns {object[]}
 */
export function unclaimedObjectives(state, side) {
  const objectives = state.scenario.objectives ?? []
  return objectives.filter((obj) => {
    const nearby = { A: 0, B: 0 }
    for (const unit of Object.values(state.units)) {
      if (unit.status.cohesion === 'destroyed') continue
      if (Math.hypot(unit.x - obj.x, unit.y - obj.y) <= 6) nearby[unit.side] += 1
    }
    return !(nearby[side] > 0 && nearby[side === 'A' ? 'B' : 'A'] === 0)
  })
}

/**
 * How attractive moving to `point` is, purely from objective-seeking:
 * higher the closer it gets a unit to the nearest objective its side
 * doesn't already hold uncontested.
 *
 * @param {object} state
 * @param {string} side
 * @param {{x: number, y: number}} point
 * @returns {number}
 */
export function objectivePull(state, side, point) {
  const targets = unclaimedObjectives(state, side)
  if (targets.length === 0) return 0
  const nearest = targets.reduce((best, obj) => {
    const d = Math.hypot(obj.x - point.x, obj.y - point.y)
    return d < best.d ? { obj, d } : best
  }, { obj: targets[0], d: Infinity })
  return -nearest.d
}

/**
 * A light terrain preference for a candidate point: cover and a touch of
 * high ground are worth something, consistent with section 12.2's
 * "prefer cover and high ground for defence".
 *
 * @param {object} state
 * @param {{x: number, y: number}} point
 * @returns {number}
 */
export function terrainScore(state, point) {
  const cover = getCoverLevel(state.map, point)
  const coverScore = cover === 'heavy' ? 2 : cover === 'light' ? 1 : 0
  const elevationScore = sampleHeight(state.raster, point.x, point.y) / 20
  return coverScore + elevationScore
}

/**
 * Rewards staying within the parent leader's command radius (so the unit
 * keeps acting freely next turn) over drifting out of it.
 *
 * @param {object} state
 * @param {object} unit
 * @param {{x: number, y: number}} point
 * @returns {number}
 */
export function cohesionScore(state, unit, point) {
  if (!unit.parentId) return 0
  const leader = state.units[unit.parentId]
  if (!leader || leader.status.cohesion === 'destroyed') return 0
  const radius = state.rules.formations.leader.default.commandRadiusIn ?? 12
  const wasIn = isWithinCommandRadius(state, unit)
  const willBeIn = Math.hypot(point.x - leader.x, point.y - leader.y) <= radius
  if (willBeIn) return 1
  return wasIn ? -1 : 0
}

/**
 * A rough expected-casualties estimate for a group of shooters against a
 * target: each shooter's dice times its rough hit probability (treating
 * modifiers as already folded into the band choice, not recomputed here
 * — this is a planning estimate, not the real resolution), times its
 * weapon's casualty-per-hit.
 *
 * @param {object} state
 * @param {string[]} shooterIds
 * @param {object} target
 * @returns {number} Estimated casualties.
 */
export function fireValue(state, shooterIds, target) {
  let total = 0
  const targetFootprint = getUnitFootprint(target)
  for (const id of shooterIds) {
    const shooter = state.units[id]
    const distanceIn = distancePointToPolygon(getUnitFrontCentre(shooter), targetFootprint)
    const picked = pickWeaponForShooter(shooter, distanceIn)
    if (!picked) continue
    const weapon = getWeapon(picked.weaponId)
    const hitNumber = state.rules.hitNumbers[picked.band.name]
    const diceCount = weapon.diceMode === 'perGunX2' ? shooter.men * 2 : weapon.diceMode === 'perGun' ? shooter.men : Math.max(1, Math.round(shooter.men / 100))
    const hitProbability = Math.max(1, 7 - hitNumber) / 6
    total += diceCount * hitProbability * weapon.casualtyPerHit
  }
  return total
}

/**
 * Whether a target is a good charge for cavalry specifically: formed
 * infantry in line or column (not square) is vulnerable to the charge
 * bonus; square is dangerous instead.
 *
 * @param {object} charger
 * @param {object} target
 * @param {object} [options]
 * @param {boolean} [options.useFlankBonus] - Recruit difficulty ignores
 *   flank and rear attacks when sizing up a charge (DESIGN.md section
 *   12.3); Veteran and Marshal use it.
 * @returns {number}
 */
export function chargeValue(charger, target, { useFlankBonus = true } = {}) {
  let score = 0
  if (charger.type === 'cavalry') {
    if (target.formation === 'square') score -= 4
    else if (['line', 'column'].includes(target.formation)) score += 3
  }
  if (useFlankBonus) {
    const arc = getHitArc(target, { x: charger.x, y: charger.y })
    if (arc === 'rear') score += 3
    else if (arc === 'flank') score += 1.5
  }
  if (target.status.cohesion === 'shaken') score += 1
  if (target.status.disordered) score += 1
  if (target.weapons.length === 0) score += 1
  return score
}

/**
 * The formation a unit should prefer right now: square if cavalry could
 * reach it within one charge, column while it's still advancing well
 * clear of the enemy, line once it's close enough to matter for fire or
 * defence. Infantry only; other types keep their current formation.
 *
 * @param {object} state
 * @param {object} unit
 * @returns {string}
 */
export function desiredFormation(state, unit) {
  if (unit.type !== 'infantry' || !unit.availableFormations.includes('square')) return unit.formation

  const enemyCavalry = Object.values(state.units).filter(
    (u) => u.side !== unit.side && u.type === 'cavalry' && u.status.cohesion !== 'destroyed',
  )
  const threatened = enemyCavalry.some((cav) => Math.hypot(cav.x - unit.x, cav.y - unit.y) <= 18)
  if (threatened) return 'square'

  const nearestEnemyDist = Math.min(
    Infinity,
    ...Object.values(state.units)
      .filter((u) => u.side !== unit.side && u.status.cohesion !== 'destroyed')
      .map((e) => Math.hypot(e.x - unit.x, e.y - unit.y)),
  )
  if (nearestEnemyDist > 20) return 'column'
  return 'line'
}
