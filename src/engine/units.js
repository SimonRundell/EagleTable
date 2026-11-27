/**
 * Small helpers bridging a unit instance (DESIGN.md section 7.1) to the
 * geometry and formation-table functions: its footprint polygon, its
 * front-centre reference point, and its fire arc. Kept separate from
 * rules.js (pure data access) and geometry.js (no notion of a "unit").
 */
import { rectPolygon, frontCentre } from './geometry.js'
import { getFootprintDims } from './rules.js'

/**
 * A unit's current oriented-rectangle footprint, scaled for its current
 * strength and current formation.
 *
 * @param {object} unit - A unit instance (DESIGN.md section 7.1).
 * @returns {{x: number, y: number}[]} Corners: front-left, front-right,
 *   back-right, back-left.
 */
export function getUnitFootprint(unit) {
  const dims = getFootprintDims(unit.type, unit.formation, unit.men, unit.maxMen)
  return rectPolygon({ x: unit.x, y: unit.y }, dims.widthIn, dims.depthIn, unit.facing)
}

/**
 * The midpoint of a unit's front edge: the reference point for ranges,
 * charges and the measuring tool's shooting snap (DESIGN.md section 9.2
 * and section 5).
 *
 * @param {object} unit
 * @returns {{x: number, y: number}}
 */
export function getUnitFrontCentre(unit) {
  return frontCentre(getUnitFootprint(unit))
}

/**
 * A unit's fire arc, in degrees, for its current formation.
 *
 * @param {object} unit
 * @returns {number}
 */
export function getUnitArcDegrees(unit) {
  return getFootprintDims(unit.type, unit.formation, unit.men, unit.maxMen).arcDegrees
}

/**
 * Whether a world point falls inside a unit's fire arc, measured from
 * its front-centre and centred on its facing.
 *
 * @param {object} unit
 * @param {{x: number, y: number}} point
 * @returns {boolean}
 */
export function isPointInUnitArc(unit, point) {
  const arcDegrees = getUnitArcDegrees(unit)
  if (arcDegrees >= 360) return true
  const origin = getUnitFrontCentre(unit)
  const angleToPoint = Math.atan2(point.y - origin.y, point.x - origin.x)
  let delta = angleToPoint - unit.facing
  delta = Math.atan2(Math.sin(delta), Math.cos(delta))
  return Math.abs(delta) <= (arcDegrees / 2) * (Math.PI / 180)
}
