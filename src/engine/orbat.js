/**
 * Loads `orbat.json` (DESIGN.md section 7.4) and turns a scenario's
 * `forces` list — each entry just a `templateCode` plus placement — into
 * full unit instances (section 7.1) carrying everything the renderer and
 * tools need: weapons, the formations it's allowed to take, and its
 * per-formation move allowance.
 */
import orbatData from '../data/orbat.json'

const templatesByCode = new Map(orbatData.map((t) => [t.code, t]))

/**
 * @param {string} code - A template code, e.g. "FR_LINE_INF".
 * @returns {object} The matching template.
 */
export function getTemplate(code) {
  const template = templatesByCode.get(code)
  if (!template) throw new Error(`No ORBAT template "${code}"`)
  return template
}

/** @returns {object[]} Every template. */
export function listTemplates() {
  return orbatData
}

/**
 * @param {string} nation - A two-letter nation code.
 * @returns {object[]} Templates for that nation.
 */
export function listTemplatesByNation(nation) {
  return orbatData.filter((t) => t.nation === nation)
}

/**
 * Builds a full unit instance from a scenario's force entry and its
 * ORBAT template. Current strength, formation and facing fall back to
 * sensible full-strength defaults when a scenario doesn't specify them.
 *
 * @param {object} force - An entry from a scenario's `forces` array:
 *   at least `id`, `templateCode`, `side`, `x`, `y`.
 * @returns {object} A unit instance (DESIGN.md section 7.1).
 */
export function instantiateUnit(force) {
  const template = getTemplate(force.templateCode)
  return {
    id: force.id,
    templateCode: force.templateCode,
    name: force.name ?? template.name,
    side: force.side,
    nation: template.nation,
    type: template.type,
    subtype: template.subtype,
    quality: template.quality,
    men: force.men ?? template.maxMen,
    maxMen: template.maxMen,
    formation: force.formation ?? template.formations[0],
    x: force.x,
    y: force.y,
    facing: force.facing ?? 0,
    status: {
      cohesion: 'steady',
      disordered: false,
      limbered: (force.formation ?? template.formations[0]) === 'limbered',
    },
    flags: { moved: false, fired: false, charged: false, rallied: false },
    parentId: force.parentId ?? null,
    casualtiesThisPhase: 0,
    weapons: template.weapons,
    availableFormations: template.formations,
    move: template.move,
    notes: template.notes,
  }
}

/**
 * @param {object[]} forces - A scenario's `forces` array.
 * @returns {object[]} Unit instances, one per force entry.
 */
export function instantiateUnits(forces) {
  return forces.map((force) => instantiateUnit(force))
}
