/**
 * The engine's public surface (DESIGN.md section 4). Everything else in
 * `src/engine/` is an implementation detail; UI code, the AI (Phase 4)
 * and, eventually, networking (Phase 5) should only need what's
 * re-exported here.
 */
export { createGame, applyAction, validateAction, legalActions, peekNextPhase, PHASE_ORDER } from './turn.js'
export { diceFor } from './rng.js'
export { stateHash } from './hash.js'
export { eligibleShooters } from './fire.js'
export { getUnitFootprint, getUnitFrontCentre } from './units.js'
export { getNationStyle } from './rules.js'
