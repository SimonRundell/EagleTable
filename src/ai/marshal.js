/**
 * The computer opponent's driver (DESIGN.md section 12.1): for the
 * active phase, look at what the engine's own `legalActions` says is
 * possible, score the candidates with `evaluators.js`, and return the
 * single best action — or null once nothing left is worth doing, which
 * tells the caller to issue `END_PHASE`. Only ever produces actions
 * through the same `legalActions`/`validateAction`/`applyAction` path a
 * human uses; it never reaches into state a player wouldn't have.
 *
 * Difficulty (section 12.3) tunes three things: how much random error to
 * add to scores (Recruit), whether the flank/rear charge bonus is used
 * at all (Recruit ignores it), and how proactively a unit forms square
 * against a distant cavalry threat (Recruit only reacts once a charge is
 * already in range; Veteran and Marshal react a charge-move earlier).
 * Marshal additionally gives a small bonus to a fire target that would
 * trigger the grand battery bonus (section 9.4), as "coordinates grand
 * batteries" in section 12.3 asks for. Full minimax lookahead is not
 * implemented — see the README for why.
 *
 * Pure data in, data out: no canvas, no DOM, no React.
 */
import { legalActions } from '../engine/turn.js'
import { computePathCost, checkDestinationClear } from '../engine/movement.js'
import { wouldAdvanceTowardEnemy } from '../engine/command.js'
import { getWeapon } from '../engine/rules.js'
import { unclaimedObjectives, chargeValue, fireValue, desiredFormation } from './evaluators.js'

const DIFFICULTY_PROFILES = {
  recruit: { errorMagnitude: 3, useFlankBonus: false, squareReactionIn: 12, coordinateGrandBattery: false },
  veteran: { errorMagnitude: 0, useFlankBonus: true, squareReactionIn: 18, coordinateGrandBattery: false },
  marshal: { errorMagnitude: 0, useFlankBonus: true, squareReactionIn: 18, coordinateGrandBattery: true },
}

function profileFor(difficulty) {
  return DIFFICULTY_PROFILES[difficulty] ?? DIFFICULTY_PROFILES.veteran
}

function noise(profile, scale = 1) {
  return profile.errorMagnitude ? (Math.random() * 2 - 1) * profile.errorMagnitude * scale : 0
}

/**
 * The best charge to declare this step, or null if none clears the
 * "clearly advantageous" bar.
 */
function planCharge(state, side, profile) {
  const candidates = legalActions(state, side).filter((a) => a.type === 'CHARGE_HINT')
  let best = null
  for (const candidate of candidates) {
    const charger = state.units[candidate.chargerId]
    const target = state.units[candidate.targetId]
    let score = chargeValue(charger, target, { useFlankBonus: profile.useFlankBonus })
    if (!target.flags.fired && target.weapons.length > 0) {
      score -= fireValue(state, [target.id], charger) * 0.05
    }
    score += noise(profile)
    if (!best || score > best.score) {
      best = { action: { type: 'DECLARE_CHARGE', chargerId: candidate.chargerId, targetId: candidate.targetId }, score }
    }
  }
  const CHARGE_THRESHOLD = 2
  return best && best.score > CHARGE_THRESHOLD ? best : null
}

/**
 * The best (highest expected-casualty) group fire this step: every
 * eligible shooter pools onto one target rather than splitting, per
 * section 9.4 and 12.2.
 */
function planFire(state, side, profile) {
  const hints = legalActions(state, side).filter((a) => a.type === 'FIRE_HINT')
  let best = null
  for (const hint of hints) {
    const target = state.units[hint.targetId]
    const shooterIds = hint.shooters.map((s) => s.unitId)
    let score = fireValue(state, shooterIds, target)

    if (profile.coordinateGrandBattery) {
      const artillery = shooterIds
        .map((id) => state.units[id])
        .filter((u) => u.type === 'artillery' && u.weapons.some((w) => w === 'footGun6' || w === 'footGun12'))
      const clustered =
        artillery.length >= 3 &&
        artillery.every((a) => artillery.every((b) => a.id === b.id || Math.hypot(a.x - b.x, a.y - b.y) <= 3))
      if (clustered) score += 15
    }

    score += noise(profile, 5)
    if (!best || score > best.score) best = { action: { type: 'FIRE', shooterIds, targetId: hint.targetId }, score }
  }
  return best
}

/** The unit's own current formation's move allowance, in inches. */
function formationAllowance(unit) {
  return unit.move[unit.formation] ?? 0
}

/** Where a unit not already engaged should head: the nearest objective its side doesn't hold, or the nearest enemy if none are left. */
function pickMovementTarget(state, unit, side) {
  if (unit.type === 'artillery') return null

  const weaponMaxRange = unit.weapons.length
    ? Math.max(...getWeapon(unit.weapons[0]).bands.map((b) => b.maxIn))
    : 0
  const enemies = Object.values(state.units).filter((u) => u.side !== side && u.status.cohesion !== 'destroyed')
  // Already within weapon range of somebody: better to hold and fire next phase than to keep closing.
  const alreadyInRange =
    weaponMaxRange > 0 && enemies.some((e) => Math.hypot(e.x - unit.x, e.y - unit.y) <= weaponMaxRange)
  if (alreadyInRange) return null

  const objectives = unclaimedObjectives(state, side)
  if (objectives.length > 0) {
    return objectives.reduce((best, o) => {
      const d = Math.hypot(o.x - unit.x, o.y - unit.y)
      return d < best.d ? { x: o.x, y: o.y, d } : best
    }, { x: objectives[0].x, y: objectives[0].y, d: Infinity })
  }
  if (enemies.length === 0) return null
  return enemies.reduce((best, e) => {
    const d = Math.hypot(e.x - unit.x, e.y - unit.y)
    return d < best.d ? { x: e.x, y: e.y, d } : best
  }, { x: enemies[0].x, y: enemies[0].y, d: Infinity })
}

/**
 * A legal destination for a unit, as far as possible toward its chosen
 * target within its remaining movement, or null if it has nowhere
 * useful (or legal) to go.
 */
function chooseMoveDestination(state, unit, side) {
  const remaining = formationAllowance(unit) - unit.movedThisPhaseIn
  if (remaining <= 0.1) return null

  const target = pickMovementTarget(state, unit, side)
  if (!target) return null

  const dx = target.x - unit.x
  const dy = target.y - unit.y
  const dist = Math.hypot(dx, dy)
  if (dist < 0.5) return null

  // Section 8.1: a unit that failed its command roll cannot advance
  // toward the enemy this turn. Its only movement targets are
  // objectives and enemies, both of which this unit's natural path
  // would advance toward — so it simply holds position instead of
  // offering a move the engine would just reject every time.
  if (unit.commandFailed && wouldAdvanceTowardEnemy(state, unit, target)) return null

  const dirX = dx / dist
  const dirY = dy / dist
  const facing = Math.atan2(dy, dx)
  const travel = Math.min(remaining, dist)

  for (const fraction of [1, 0.85, 0.7, 0.5, 0.35, 0.2, 0.1]) {
    const tryDist = travel * fraction
    if (tryDist < 0.25) continue
    const point = { x: unit.x + dirX * tryDist, y: unit.y + dirY * tryDist }
    const cost = computePathCost({
      map: state.map,
      raster: state.raster,
      unit,
      path: [{ x: unit.x, y: unit.y }, point],
      finalFacing: facing,
    })
    if (cost.blocked || cost.costIn > remaining) continue
    if (!checkDestinationClear(state, unit, point, facing).ok) continue
    return { point, facing }
  }
  return null
}

/** The first unit (in table order) with a useful formation change or move left to make, or null. */
function planMovement(state, side, profile) {
  const units = Object.values(state.units).filter(
    (u) => u.side === side && u.type !== 'leader' && u.status.cohesion !== 'destroyed' && !u.flags.moved && !u.flags.charged,
  )

  for (const unit of units) {
    if (unit.status.cohesion === 'routing') continue // the engine auto-moves routing units already

    if (!unit.formationChangedThisTurn) {
      const squareRange = profile.squareReactionIn
      const threatened = Object.values(state.units).some(
        (e) =>
          e.side !== side &&
          e.type === 'cavalry' &&
          e.status.cohesion !== 'destroyed' &&
          Math.hypot(e.x - unit.x, e.y - unit.y) <= squareRange,
      )
      const desired = threatened ? 'square' : desiredFormation(state, unit)
      if (desired !== unit.formation && unit.availableFormations.includes(desired)) {
        return { action: { type: 'CHANGE_FORMATION', unitId: unit.id, formation: desired }, score: 1 }
      }
    }

    const destination = chooseMoveDestination(state, unit, side)
    if (destination) {
      return {
        action: { type: 'MOVE', unitId: unit.id, path: [destination.point], finalFacing: destination.facing },
        score: 1,
      }
    }
  }
  return null
}

/**
 * The next action the AI should take for `side` in the current phase, or
 * null if nothing is left to do (the caller should then dispatch
 * `END_PHASE`). Rally, Command, Melee and Morale auto-resolve in this
 * ruleset (DESIGN.md section 8), so there is nothing for the AI to
 * decide in those phases either.
 *
 * @param {object} state - A GameState.
 * @param {string} side - The AI's side.
 * @param {'recruit' | 'veteran' | 'marshal'} [difficulty]
 * @returns {{action: object, score: number} | null}
 */
export function planAiStep(state, side, difficulty = 'veteran') {
  const profile = profileFor(difficulty)
  if (state.phase === 'charge') return planCharge(state, side, profile)
  if (state.phase === 'movement') return planMovement(state, side, profile)
  if (state.phase === 'fire') return planFire(state, side, profile)
  return null
}
