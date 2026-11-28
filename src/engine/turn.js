/**
 * The phase machine: DESIGN.md section 4's `createGame`, `applyAction`,
 * `validateAction` and `legalActions`. A game turn is two player turns
 * (side A then B, "I go, you go"); each player turn runs Rally, Command,
 * Charge, Movement, Fire, Melee, Morale, End in order (section 8).
 *
 * Rally, Command, Melee and Morale have no player choices of their own
 * in this ruleset — entering one of those phases auto-resolves every
 * roll it calls for (with its own sub-seed per unit, so the whole batch
 * stays deterministic from the one seed `applyAction` was given) and
 * reports every roll as an event for the combat log. Charge, Movement
 * and Fire are where the active player actually acts.
 *
 * State is plain, JSON-serialisable data; nothing here touches the DOM,
 * canvas or React.
 */
import { normalizeMapFeatures, buildHeightRaster } from './terrain.js'
import { instantiateUnits } from './orbat.js'
import { distancePointToPolygon } from './geometry.js'
import { getUnitFootprint, getUnitFrontCentre } from './units.js'
import { eligibleShooters, resolveFireGroup, pickWeaponForShooter } from './fire.js'
import { resolveMelee } from './melee.js'
import { rollMoraleTest, applyMoraleResult, rollRally, applyRallyResult } from './morale.js'
import { rollCommand, wouldAdvanceTowardEnemy } from './command.js'
import { checkVictory } from './victory.js'
import { computePathCost, checkDestinationClear } from './movement.js'
import rules from './rules.js'

export const PHASE_ORDER = ['rally', 'command', 'charge', 'movement', 'fire', 'melee', 'morale', 'end']
const CHARGE_RANGE_IN = { infantry: 6, cavalry: 12, artillery: 6, leader: 6 }

/**
 * Creates a fresh GameState from a scenario definition.
 *
 * @param {object} scenario - A scenario definition (DESIGN.md section
 *   15): `map`, `forces`, `objectives`, `victory`, `turnLimit`,
 *   `firstSide`.
 * @returns {object} GameState.
 */
export function createGame(scenario) {
  const map = normalizeMapFeatures(scenario.map)
  const raster = buildHeightRaster(map)
  const units = {}
  for (const unit of instantiateUnits(scenario.forces)) {
    units[unit.id] = {
      ...unit,
      movedThisPhaseIn: 0,
      formationChangedThisTurn: false,
      commandFailed: false,
      firstVolleyUsed: false,
    }
  }
  const startingUnitCounts = { A: 0, B: 0 }
  for (const unit of Object.values(units)) {
    if (unit.type !== 'leader') startingUnitCounts[unit.side] += 1
  }

  const state = {
    scenario,
    map,
    raster,
    rules,
    units,
    startingUnitCounts,
    turn: 1,
    activeSide: scenario.firstSide ?? 'A',
    phase: PHASE_ORDER[0],
    pendingMelees: [],
    pendingMoraleTests: [],
    victory: null,
  }
  return enterPhase(state, 'init').state
}

/** Clones a unit with a shallow-cloned `status`/`flags` so callers can safely mutate the copy. */
function cloneUnit(unit) {
  return { ...unit, status: { ...unit.status }, flags: { ...unit.flags } }
}

/** Runs the auto-resolved rolls for whichever phase `state.phase` currently is. */
function enterPhase(state, seed) {
  if (state.phase === 'rally') return autoRally(state, seed)
  if (state.phase === 'command') return autoCommand(state, seed)
  if (state.phase === 'movement') return autoRoutMovement(state, seed)
  if (state.phase === 'melee') return autoMelee(state, seed)
  if (state.phase === 'morale') return autoMorale(state, seed)
  return { state, events: [{ type: 'PHASE_CHANGE', phase: state.phase, activeSide: state.activeSide }] }
}

/**
 * A routing unit has no choice of its own: DESIGN.md section 10.4 has it
 * flee at full speed away from the nearest enemy every Movement phase
 * until it rallies back to shaken or runs off the table edge (destroyed,
 * not captured — there is no capture in this ruleset). Runs once on
 * entering the Movement phase, before the active player manually moves
 * anything else.
 */
function autoRoutMovement(state) {
  const units = { ...state.units }
  const events = [{ type: 'PHASE_CHANGE', phase: 'movement', activeSide: state.activeSide }]

  for (const unit of Object.values(state.units)) {
    if (unit.side !== state.activeSide || unit.status.cohesion !== 'routing') continue
    const enemies = Object.values(state.units).filter((u) => u.side !== unit.side && u.status.cohesion !== 'destroyed')

    let dx = 0
    let dy = -1
    if (enemies.length > 0) {
      const nearest = enemies.reduce((closest, e) =>
        Math.hypot(e.x - unit.x, e.y - unit.y) < Math.hypot(closest.x - unit.x, closest.y - unit.y) ? e : closest,
      )
      dx = unit.x - nearest.x
      dy = unit.y - nearest.y
    }
    const length = Math.hypot(dx, dy) || 1
    const distance = formationAllowance(unit) || 6
    const destX = unit.x + (dx / length) * distance
    const destY = unit.y + (dy / length) * distance

    const updated = cloneUnit(unit)
    updated.flags.moved = true
    if (destX < 0 || destX > state.map.widthIn || destY < 0 || destY > state.map.heightIn) {
      updated.status.cohesion = 'destroyed'
      events.push({ type: 'UNIT_ROUTED_OFF_TABLE', unitId: unit.id, unitName: unit.name })
    } else {
      updated.x = destX
      updated.y = destY
      events.push({ type: 'ROUT_MOVE', unitId: unit.id, unitName: unit.name, destination: { x: destX, y: destY } })
    }
    units[unit.id] = updated
  }
  return { state: { ...state, units }, events }
}

function autoRally(state, seed) {
  const units = { ...state.units }
  const events = [{ type: 'PHASE_CHANGE', phase: 'rally', activeSide: state.activeSide }]
  for (const unit of Object.values(state.units)) {
    if (unit.side !== state.activeSide) continue
    if (unit.status.cohesion !== 'shaken' && unit.status.cohesion !== 'routing') continue
    const result = rollRally(state, unit, seed)
    units[unit.id] = applyRallyResult(cloneUnit(unit), result.passed)
    events.push({ type: 'RALLY_ROLL', unitId: unit.id, unitName: unit.name, ...result })
  }
  return { state: { ...state, units }, events }
}

function autoCommand(state, seed) {
  const units = { ...state.units }
  const events = [{ type: 'PHASE_CHANGE', phase: 'command', activeSide: state.activeSide }]
  for (const unit of Object.values(state.units)) {
    if (unit.side !== state.activeSide) continue
    const result = rollCommand(state, unit, seed)
    if (!result) continue
    units[unit.id] = { ...cloneUnit(unit), commandFailed: !result.passed }
    events.push({ type: 'COMMAND_ROLL', unitId: unit.id, unitName: unit.name, ...result })
  }
  return { state: { ...state, units }, events }
}

function autoMelee(state, seed) {
  let current = state
  const events = [{ type: 'PHASE_CHANGE', phase: 'melee', activeSide: state.activeSide }]
  const remainingContacts = []

  for (const contact of state.pendingMelees) {
    const result = resolveMelee(current, contact, seed)
    current = { ...current, units: result.units }
    events.push({
      type: 'MELEE_RESULT',
      attackerId: contact.attackerId,
      defenderId: contact.defenderId,
      round: contact.round,
      attackerRoll: result.attackerRoll,
      defenderRoll: result.defenderRoll,
      outcome: result.outcome,
      retreatIn: result.retreatIn,
    })
    if (result.contactResolved) {
      if (result.loserId && current.units[result.loserId].status.cohesion !== 'destroyed') {
        current = {
          ...current,
          pendingMoraleTests: [...current.pendingMoraleTests, { unitId: result.loserId, reason: 'melee' }],
        }
      }
    } else {
      remainingContacts.push({ ...contact, round: contact.round + 1 })
    }
  }
  current = { ...current, pendingMelees: remainingContacts }
  return { state: current, events }
}

function autoMorale(state, seed) {
  const units = { ...state.units }
  const events = [{ type: 'PHASE_CHANGE', phase: 'morale', activeSide: state.activeSide }]
  for (const test of state.pendingMoraleTests) {
    const unit = units[test.unitId]
    if (!unit || unit.status.cohesion === 'destroyed') continue
    const result = rollMoraleTest(state, unit, seed)
    units[unit.id] = applyMoraleResult(cloneUnit(unit), result.result)
    events.push({ type: 'MORALE_TEST', unitId: unit.id, unitName: unit.name, reason: test.reason, ...result })
  }
  return { state: { ...state, units, pendingMoraleTests: [] }, events }
}

/** Clears a side's per-turn flags and ephemeral counters at the end of its player turn. */
function clearTurnFlags(state, side) {
  const units = { ...state.units }
  for (const [id, unit] of Object.entries(state.units)) {
    if (unit.side !== side) continue
    units[id] = {
      ...unit,
      flags: { moved: false, fired: false, charged: false, rallied: false },
      movedThisPhaseIn: 0,
      formationChangedThisTurn: false,
      commandFailed: false,
      casualtiesThisPhase: 0,
    }
  }
  return { ...state, units }
}

function handleEndPhase(state, seed) {
  if (state.phase !== 'end') {
    const nextPhase = PHASE_ORDER[PHASE_ORDER.indexOf(state.phase) + 1]
    return enterPhase({ ...state, phase: nextPhase }, seed)
  }

  let next = clearTurnFlags(state, state.activeSide)
  const events = []

  const victory = checkVictory(next)
  if (victory) {
    next = { ...next, victory }
    events.push({ type: 'VICTORY', ...victory })
    return { state: next, events }
  }

  const nextSide = next.activeSide === 'A' ? 'B' : 'A'
  const turn = nextSide === (next.scenario.firstSide ?? 'A') ? next.turn + 1 : next.turn
  next = { ...next, activeSide: nextSide, turn, phase: PHASE_ORDER[0] }
  events.push({ type: 'TURN_CHANGE', turn: next.turn, activeSide: next.activeSide })

  const entered = enterPhase(next, seed)
  return { state: entered.state, events: [...events, ...entered.events] }
}

/** The movement allowance for a unit's current formation, in inches. */
function formationAllowance(unit) {
  return unit.move[unit.formation] ?? 0
}

function handleMove(state, action) {
  const unit = state.units[action.unitId]
  const fullPath = [{ x: unit.x, y: unit.y }, ...action.path]
  const destination = fullPath[fullPath.length - 1]
  const finalFacing = action.finalFacing ?? Math.atan2(destination.y - unit.y, destination.x - unit.x)

  const costResult = computePathCost({ map: state.map, raster: state.raster, unit, path: fullPath, finalFacing })
  const remaining = formationAllowance(unit) - unit.movedThisPhaseIn
  if (costResult.blocked || costResult.costIn > remaining) {
    return { state, events: [{ type: 'ACTION_REJECTED', action: 'MOVE', errors: ['Not enough movement, or the path is blocked.'] }] }
  }
  const clear = checkDestinationClear(state, unit, destination, finalFacing)
  if (!clear.ok) {
    return { state, events: [{ type: 'ACTION_REJECTED', action: 'MOVE', errors: [clear.reason] }] }
  }

  const updated = {
    ...cloneUnit(unit),
    x: destination.x,
    y: destination.y,
    facing: finalFacing,
    movedThisPhaseIn: unit.movedThisPhaseIn + costResult.costIn,
  }
  updated.flags.moved = true
  return {
    state: { ...state, units: { ...state.units, [unit.id]: updated } },
    events: [{ type: 'MOVE', unitId: unit.id, unitName: unit.name, costIn: costResult.costIn, destination }],
  }
}

function handleChangeFormation(state, action) {
  const unit = state.units[action.unitId]
  const oldAllowance = formationAllowance(unit)
  const cost = oldAllowance / 2
  if (unit.movedThisPhaseIn + cost > oldAllowance) {
    return {
      state,
      events: [{ type: 'ACTION_REJECTED', action: 'CHANGE_FORMATION', errors: ['Not enough movement left to change formation.'] }],
    }
  }

  const updated = {
    ...cloneUnit(unit),
    formation: action.formation,
    movedThisPhaseIn: unit.movedThisPhaseIn + cost,
    formationChangedThisTurn: true,
  }
  if (updated.type === 'artillery') updated.status.limbered = action.formation === 'limbered'
  return {
    state: { ...state, units: { ...state.units, [unit.id]: updated } },
    events: [{ type: 'CHANGE_FORMATION', unitId: unit.id, unitName: unit.name, formation: action.formation }],
  }
}

function handleFire(state, action, seed) {
  const legal = new Set(eligibleShooters(state, state.activeSide, action.targetId).map((s) => s.unitId))
  const shooterIds = action.shooterIds.filter((id) => legal.has(id))
  if (shooterIds.length === 0) {
    return { state, events: [{ type: 'ACTION_REJECTED', action: 'FIRE', errors: ['No eligible shooters for that target.'] }] }
  }

  const result = resolveFireGroup(state, shooterIds, action.targetId, seed)
  let next = { ...state, units: result.units }
  if (result.moraleQueued) {
    next = { ...next, pendingMoraleTests: [...next.pendingMoraleTests, { unitId: action.targetId, reason: 'fire' }] }
  }
  return {
    state: next,
    events: [
      {
        type: 'FIRE_RESULT',
        targetId: action.targetId,
        targetName: state.units[action.targetId].name,
        shooterResults: result.shooterResults,
        totalHits: result.totalHits,
        totalCasualtyMen: result.totalCasualtyMen,
      },
    ],
  }
}

/** Adjusts a morale-test total by a flat modifier not covered by the shared rule set (the cavalry-vs-square -1). */
function reapplyMoraleWithModifier(baseResult, extraModifier) {
  const total = baseResult.total + extraModifier
  const result = total >= 4 ? 'pass' : total >= 2 ? 'shaken' : 'routing'
  return { ...baseResult, total, result }
}

function handleDeclareCharge(state, action, seed) {
  let next = state
  const events = []
  const charger = cloneUnit(state.units[action.chargerId])
  const target = cloneUnit(state.units[action.targetId])

  if (!target.flags.fired && target.weapons.length > 0) {
    const chargerPoint = getUnitFrontCentre(charger)
    const distanceIn = distancePointToPolygon(chargerPoint, getUnitFootprint(target))
    const defensiveWeapon = pickWeaponForShooter(target, distanceIn)
    if (defensiveWeapon?.band.name === 'Close') {
      const fireResult = resolveFireGroup(next, [target.id], charger.id, seed)
      next = { ...next, units: fireResult.units }
      events.push({
        type: 'FIRE_RESULT',
        reason: 'defensive',
        targetId: charger.id,
        targetName: charger.name,
        shooterResults: fireResult.shooterResults,
        totalHits: fireResult.totalHits,
        totalCasualtyMen: fireResult.totalCasualtyMen,
      })
      const updatedCharger = cloneUnit(next.units[charger.id])
      if (updatedCharger.status.cohesion === 'destroyed') {
        return { state: next, events }
      }
      if (fireResult.moraleQueued) {
        const baseTest = rollMoraleTest(next, updatedCharger, seed)
        const finalCharger = applyMoraleResult(updatedCharger, baseTest.result)
        next = { ...next, units: { ...next.units, [charger.id]: finalCharger } }
        events.push({ type: 'MORALE_TEST', unitId: charger.id, unitName: charger.name, reason: 'defensive-fire', ...baseTest })
        if (baseTest.result !== 'pass') {
          const origin = { x: state.units[charger.id].x, y: state.units[charger.id].y }
          const halfway = { x: (origin.x + target.x) / 2, y: (origin.y + target.y) / 2 }
          const halted = { ...finalCharger, x: halfway.x, y: halfway.y, flags: { ...finalCharger.flags, charged: true } }
          next = { ...next, units: { ...next.units, [charger.id]: halted } }
          events.push({ type: 'CHARGE_HALTED', unitId: charger.id, unitName: charger.name })
          return { state: next, events }
        }
      }
    }
  }

  const liveCharger = next.units[charger.id]
  const liveTarget = next.units[target.id]

  if (liveTarget.formation === 'square' && liveCharger.type === 'cavalry') {
    const baseTest = rollMoraleTest(next, liveCharger, seed)
    const adjusted = reapplyMoraleWithModifier(baseTest, -1)
    const finalCharger = applyMoraleResult(cloneUnit(liveCharger), adjusted.result)
    next = { ...next, units: { ...next.units, [charger.id]: finalCharger } }
    events.push({ type: 'MORALE_TEST', unitId: charger.id, unitName: charger.name, reason: 'charging-square', ...adjusted })
    if (adjusted.result !== 'pass') {
      events.push({ type: 'CHARGE_HALTED', unitId: charger.id, unitName: charger.name })
      const halted = { ...finalCharger, flags: { ...finalCharger.flags, charged: true } }
      next = { ...next, units: { ...next.units, [charger.id]: halted } }
      return { state: next, events }
    }
  }

  const contactCharger = next.units[charger.id]
  const contactTarget = next.units[target.id]
  const targetFootprint = getUnitFootprint(contactTarget)
  const nearestPoint = closestFootprintPoint(targetFootprint, { x: contactCharger.x, y: contactCharger.y })
  const dx = nearestPoint.x - contactTarget.x
  const dy = nearestPoint.y - contactTarget.y
  const facing = Math.atan2(dy, dx) + Math.PI

  const movedCharger = {
    ...cloneUnit(contactCharger),
    x: nearestPoint.x,
    y: nearestPoint.y,
    facing,
  }
  movedCharger.flags.charged = true
  next = { ...next, units: { ...next.units, [charger.id]: movedCharger } }

  const cavalryBonusDice =
    movedCharger.type === 'cavalry' && ['line', 'column'].includes(contactTarget.formation)
      ? Math.round(movedCharger.men / 100)
      : 0
  next = {
    ...next,
    pendingMelees: [
      ...next.pendingMelees,
      { attackerId: charger.id, defenderId: target.id, round: 0, cavalryBonusDice },
    ],
  }
  events.push({ type: 'CHARGE_CONTACT', attackerId: charger.id, defenderId: target.id })
  return { state: next, events }
}

/** The point on a polygon's boundary nearest to a given point (for aligning a charger to its target's face). */
function closestFootprintPoint(polygon, point) {
  let best = polygon[0]
  let bestDist = Infinity
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[j]
    const b = polygon[i]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const lengthSq = dx * dx + dy * dy
    let t = lengthSq === 0 ? 0 : ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSq
    t = Math.max(0, Math.min(1, t))
    const projX = a.x + t * dx
    const projY = a.y + t * dy
    const dist = Math.hypot(point.x - projX, point.y - projY)
    if (dist < bestDist) {
      bestDist = dist
      best = { x: projX, y: projY }
    }
  }
  return best
}

/**
 * Checks whether an action is legal in the current state, without
 * applying it.
 *
 * @param {object} state - A GameState.
 * @param {object} action - `{type, ...}`.
 * @returns {{ok: boolean, errors: string[]}}
 */
export function validateAction(state, action) {
  const errors = []
  if (state.victory) {
    return { ok: false, errors: ['The game has ended.'] }
  }

  if (action.type === 'END_PHASE') return { ok: true, errors: [] }

  if (action.type === 'MOVE') {
    const unit = state.units[action.unitId]
    if (state.phase !== 'movement') errors.push('Units can only move in the Movement phase.')
    if (!unit) errors.push('Unknown unit.')
    else {
      if (unit.side !== state.activeSide) errors.push('Not your unit.')
      if (unit.flags.moved || unit.flags.charged) errors.push('This unit has already acted this phase.')
      if (unit.status.cohesion === 'routing') errors.push('A routing unit moves automatically, away from the enemy.')
      if (unit.commandFailed && action.path?.length && wouldAdvanceTowardEnemy(state, unit, action.path[action.path.length - 1])) {
        errors.push('This unit failed its command roll and cannot advance toward the enemy this turn.')
      }
    }
    return { ok: errors.length === 0, errors }
  }

  if (action.type === 'CHANGE_FORMATION') {
    const unit = state.units[action.unitId]
    if (state.phase !== 'movement') errors.push('Formation can only change in the Movement phase.')
    if (!unit) errors.push('Unknown unit.')
    else {
      if (unit.side !== state.activeSide) errors.push('Not your unit.')
      if (unit.flags.moved) errors.push('Formation changes must happen before the unit moves.')
      if (!unit.availableFormations.includes(action.formation)) errors.push(`${unit.name} cannot use that formation.`)
    }
    return { ok: errors.length === 0, errors }
  }

  if (action.type === 'FIRE') {
    if (state.phase !== 'fire') errors.push('Units can only fire in the Fire phase.')
    const target = state.units[action.targetId]
    if (!target) errors.push('Unknown target.')
    else if (target.side === state.activeSide) errors.push('Cannot fire on a friendly unit.')
    if (!action.shooterIds?.length) errors.push('Select at least one shooter.')
    return { ok: errors.length === 0, errors }
  }

  if (action.type === 'DECLARE_CHARGE') {
    const charger = state.units[action.chargerId]
    const target = state.units[action.targetId]
    if (state.phase !== 'charge') errors.push('Charges can only be declared in the Charge phase.')
    if (!charger) errors.push('Unknown charger.')
    if (!target) errors.push('Unknown target.')
    if (charger && target) {
      if (charger.side !== state.activeSide) errors.push('Not your unit.')
      if (target.side === charger.side) errors.push('Cannot charge a friendly unit.')
      if (charger.flags.charged || charger.flags.fired || charger.flags.moved) errors.push('This unit has already acted this phase.')
      if (charger.formationChangedThisTurn) errors.push('A unit that changed formation cannot charge this turn.')
      const maxRange = CHARGE_RANGE_IN[charger.type] ?? 6
      const dist = distancePointToPolygon(getUnitFrontCentre(charger), getUnitFootprint(target))
      if (dist > maxRange) errors.push(`Out of charge range (max ${maxRange}in).`)
    }
    return { ok: errors.length === 0, errors }
  }

  return { ok: false, errors: [`Unknown action type "${action.type}".`] }
}

/**
 * Applies an action to a state, returning the new state and the events
 * it generated (for the dice panel and combat log). Invalid actions
 * leave the state unchanged and return a single `ACTION_REJECTED` event.
 *
 * @param {object} state - A GameState.
 * @param {object} action - `{type, ...}`.
 * @param {string} seed - This action's seed; every dice roll it causes
 *   derives from it via `diceFor`.
 * @returns {{state: object, events: object[]}}
 */
export function applyAction(state, action, seed) {
  const validation = validateAction(state, action)
  if (!validation.ok) {
    return { state, events: [{ type: 'ACTION_REJECTED', action: action.type, errors: validation.errors }] }
  }
  if (action.type === 'END_PHASE') return handleEndPhase(state, seed)
  if (action.type === 'MOVE') return handleMove(state, action, seed)
  if (action.type === 'CHANGE_FORMATION') return handleChangeFormation(state, action, seed)
  if (action.type === 'FIRE') return handleFire(state, action, seed)
  if (action.type === 'DECLARE_CHARGE') return handleDeclareCharge(state, action, seed)
  return { state, events: [{ type: 'ACTION_REJECTED', action: action.type, errors: ['Unknown action type.'] }] }
}

/**
 * A simplified set of legal-action hints for the current phase and
 * side: which units can still move, which enemy targets have at least
 * one eligible shooter, and which charges are in range. Used by the UI
 * for hints and will be used by the AI from Phase 4 onward.
 *
 * @param {object} state - A GameState.
 * @param {string} side
 * @returns {object[]}
 */
export function legalActions(state, side) {
  if (state.activeSide !== side || state.victory) return []
  const actions = [{ type: 'END_PHASE' }]
  const mine = Object.values(state.units).filter((u) => u.side === side && u.status.cohesion !== 'destroyed')
  const enemies = Object.values(state.units).filter((u) => u.side !== side && u.status.cohesion !== 'destroyed')

  if (state.phase === 'movement') {
    for (const unit of mine) {
      if (unit.flags.moved || unit.flags.charged) continue
      actions.push({ type: 'MOVE_HINT', unitId: unit.id, remainingIn: formationAllowance(unit) - unit.movedThisPhaseIn })
    }
  } else if (state.phase === 'fire') {
    for (const target of enemies) {
      const shooters = eligibleShooters(state, side, target.id)
      if (shooters.length) actions.push({ type: 'FIRE_HINT', targetId: target.id, shooters })
    }
  } else if (state.phase === 'charge') {
    for (const unit of mine) {
      if (unit.flags.charged || unit.flags.fired || unit.flags.moved || unit.formationChangedThisTurn) continue
      const maxRange = CHARGE_RANGE_IN[unit.type] ?? 6
      for (const target of enemies) {
        const dist = distancePointToPolygon(getUnitFrontCentre(unit), getUnitFootprint(target))
        if (dist <= maxRange) actions.push({ type: 'CHARGE_HINT', chargerId: unit.id, targetId: target.id })
      }
    }
  }
  return actions
}

/**
 * @typedef {object} NextPhaseInfo
 * @property {string} phase
 * @property {number} turn
 * @property {string} activeSide
 * @property {object | null} winner - Set if this transition ends the
 *   game (section 10.5).
 */

/**
 * What `state.phase`/`turn`/`activeSide` (and possibly `victory`) would
 * become after an `END_PHASE` action, without applying one. Phase order
 * itself, and which side's turn comes next, are both fully determined by
 * the state the engine already holds — none of it depends on the dice an
 * `END_PHASE` might go on to roll while auto-resolving the phase it
 * enters (section 8's Rally/Command/Melee/Morale), since those dice only
 * change which units are shaken or how many casualties they've taken,
 * never the phase/turn/side bookkeeping itself.
 *
 * This is what makes PvP's server-seeded action flow (DESIGN.md section
 * 13.6) work: the submitting client must tell the server what the next
 * phase/turn/side are *before* the server has issued a seed for this
 * action, so the server can enforce whose turn it is next — and this
 * function proves that prediction never needs one.
 *
 * @param {object} state - A GameState.
 * @returns {NextPhaseInfo}
 */
export function peekNextPhase(state) {
  if (state.phase !== 'end') {
    return {
      phase: PHASE_ORDER[PHASE_ORDER.indexOf(state.phase) + 1],
      turn: state.turn,
      activeSide: state.activeSide,
      winner: null,
    }
  }

  const victory = checkVictory(state)
  if (victory) {
    return { phase: 'end', turn: state.turn, activeSide: state.activeSide, winner: victory }
  }

  const nextSide = state.activeSide === 'A' ? 'B' : 'A'
  const turn = nextSide === (state.scenario.firstSide ?? 'A') ? state.turn + 1 : state.turn
  return { phase: PHASE_ORDER[0], turn, activeSide: nextSide, winner: null }
}
