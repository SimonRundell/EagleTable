/**
 * Terrain height field and contour extraction, per DESIGN.md section 6.
 *
 * Elevation is authored as a handful of smooth Gaussian-style hills over a
 * base elevation (section 6.1). On scenario load the height field is
 * rasterised into a flat grid so it can be sampled quickly for line of
 * sight and movement (later phases) and so contour lines can be pulled
 * out of it with marching squares for the renderer (this phase).
 *
 * Pure data in, data out: no canvas, no DOM.
 */
import { clamp, chaikinSmooth, lerp } from './geometry.js'

/**
 * Scenario JSON authors a feature's `polygon` or `polyline` as an array
 * of `[x, y]` tuples (DESIGN.md section 6.1), which reads well by hand
 * but isn't what the rest of the engine and renderer work with: geometry
 * helpers, the footprints `rectPolygon` builds, and every drawing
 * function all expect `{x, y}` points. This is the one place that gap
 * gets closed, so everything downstream can assume `{x, y}` uniformly.
 *
 * @param {object} map - A scenario's raw `map` object, as parsed from
 *   JSON.
 * @returns {object} A shallow copy of `map` with every feature's
 *   `polygon`/`polyline` converted to `{x, y}` points. `hills` and
 *   `fords` are already authored as objects/tuples the rest of the code
 *   expects, so they pass through unchanged.
 */
export function normalizeMapFeatures(map) {
  const toPoints = (coords) => coords.map(([x, y]) => ({ x, y }))
  const features = (map.features ?? []).map((feature) => {
    const next = { ...feature }
    if (next.polygon) next.polygon = toPoints(next.polygon)
    if (next.polyline) next.polyline = toPoints(next.polyline)
    return next
  })
  return { ...map, features }
}

/**
 * @typedef {object} HeightRaster
 * @property {Float32Array} data - Elevation in metres, row-major, size
 *   cols * rows.
 * @property {number} cols - Grid points across (width / resolution + 1).
 * @property {number} rows - Grid points down (height / resolution + 1).
 * @property {number} resolutionIn - Spacing between grid points, inches.
 * @property {number} widthIn - Table width, inches.
 * @property {number} heightIn - Table height, inches.
 */

/**
 * Rasterises a scenario map's hills into a height field.
 *
 * @param {object} map - A scenario's `map` object (DESIGN.md section 6.1).
 * @param {number} [resolutionIn] - Grid spacing in inches. Defaults to
 *   0.5in, matching DESIGN.md's "rasterise ... at 0.5 inch resolution".
 * @returns {HeightRaster}
 */
export function buildHeightRaster(map, resolutionIn = 0.5) {
  const cols = Math.round(map.widthIn / resolutionIn) + 1
  const rows = Math.round(map.heightIn / resolutionIn) + 1
  const data = new Float32Array(cols * rows)
  const hills = map.hills ?? []
  const base = map.baseElevationM ?? 0

  for (let row = 0; row < rows; row += 1) {
    const y = row * resolutionIn
    for (let col = 0; col < cols; col += 1) {
      const x = col * resolutionIn
      let elevation = base
      for (const hill of hills) {
        elevation += hillContribution(hill, x, y)
      }
      data[row * cols + col] = elevation
    }
  }

  return { data, cols, rows, resolutionIn, widthIn: map.widthIn, heightIn: map.heightIn }
}

/**
 * The height a single hill adds at a world point, as an unnormalised
 * Gaussian over the hill's (possibly rotated, possibly elliptical)
 * footprint: full `heightM` at the centre, smoothly decaying outward.
 *
 * @param {{x: number, y: number, rx: number, ry: number, rotation?: number, heightM: number}} hill
 * @param {number} x
 * @param {number} y
 * @returns {number} Metres contributed by this hill at (x, y).
 */
function hillContribution(hill, x, y) {
  const dx = x - hill.x
  const dy = y - hill.y
  const rotation = hill.rotation ?? 0
  const cos = Math.cos(rotation)
  const sin = Math.sin(rotation)
  const lx = dx * cos + dy * sin
  const ly = -dx * sin + dy * cos
  const rx = hill.rx || 1
  const ry = hill.ry || 1
  const normSq = (lx / rx) ** 2 + (ly / ry) ** 2
  return hill.heightM * Math.exp(-0.5 * normSq)
}

/**
 * Bilinear-interpolated elevation at an arbitrary world point. Points
 * outside the raster are clamped to the nearest edge.
 *
 * @param {HeightRaster} raster
 * @param {number} x - Inches.
 * @param {number} y - Inches.
 * @returns {number} Elevation in metres.
 */
export function sampleHeight(raster, x, y) {
  const gx = clamp(x / raster.resolutionIn, 0, raster.cols - 1)
  const gy = clamp(y / raster.resolutionIn, 0, raster.rows - 1)
  const col0 = Math.floor(gx)
  const row0 = Math.floor(gy)
  const col1 = Math.min(col0 + 1, raster.cols - 1)
  const row1 = Math.min(row0 + 1, raster.rows - 1)
  const tx = gx - col0
  const ty = gy - row0

  const v00 = raster.data[row0 * raster.cols + col0]
  const v10 = raster.data[row0 * raster.cols + col1]
  const v01 = raster.data[row1 * raster.cols + col0]
  const v11 = raster.data[row1 * raster.cols + col1]

  const top = lerp(v00, v10, tx)
  const bottom = lerp(v01, v11, tx)
  return lerp(top, bottom, ty)
}

/**
 * Linearly interpolates the point along edge (pA, pB) where the field
 * value crosses `t`, given the field values at each end.
 */
function interpEdge(pA, vA, pB, vB, t) {
  const denom = vB - vA
  const frac = denom === 0 ? 0.5 : clamp((t - vA) / denom, 0, 1)
  return { x: lerp(pA.x, pB.x, frac), y: lerp(pA.y, pB.y, frac) }
}

/**
 * The marching-squares segment(s) a single cell contributes at threshold
 * `t`, given its four corner points and values (top-left, top-right,
 * bottom-right, bottom-left).
 */
function cellSegments(p0, v0, p1, v1, p2, v2, p3, v3, t) {
  const bit = (v0 >= t ? 8 : 0) | (v1 >= t ? 4 : 0) | (v2 >= t ? 2 : 0) | (v3 >= t ? 1 : 0)
  if (bit === 0 || bit === 15) return []

  const pTop = interpEdge(p0, v0, p1, v1, t)
  const pRight = interpEdge(p1, v1, p2, v2, t)
  const pBottom = interpEdge(p3, v3, p2, v2, t)
  const pLeft = interpEdge(p0, v0, p3, v3, t)
  const avg = (v0 + v1 + v2 + v3) / 4

  switch (bit) {
    case 1:
    case 14:
      return [[pLeft, pBottom]]
    case 2:
    case 13:
      return [[pBottom, pRight]]
    case 3:
    case 12:
      return [[pLeft, pRight]]
    case 4:
    case 11:
      return [[pTop, pRight]]
    case 6:
    case 9:
      return [[pTop, pBottom]]
    case 7:
    case 8:
      return [[pTop, pLeft]]
    case 5:
      return avg >= t
        ? [[pTop, pLeft], [pRight, pBottom]]
        : [[pTop, pRight], [pLeft, pBottom]]
    case 10:
      return avg >= t
        ? [[pTop, pRight], [pLeft, pBottom]]
        : [[pTop, pLeft], [pRight, pBottom]]
    default:
      return []
  }
}

/**
 * Joins a soup of line segments into polylines by matching shared
 * endpoints. Each raster edge produces exactly the same interpolated
 * point regardless of which of its two cells computed it, so exact
 * (string-keyed) matching is enough.
 *
 * @param {[{x:number,y:number},{x:number,y:number}][]} segments
 * @returns {{x: number, y: number}[][]}
 */
function stitchSegments(segments) {
  const keyOf = (p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`
  const adjacency = new Map()
  const addEndpoint = (key, segIndex, end) => {
    if (!adjacency.has(key)) adjacency.set(key, [])
    adjacency.get(key).push({ segIndex, end })
  }
  segments.forEach(([a, b], i) => {
    addEndpoint(keyOf(a), i, 0)
    addEndpoint(keyOf(b), i, 1)
  })

  const used = new Array(segments.length).fill(false)
  const chains = []

  const extend = (chain, forward) => {
    for (;;) {
      const endPoint = forward ? chain[chain.length - 1] : chain[0]
      const candidates = adjacency.get(keyOf(endPoint)) ?? []
      const next = candidates.find((c) => !used[c.segIndex])
      if (!next) return
      used[next.segIndex] = true
      const seg = segments[next.segIndex]
      const otherPoint = next.end === 0 ? seg[1] : seg[0]
      if (forward) chain.push(otherPoint)
      else chain.unshift(otherPoint)
    }
  }

  for (let i = 0; i < segments.length; i += 1) {
    if (used[i]) continue
    used[i] = true
    const chain = [segments[i][0], segments[i][1]]
    extend(chain, true)
    extend(chain, false)
    chains.push(chain)
  }
  return chains
}

/**
 * @typedef {object} ContourLine
 * @property {number} level - Elevation in metres this line follows.
 * @property {boolean} isIndex - True for an index contour (every 5th
 *   level), which the renderer draws heavier and labels.
 * @property {{x: number, y: number}[]} points - The (smoothed) polyline,
 *   in world inches.
 */

/**
 * Extracts contour lines from a height raster by marching squares, one
 * threshold at a time at every `intervalM`, then lightly smooths each
 * line with Chaikin's algorithm per DESIGN.md section 6.3.
 *
 * @param {HeightRaster} raster
 * @param {number} intervalM - Vertical spacing between contour lines.
 * @param {number} [smoothIterations] - Chaikin passes. Defaults to 2.
 * @returns {ContourLine[]}
 */
export function extractContours(raster, intervalM, smoothIterations = 2) {
  let min = Infinity
  let max = -Infinity
  for (let i = 0; i < raster.data.length; i += 1) {
    if (raster.data[i] < min) min = raster.data[i]
    if (raster.data[i] > max) max = raster.data[i]
  }
  const firstLevel = Math.floor(min / intervalM) * intervalM
  const lastLevel = Math.ceil(max / intervalM) * intervalM

  const lines = []
  for (let level = firstLevel; level <= lastLevel + 1e-9; level += intervalM) {
    if (level <= min || level >= max) continue
    const segments = []
    for (let row = 0; row < raster.rows - 1; row += 1) {
      for (let col = 0; col < raster.cols - 1; col += 1) {
        const i00 = row * raster.cols + col
        const i10 = row * raster.cols + col + 1
        const i01 = (row + 1) * raster.cols + col
        const i11 = (row + 1) * raster.cols + col + 1
        const p0 = { x: col * raster.resolutionIn, y: row * raster.resolutionIn }
        const p1 = { x: (col + 1) * raster.resolutionIn, y: row * raster.resolutionIn }
        const p2 = { x: (col + 1) * raster.resolutionIn, y: (row + 1) * raster.resolutionIn }
        const p3 = { x: col * raster.resolutionIn, y: (row + 1) * raster.resolutionIn }
        segments.push(
          ...cellSegments(
            p0,
            raster.data[i00],
            p1,
            raster.data[i10],
            p2,
            raster.data[i11],
            p3,
            raster.data[i01],
            level,
          ),
        )
      }
    }
    if (segments.length === 0) continue

    const stepIndex = Math.round(level / intervalM)
    const isIndex = stepIndex % 5 === 0
    for (const chain of stitchSegments(segments)) {
      if (chain.length < 2) continue
      lines.push({ level, isIndex, points: chaikinSmooth(chain, smoothIterations) })
    }
  }
  return lines
}
