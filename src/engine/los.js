/**
 * Line of sight over hills and woods, per DESIGN.md section 9.3.
 *
 * The line from shooter to target is sampled in short steps. At each
 * sample the ground elevation plus any terrain obstacle height is
 * compared against where a straight line from the shooter's eye to the
 * target would be at that point; if the terrain is taller, the sample
 * blocks sight. Two checks are made — one to the target's top, one to
 * its base — so a crest that only hides the target's lower half can be
 * reported as "partial" rather than a flat yes/no.
 *
 * Pure data in, data out: no canvas, no DOM.
 */
import { sampleHeight } from './terrain.js'
import { pointInPolygon } from './geometry.js'
import { getLosRules } from './rules.js'

/**
 * Finds the first woods or building feature (in authoring order) whose
 * polygon contains a point, since those are the only feature types tall
 * enough to block sight (DESIGN.md section 6.2).
 *
 * @param {object} map - A normalised map (see terrain.js
 *   `normalizeMapFeatures`): features' polygons are `{x, y}` points.
 * @param {{x: number, y: number}} point
 * @returns {{index: number, type: 'woods' | 'building'} | null}
 */
function findBlockingFeature(map, point) {
  const features = map.features ?? []
  for (let i = 0; i < features.length; i += 1) {
    const feature = features[i]
    if (feature.type !== 'woods' && feature.type !== 'building') continue
    if (pointInPolygon(point, feature.polygon)) return { index: i, type: feature.type }
  }
  return null
}

/**
 * Walks from `from` to a target elevation at `to`, returning the first
 * point where terrain blocks the line, or null if it's clear throughout.
 */
function findBlockage(raster, map, from, to, eyeHeightM, targetHeightAbsM, los) {
  const dist = Math.hypot(to.x - from.x, to.y - from.y)
  const steps = Math.max(1, Math.round(dist / los.sampleStepIn))
  let currentWoodsIndex = -1
  let woodsEntryDist = 0

  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps
    const x = from.x + (to.x - from.x) * t
    const y = from.y + (to.y - from.y) * t
    const travelled = dist * t
    const groundHeight = sampleHeight(raster, x, y)
    const lineHeight = eyeHeightM + (targetHeightAbsM - eyeHeightM) * t

    const blocking = findBlockingFeature(map, { x, y })
    let obstacleHeight = 0
    if (blocking?.type === 'woods') {
      if (blocking.index !== currentWoodsIndex) {
        currentWoodsIndex = blocking.index
        woodsEntryDist = travelled
      }
      const penetration = travelled - woodsEntryDist
      if (penetration > los.woodsPenetrationIn) obstacleHeight = los.woodsHeightM
    } else if (blocking?.type === 'building') {
      currentWoodsIndex = -1
      obstacleHeight = los.buildingHeightM
    } else {
      currentWoodsIndex = -1
    }

    if (groundHeight + obstacleHeight > lineHeight + 1e-6) {
      return { x, y }
    }
  }
  return null
}

/**
 * @typedef {object} LosResult
 * @property {boolean} visible - False if the shooter cannot see the
 *   target at all.
 * @property {boolean} partial - True if the target's top is visible but
 *   a crest hides its base (DESIGN.md section 6.2's -1 modifier case).
 * @property {{x: number, y: number} | null} blockedAt - Where the line
 *   first hits an obstacle, for the UI to mark. Null if fully visible.
 */

/**
 * Tests line of sight from one point to another over a scenario's
 * terrain.
 *
 * @param {object} args
 * @param {import('./terrain.js').HeightRaster} args.raster
 * @param {object} args.map - A normalised map (see
 *   `normalizeMapFeatures`).
 * @param {{x: number, y: number}} args.fromPoint - The shooter's
 *   reference point.
 * @param {{x: number, y: number}} args.toPoint - The target's reference
 *   point.
 * @param {boolean} [args.fromIsArtillery] - Uses the lower artillery eye
 *   height if true.
 * @param {boolean} [args.toIsCavalry] - Uses the taller cavalry target
 *   height if true.
 * @returns {LosResult}
 */
export function hasLineOfSight({ raster, map, fromPoint, toPoint, fromIsArtillery = false, toIsCavalry = false }) {
  const los = getLosRules()
  const fromGround = sampleHeight(raster, fromPoint.x, fromPoint.y)
  const toGround = sampleHeight(raster, toPoint.x, toPoint.y)
  const eyeHeight = fromGround + (fromIsArtillery ? los.artilleryEyeM : los.shooterEyeM)
  const targetTopHeight = toGround + (toIsCavalry ? los.cavalryTargetTopM : los.targetTopM)

  const topBlock = findBlockage(raster, map, fromPoint, toPoint, eyeHeight, targetTopHeight, los)
  if (topBlock) return { visible: false, partial: false, blockedAt: topBlock }

  const baseBlock = findBlockage(raster, map, fromPoint, toPoint, eyeHeight, toGround, los)
  if (baseBlock) return { visible: true, partial: true, blockedAt: baseBlock }

  return { visible: true, partial: false, blockedAt: null }
}
