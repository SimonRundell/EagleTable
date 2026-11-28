/**
 * Movement cost and legality over terrain, per DESIGN.md sections 6.2
 * and 10.1. A path's cost is its length times a terrain multiplier
 * (sampled every 0.25in), plus a slope cost for net uphill travel, plus
 * a one-off pivot cost for turning to face the destination. The
 * destination footprint must not overlap another unit or end too close
 * to an enemy.
 *
 * Pure data in, data out: no canvas, no DOM.
 */
import {
  pointInPolygon,
  distancePointToSegment,
  distancePointToPolygon,
  polygonsIntersectSAT,
  lerp,
} from './geometry.js'
import { sampleHeight } from './terrain.js'
import { getUnitFootprint } from './units.js'

const SAMPLE_STEP_IN = 0.25
const STREAM_CROSSING_PENALTY_IN = 3
const FORD_RADIUS_IN = 1

const AREA_PRIORITY = ['building', 'woods', 'marsh', 'brush', 'field']

/** The highest-priority area feature (building > woods > marsh > brush > field) containing a point, or null. */
function findAreaFeatureAt(map, point) {
  for (const type of AREA_PRIORITY) {
    const feature = (map.features ?? []).find((f) => f.type === type && pointInPolygon(point, f.polygon))
    if (feature) return feature
  }
  return null
}

/** The nearest linear feature (bridge > stream > road) whose band contains a point, or null. */
function findLinearFeatureAt(map, point) {
  for (const type of ['bridge', 'stream', 'road']) {
    for (const feature of (map.features ?? []).filter((f) => f.type === type)) {
      const halfWidth = (feature.widthIn ?? 1) / 2
      let minDist = Infinity
      for (let i = 0; i < feature.polyline.length - 1; i += 1) {
        minDist = Math.min(minDist, distancePointToSegment(point, feature.polyline[i], feature.polyline[i + 1]))
      }
      if (minDist <= halfWidth) return feature
    }
  }
  return null
}

/** The road-speed multiplier for a unit already confirmed to be on a road or bridge. */
function roadMultiplier(unit) {
  if (unit.type === 'infantry' && unit.formation === 'march') return 1 / 1.5
  if (unit.type === 'cavalry') return 1 / 1.25
  if (unit.type === 'artillery' && unit.formation === 'limbered') return 1 / 1.5
  return 1
}

/**
 * The movement-cost multiplier a unit pays per inch at a world point
 * (DESIGN.md section 6.2's terrain table). `Infinity` means the unit
 * cannot enter that ground at all in its current type/formation.
 *
 * @param {object} map - A normalised scenario map.
 * @param {{x: number, y: number}} point
 * @param {object} unit
 * @returns {number}
 */
export function terrainMultiplierForUnit(map, point, unit) {
  const area = findAreaFeatureAt(map, point)
  const linear = findLinearFeatureAt(map, point)

  if (area?.type === 'building') {
    if (unit.type !== 'infantry' || !['skirmish', 'column'].includes(unit.formation)) return Infinity
    return 1
  }
  if (area?.type === 'woods') {
    if (unit.type !== 'infantry' || unit.formation === 'line') return Infinity
    return 2
  }
  if (area?.type === 'marsh') {
    if (unit.type === 'artillery') return Infinity
    return 2
  }
  if (area?.type === 'brush') {
    if (unit.type === 'artillery') return linear?.type === 'road' ? roadMultiplier(unit) : Infinity
    return 2
  }
  if (linear?.type === 'bridge' || linear?.type === 'road') return roadMultiplier(unit)
  return 1
}

/** Whether a point is within the ford radius of a stream's listed fords, or on a bridge. */
function isNearCrossingPoint(map, streamFeature, point) {
  for (const [fx, fy] of streamFeature.fords ?? []) {
    if (Math.hypot(point.x - fx, point.y - fy) <= FORD_RADIUS_IN) return true
  }
  const bridge = findLinearFeatureAt(map, point)
  return bridge?.type === 'bridge'
}

/**
 * @typedef {object} PathCostResult
 * @property {number} costIn - Total movement cost, in inches of the
 *   unit's allowance.
 * @property {boolean} blocked - True if the path crosses ground the unit
 *   cannot enter at all (impassable terrain, or a stream with no ford or
 *   bridge for a mounted/towed unit).
 */

/**
 * Walks a path (a polyline of waypoints) and totals its movement cost:
 * terrain multiplier per inch, slope cost for net uphill travel, a
 * stream-crossing penalty where it applies, and a one-off pivot cost to
 * face `finalFacing` at the end.
 *
 * @param {object} args
 * @param {object} args.map
 * @param {import('./terrain.js').HeightRaster} args.raster
 * @param {object} args.unit
 * @param {{x: number, y: number}[]} args.path - At least two points.
 * @param {number} [args.finalFacing] - Radians. Omit to skip the pivot
 *   cost (e.g. when only previewing straight-line cost).
 * @returns {PathCostResult}
 */
export function computePathCost({ map, raster, unit, path, finalFacing }) {
  let cost = 0
  const streamsCrossed = new Set()

  for (let i = 0; i < path.length - 1; i += 1) {
    const a = path[i]
    const b = path[i + 1]
    const segLen = Math.hypot(b.x - a.x, b.y - a.y)
    const steps = Math.max(1, Math.round(segLen / SAMPLE_STEP_IN))
    for (let s = 1; s <= steps; s += 1) {
      const t0 = (s - 1) / steps
      const t1 = s / steps
      const p0 = { x: lerp(a.x, b.x, t0), y: lerp(a.y, b.y, t0) }
      const p1 = { x: lerp(a.x, b.x, t1), y: lerp(a.y, b.y, t1) }
      const dist = segLen / steps

      const multiplier = terrainMultiplierForUnit(map, p1, unit)
      if (!Number.isFinite(multiplier)) return { costIn: Infinity, blocked: true }
      cost += dist * multiplier

      const h0 = sampleHeight(raster, p0.x, p0.y)
      const h1 = sampleHeight(raster, p1.x, p1.y)
      if (h1 > h0) cost += ((h1 - h0) / (map.contourIntervalM ?? 5)) * 0.5

      const stream = (map.features ?? []).find(
        (f) =>
          f.type === 'stream' &&
          distancePointToSegmentsOf(f, p1) <= (f.widthIn ?? 0.6) / 2,
      )
      if (stream && !streamsCrossed.has(stream)) {
        streamsCrossed.add(stream)
        if (!isNearCrossingPoint(map, stream, p1)) {
          if (unit.type !== 'infantry') return { costIn: Infinity, blocked: true }
          cost += STREAM_CROSSING_PENALTY_IN
        }
      }
    }
  }

  if (finalFacing !== undefined) {
    let delta = Math.abs(finalFacing - unit.facing) % (2 * Math.PI)
    delta = Math.min(delta, 2 * Math.PI - delta)
    const degrees = (delta * 180) / Math.PI
    const pivotPerStep = unit.formation === 'line' ? 1 : 0.5
    cost += Math.ceil(degrees / 45) * pivotPerStep
  }

  return { costIn: cost, blocked: false }
}

/** Shortest distance from a point to a feature's polyline. */
function distancePointToSegmentsOf(feature, point) {
  let min = Infinity
  for (let i = 0; i < feature.polyline.length - 1; i += 1) {
    min = Math.min(min, distancePointToSegment(point, feature.polyline[i], feature.polyline[i + 1]))
  }
  return min
}

/**
 * Checks whether a unit's footprint at a candidate destination overlaps
 * any other unit, or ends within 1 inch of an enemy (DESIGN.md section
 * 10.1), without yet accounting for movement cost.
 *
 * @param {object} state - A GameState (needs `units`).
 * @param {object} unit - The moving unit (not yet moved).
 * @param {{x: number, y: number}} destination
 * @param {number} facing
 * @returns {{ok: boolean, reason?: string}}
 */
export function checkDestinationClear(state, unit, destination, facing) {
  const candidate = { ...unit, x: destination.x, y: destination.y, facing }
  const footprint = getUnitFootprint(candidate)

  for (const other of Object.values(state.units)) {
    if (other.id === unit.id || other.status.cohesion === 'destroyed') continue
    const otherFootprint = getUnitFootprint(other)
    if (polygonsIntersectSAT(footprint, otherFootprint)) {
      return { ok: false, reason: `Would overlap ${other.name}.` }
    }
    if (other.side !== unit.side) {
      const dist = distancePointToPolygon(destination, otherFootprint)
      if (dist < 1) return { ok: false, reason: `Too close to ${other.name} (within 1 inch).` }
    }
  }
  return { ok: true }
}
