/**
 * Loads `rules.json` and exposes small, typed accessors over it, so the
 * rest of the engine and renderer never reach into the raw JSON shape
 * directly. DESIGN.md's brief asks for every tunable default to live in a
 * data file rather than in logic; this module is the one place that data
 * file gets read.
 */
import rulesData from '../data/rules.json'

/**
 * A formation's footprint and move allowance for one unit type.
 *
 * @param {'infantry'|'cavalry'|'artillery'|'leader'} unitType
 * @param {string} formation - e.g. 'line', 'column', 'square', 'skirmish',
 *   'march', 'limbered', 'unlimbered'.
 * @returns {{widthIn: number, depthIn: number, moveIn: number, moveRoadIn?: number, arcDegrees: number, dashed: boolean}}
 */
export function getFormationSpec(unitType, formation) {
  const table = rulesData.formations[unitType]
  if (!table) throw new Error(`No formation table for unit type "${unitType}"`)
  const spec = table[formation] ?? table.default
  if (!spec) throw new Error(`No formation "${formation}" for unit type "${unitType}"`)
  return spec
}

/**
 * A footprint scaled to the unit's current strength, per DESIGN.md
 * section 7.2: "scale width with the square root of men/maxMen so
 * weakened units shrink a little." Depth is left alone, matching how a
 * real battalion thins out and spreads rather than growing shallower.
 *
 * @param {'infantry'|'cavalry'|'artillery'|'leader'} unitType
 * @param {string} formation
 * @param {number} men - Current strength.
 * @param {number} maxMen - Full strength.
 * @returns {{widthIn: number, depthIn: number, arcDegrees: number, dashed: boolean}}
 */
export function getFootprintDims(unitType, formation, men, maxMen) {
  const spec = getFormationSpec(unitType, formation)
  const ratio = maxMen > 0 ? Math.sqrt(Math.max(0, men) / maxMen) : 1
  return {
    widthIn: spec.widthIn * Math.max(0.35, ratio),
    depthIn: spec.depthIn,
    arcDegrees: spec.arcDegrees,
    dashed: spec.dashed,
  }
}

/**
 * @param {string} nation - A two-letter nation code (FR, GB, PR, AU, RU).
 * @returns {{name: string, colour: string, pattern: string}}
 */
export function getNationStyle(nation) {
  const style = rulesData.nations[nation]
  if (!style) throw new Error(`No nation style for "${nation}"`)
  return style
}

/**
 * @param {string} weaponId - e.g. 'musket', 'rifle', 'footGun6'.
 * @returns {{label: string, bands: {name: string, minIn: number, maxIn: number}[], diceMode: string, casualtyPerHit: number}}
 */
export function getWeapon(weaponId) {
  const weapon = rulesData.weapons[weaponId]
  if (!weapon) throw new Error(`No weapon "${weaponId}"`)
  return weapon
}

/**
 * The range band a distance falls into for a given weapon, or null if the
 * target is out of range entirely.
 *
 * @param {string} weaponId
 * @param {number} distanceIn
 * @returns {{name: string, minIn: number, maxIn: number} | null}
 */
export function getRangeBand(weaponId, distanceIn) {
  const weapon = getWeapon(weaponId)
  return weapon.bands.find((band) => distanceIn >= band.minIn && distanceIn < band.maxIn) ?? null
}

/** @returns {typeof rulesData.los} Line-of-sight heights and sampling step. */
export function getLosRules() {
  return rulesData.los
}

/** @returns {typeof rulesData.scale} */
export function getScale() {
  return rulesData.scale
}

/** @returns {[string, {name: string, colour: string, pattern: string}][]} Every nation, code first. */
export function listNations() {
  return Object.entries(rulesData.nations)
}

export default rulesData
