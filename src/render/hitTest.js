/**
 * Picking units on the battlefield: a 4-inch spatial grid (DESIGN.md
 * section 11.2) so a click doesn't have to test every unit's footprint,
 * plus "what's the nearest unit to this point" for the measuring tool's
 * snap-to-unit behaviour (section 5).
 */
import { pointInPolygon } from '../engine/geometry.js'

/**
 * @typedef {object} SpatialIndex
 * @property {Map<string, string[]>} cells - Cell key to unit ids.
 * @property {number} cellSizeIn
 */

/**
 * Builds a spatial index over a list of units' footprints.
 *
 * @param {object[]} units
 * @param {(unit: object) => {x: number, y: number}[]} getFootprint
 * @param {number} [cellSizeIn] - Defaults to 4, per DESIGN.md section 11.2.
 * @returns {SpatialIndex}
 */
export function buildSpatialIndex(units, getFootprint, cellSizeIn = 4) {
  const cells = new Map()
  for (const unit of units) {
    const footprint = getFootprint(unit)
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const p of footprint) {
      minX = Math.min(minX, p.x)
      minY = Math.min(minY, p.y)
      maxX = Math.max(maxX, p.x)
      maxY = Math.max(maxY, p.y)
    }
    const cx0 = Math.floor(minX / cellSizeIn)
    const cx1 = Math.floor(maxX / cellSizeIn)
    const cy0 = Math.floor(minY / cellSizeIn)
    const cy1 = Math.floor(maxY / cellSizeIn)
    for (let cx = cx0; cx <= cx1; cx += 1) {
      for (let cy = cy0; cy <= cy1; cy += 1) {
        const key = `${cx},${cy}`
        if (!cells.has(key)) cells.set(key, [])
        cells.get(key).push(unit.id)
      }
    }
  }
  return { cells, cellSizeIn }
}

/**
 * Unit ids in the 3x3 block of cells around a world point.
 *
 * @param {SpatialIndex} index
 * @param {number} x
 * @param {number} y
 * @returns {string[]}
 */
function queryNearbyIds(index, x, y) {
  const cx = Math.floor(x / index.cellSizeIn)
  const cy = Math.floor(y / index.cellSizeIn)
  const ids = new Set()
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dy = -1; dy <= 1; dy += 1) {
      const list = index.cells.get(`${cx + dx},${cy + dy}`)
      if (list) list.forEach((id) => ids.add(id))
    }
  }
  return Array.from(ids)
}

/**
 * Finds the topmost unit whose footprint contains a world point. Units
 * are drawn back to front by y (DESIGN.md section 11.2 layer 7), so
 * among overlapping candidates the one furthest down the table wins.
 *
 * @param {{x: number, y: number}} point
 * @param {object[]} units
 * @param {(unit: object) => {x: number, y: number}[]} getFootprint
 * @param {SpatialIndex} [spatialIndex] - Falls back to testing every unit
 *   if omitted.
 * @returns {object | null} The hit unit, or null.
 */
export function hitTestUnits(point, units, getFootprint, spatialIndex) {
  const candidateIds = spatialIndex
    ? queryNearbyIds(spatialIndex, point.x, point.y)
    : units.map((u) => u.id)
  const byId = new Map(units.map((u) => [u.id, u]))

  let found = null
  for (const id of candidateIds) {
    const unit = byId.get(id)
    if (!unit) continue
    if (pointInPolygon(point, getFootprint(unit))) {
      if (!found || unit.y > found.y) found = unit
    }
  }
  return found
}

/**
 * The nearest unit to a point, if within `maxDistIn`, for the measuring
 * tool's snap-to-centre behaviour (DESIGN.md section 5).
 *
 * @param {{x: number, y: number}} point
 * @param {object[]} units
 * @param {number} [maxDistIn] - Defaults to 0.5in.
 * @returns {object | null} The nearest unit, or null if none are close
 *   enough.
 */
export function findNearestUnit(point, units, maxDistIn = 0.5) {
  let best = null
  let bestDist = maxDistIn
  for (const unit of units) {
    const d = Math.hypot(unit.x - point.x, unit.y - point.y)
    if (d <= bestDist) {
      best = unit
      bestDist = d
    }
  }
  return best
}
