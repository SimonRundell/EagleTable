/**
 * Fire resolution: range, arc, line of sight and group fire, per
 * DESIGN.md section 9. `eligibleShooters` finds who can shoot at a
 * declared target; `resolveFireGroup` rolls the dice and returns both
 * the new unit states and an event per shooter detailed enough for the
 * dice panel and combat log to show the full working.
 *
 * Pure data in, data out: no canvas, no DOM.
 */
import { pointInPolygon, distancePointToPolygon } from './geometry.js'
import { getUnitFootprint, getUnitFrontCentre, isPointInUnitArc } from './units.js'
import { getWeapon, getRangeBand } from './rules.js'
import { hasLineOfSight } from './los.js'
import { diceFor, rollD6Multiple } from './rng.js'

const COVER_TYPES = { woods: 'heavy', building: 'heavy', brush: 'light' }

/**
 * The terrain cover a point sits in, for the -1 (light) / -1-and-halve-dice
 * (heavy) fire modifiers in DESIGN.md section 6.2.
 *
 * @param {object} map
 * @param {{x: number, y: number}} point
 * @returns {'none' | 'light' | 'heavy'}
 */
export function getCoverLevel(map, point) {
  for (const feature of map.features ?? []) {
    const cover = COVER_TYPES[feature.type]
    if (cover && pointInPolygon(point, feature.polygon)) return cover
  }
  return 'none'
}

/**
 * Whether a shot on `target` from `shooterPoint` comes from the front,
 * flank, or rear, relative to the target's own facing.
 *
 * @param {object} target
 * @param {{x: number, y: number}} shooterPoint
 * @returns {'front' | 'flank' | 'rear'}
 */
export function getHitArc(target, shooterPoint) {
  const angleToShooter = Math.atan2(shooterPoint.y - target.y, shooterPoint.x - target.x)
  let relative = angleToShooter - target.facing
  relative = Math.atan2(Math.sin(relative), Math.cos(relative))
  const absDegrees = (Math.abs(relative) * 180) / Math.PI
  if (absDegrees <= 45) return 'front'
  if (absDegrees >= 135) return 'rear'
  return 'flank'
}

/**
 * Picks which of a shooter's weapons to use against a target at a given
 * distance: canister if it's in range (canister outperforms roundshot up
 * close), otherwise the first weapon whose range band matches.
 *
 * @param {object} shooter
 * @param {number} distanceIn
 * @returns {{weaponId: string, band: {name: string, minIn: number, maxIn: number}} | null}
 */
export function pickWeaponForShooter(shooter, distanceIn) {
  if (shooter.weapons.includes('canister')) {
    const band = getRangeBand('canister', distanceIn)
    if (band) return { weaponId: 'canister', band }
  }
  for (const weaponId of shooter.weapons) {
    const band = getRangeBand(weaponId, distanceIn)
    if (band) return { weaponId, band }
  }
  return null
}

/** Whether a friendly unit's footprint sits between `shooter` and `target`, blocking the shot. */
function isBlockedByFriendly(units, shooter, target, shooterPoint, targetPoint) {
  if (shooter.formation === 'skirmish') return false
  const steps = 12
  for (const other of Object.values(units)) {
    if (other.id === shooter.id || other.id === target.id) continue
    if (other.side !== shooter.side) continue
    if (other.formation === 'skirmish') continue
    const footprint = getUnitFootprint(other)
    for (let i = 1; i < steps; i += 1) {
      const t = i / steps
      const sample = {
        x: shooterPoint.x + (targetPoint.x - shooterPoint.x) * t,
        y: shooterPoint.y + (targetPoint.y - shooterPoint.y) * t,
      }
      if (pointInPolygon(sample, footprint)) return true
    }
  }
  return false
}

/**
 * Every friendly-to-the-shooter-side unit currently eligible to fire at
 * a declared target: in range (for some weapon it carries), in arc, with
 * line of sight, and not blocked by a friendly unit in the way, per
 * DESIGN.md section 9.2.
 *
 * @param {object} state - A GameState.
 * @param {string} side - The side looking for shooters.
 * @param {string} targetId
 * @returns {{unitId: string, weaponId: string, bandName: string}[]}
 */
export function eligibleShooters(state, side, targetId) {
  const target = state.units[targetId]
  if (!target) return []
  const results = []

  for (const shooter of Object.values(state.units)) {
    if (shooter.side !== side || shooter.id === targetId) continue
    if (shooter.status.cohesion === 'destroyed') continue
    if (shooter.flags.fired || shooter.flags.charged) continue
    if (shooter.weapons.length === 0) continue
    if (shooter.type === 'artillery' && shooter.status.limbered) continue

    const shooterPoint = getUnitFrontCentre(shooter)
    const targetFootprint = getUnitFootprint(target)
    const distanceIn = distancePointToPolygon(shooterPoint, targetFootprint)
    const picked = pickWeaponForShooter(shooter, distanceIn)
    if (!picked) continue

    const targetCorners = [...targetFootprint, { x: target.x, y: target.y }]
    if (!targetCorners.some((p) => isPointInUnitArc(shooter, p))) continue

    const los = hasLineOfSight({
      raster: state.raster,
      map: state.map,
      fromPoint: shooterPoint,
      toPoint: { x: target.x, y: target.y },
      fromIsArtillery: shooter.type === 'artillery',
      toIsCavalry: target.type === 'cavalry',
    })
    if (!los.visible) continue

    if (
      isBlockedByFriendly(state.units, shooter, target, shooterPoint, { x: target.x, y: target.y }) &&
      !(shooter.type === 'artillery' && picked.band.name !== 'Close')
    ) {
      continue
    }

    results.push({ unitId: shooter.id, weaponId: picked.weaponId, bandName: picked.band.name, distanceIn, losPartial: los.partial })
  }
  return results
}

/** How many dice a shooter rolls for a weapon, before halving modifiers. */
function baseDiceCount(weapon, shooter) {
  if (weapon.diceMode === 'perGun') return Math.max(1, Math.round(shooter.men))
  if (weapon.diceMode === 'perGunX2') return Math.max(1, Math.round(shooter.men) * 2)
  return Math.max(1, Math.round(shooter.men / 100))
}

/**
 * Resolves one shooter's dice against a target: dice count, modifiers,
 * rolls, and hits. A natural 6 always hits and a natural 1 always
 * misses, before any modifier is applied (DESIGN.md section 9.1).
 */
function resolveShooter({ state, shooter, target, weaponId, bandName, losPartial, grandBattery, seed }) {
  const weapon = getWeapon(weaponId)
  const hitNumber = state.rules.hitNumbers[bandName]
  let diceCount = baseDiceCount(weapon, shooter)

  const movedFast = shooter.flags.moved && shooter.movedThisPhaseIn > (shooter.move[shooter.formation] ?? 0) / 2
  const halved = shooter.status.disordered || shooter.status.cohesion === 'shaken' || movedFast
  if (halved) diceCount = Math.ceil(diceCount / 2)

  const targetPoint = { x: target.x, y: target.y }
  const cover = getCoverLevel(state.map, targetPoint)
  let modifier = 0
  if (cover === 'light' && !weapon.ignoresLightCover) modifier -= 1
  if (cover === 'heavy') {
    modifier -= 1
    diceCount = Math.ceil(diceCount / 2)
  }
  if (losPartial) modifier -= 1
  if (target.formation === 'skirmish') modifier -= 1
  if (['column', 'square', 'march'].includes(target.formation) && shooter.type === 'artillery') modifier += 1
  if (target.formation === 'square' && shooter.type === 'infantry' && bandName === 'Close') modifier += 1

  const hitArc = getHitArc(target, getUnitFrontCentre(shooter))
  if (hitArc !== 'front') modifier += 1

  let firstVolleyApplied = false
  if (!shooter.firstVolleyUsed) {
    if (shooter.quality === 'veteran' || shooter.quality === 'elite') {
      modifier += 1
      firstVolleyApplied = true
    } else if (shooter.nation === 'GB' && shooter.subtype === 'line' && bandName === 'Effective') {
      modifier += 1
      firstVolleyApplied = true
    }
  }
  if (grandBattery && bandName === 'Effective') modifier += 1

  const rng = diceFor(seed, `fire:${shooter.id}`)
  const rolls = rollD6Multiple(rng, diceCount)
  const hits = rolls.filter((roll) => roll === 6 || (roll !== 1 && roll + modifier >= hitNumber)).length

  return {
    shooterId: shooter.id,
    shooterName: shooter.name,
    weaponId,
    bandName,
    diceCount,
    modifier,
    hitNumber,
    rolls,
    hits,
    casualtyPerHit: weapon.casualtyPerHit,
    firstVolleyApplied,
  }
}

/**
 * @typedef {object} FireGroupResult
 * @property {object} units - Updated copy of `state.units` with
 *   casualties, cohesion and per-unit flags applied.
 * @property {object[]} shooterResults - One entry per shooter, see
 *   `resolveShooter`.
 * @property {number} totalHits
 * @property {number} totalCasualtyMen
 * @property {boolean} moraleQueued
 */

/**
 * Resolves a declared group fire: every shooter rolls independently,
 * hits are summed, and the total casualty is applied to the target in
 * one go (DESIGN.md section 9.4).
 *
 * @param {object} state - A GameState, with `rules`, `map`, `raster`.
 * @param {string[]} shooterIds
 * @param {string} targetId
 * @param {string} seed
 * @returns {FireGroupResult}
 */
export function resolveFireGroup(state, shooterIds, targetId, seed) {
  const units = { ...state.units }
  const target = { ...units[targetId], status: { ...units[targetId].status }, flags: { ...units[targetId].flags } }
  const shooters = shooterIds.map((id) => state.units[id])

  const roundshotWeapons = new Set(['footGun6', 'footGun12'])
  const artilleryShooters = shooters.filter((s) => s.type === 'artillery')
  const grandBatteryEligible =
    artilleryShooters.length >= 3 &&
    artilleryShooters.every((a) => a.weapons.some((w) => roundshotWeapons.has(w))) &&
    artilleryShooters.every((a) =>
      artilleryShooters.every((b) => a.id === b.id || Math.hypot(a.x - b.x, a.y - b.y) <= 3),
    )

  const shooterResults = []
  let totalHits = 0
  let totalCasualtyMen = 0

  for (const shooter of shooters) {
    const shooterPoint = getUnitFrontCentre(shooter)
    const distanceIn = distancePointToPolygon(shooterPoint, getUnitFootprint(target))
    const picked = pickWeaponForShooter(shooter, distanceIn)
    if (!picked) continue

    const los = hasLineOfSight({
      raster: state.raster,
      map: state.map,
      fromPoint: shooterPoint,
      toPoint: { x: target.x, y: target.y },
      fromIsArtillery: shooter.type === 'artillery',
      toIsCavalry: target.type === 'cavalry',
    })

    const result = resolveShooter({
      state,
      shooter,
      target,
      weaponId: picked.weaponId,
      bandName: picked.band.name,
      losPartial: los.partial,
      grandBattery: grandBatteryEligible && shooter.type === 'artillery',
      seed,
    })
    shooterResults.push(result)
    totalHits += result.hits
    totalCasualtyMen += result.hits * result.casualtyPerHit

    units[shooter.id] = {
      ...shooter,
      flags: { ...shooter.flags, fired: true },
      // Their first volley has now happened, whether or not its bonus applied this time.
      firstVolleyUsed: true,
    }
  }

  if (target.type === 'artillery') {
    target.men = Math.max(0, target.men - totalHits)
    target.casualtiesThisPhase += totalHits
  } else {
    target.men = Math.max(0, target.men - totalCasualtyMen)
    target.casualtiesThisPhase += totalCasualtyMen
  }
  if (target.men <= 0) target.status.cohesion = 'destroyed'

  const casualtyPercent = (target.casualtiesThisPhase / target.maxMen) * 100
  const hitArcAny = shooterResults.length
    ? getHitArc(target, getUnitFrontCentre(shooters[0]))
    : 'front'
  const moraleQueued =
    target.status.cohesion !== 'destroyed' &&
    (casualtyPercent >= 8 || hitArcAny !== 'front')
  units[targetId] = target

  return { units, shooterResults, totalHits, totalCasualtyMen, moraleQueued }
}
