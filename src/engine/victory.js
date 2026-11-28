/**
 * Victory conditions, per DESIGN.md section 10.5: objectives scored at
 * game end, a point per broken enemy battalion or battery, and an
 * immediate loss if an army's broken units pass its break point.
 *
 * Pure data in, data out: no canvas, no DOM.
 */

const OBJECTIVE_HOLD_RADIUS_IN = 3

/** Which side (if either) holds an objective: present and uncontested within the hold radius. */
function objectiveHolder(state, objective) {
  const nearby = { A: 0, B: 0 }
  for (const unit of Object.values(state.units)) {
    if (unit.status.cohesion === 'destroyed') continue
    if (Math.hypot(unit.x - objective.x, unit.y - objective.y) <= OBJECTIVE_HOLD_RADIUS_IN) {
      nearby[unit.side] += 1
    }
  }
  if (nearby.A > 0 && nearby.B === 0) return 'A'
  if (nearby.B > 0 && nearby.A === 0) return 'B'
  return null
}

/** Combat units (not leaders) destroyed or routing, per side. */
function brokenUnitCount(state, side) {
  return Object.values(state.units).filter(
    (u) => u.side === side && u.type !== 'leader' && (u.status.cohesion === 'destroyed' || u.status.cohesion === 'routing'),
  ).length
}

/**
 * @param {object} state - A GameState.
 * @returns {{A: number, B: number}} Each side's score: points per
 *   held objective plus a point per broken enemy unit.
 */
export function computeScores(state) {
  const victoryRules = state.scenario.victory ?? {}
  const scores = { A: 0, B: 0 }

  for (const objective of state.scenario.objectives ?? []) {
    const holder = objectiveHolder(state, objective)
    if (holder) scores[holder] += objective.points ?? victoryRules.pointsPerObjectiveHeld ?? 3
  }
  for (const side of ['A', 'B']) {
    const enemySide = side === 'A' ? 'B' : 'A'
    scores[side] += brokenUnitCount(state, enemySide) * (victoryRules.pointsPerEnemyUnitBroken ?? 1)
  }
  return scores
}

/**
 * @typedef {object} VictoryResult
 * @property {'A' | 'B' | 'draw'} winner
 * @property {'breakpoint' | 'turnLimit'} reason
 * @property {{A: number, B: number}} scores
 */

/**
 * Checks whether the game has ended: either army's broken units have
 * passed its break point (an immediate loss), or the scenario's turn
 * limit has been reached (scored by objectives and broken enemy units).
 *
 * @param {object} state - A GameState.
 * @returns {VictoryResult | null} Null if the game continues.
 */
export function checkVictory(state) {
  const breakPointPercent = state.scenario.victory?.breakPointPercent ?? 50

  for (const side of ['A', 'B']) {
    const total = state.startingUnitCounts[side]
    if (total > 0 && (brokenUnitCount(state, side) / total) * 100 > breakPointPercent) {
      return { winner: side === 'A' ? 'B' : 'A', reason: 'breakpoint', scores: computeScores(state) }
    }
  }

  if (state.turn > state.scenario.turnLimit) {
    const scores = computeScores(state)
    const winner = scores.A > scores.B ? 'A' : scores.B > scores.A ? 'B' : 'draw'
    return { winner, reason: 'turnLimit', scores }
  }

  return null
}
