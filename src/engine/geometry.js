/**
 * Hand-written geometry helpers for the engine and renderer: oriented
 * rectangles for unit footprints, point-in-polygon and point-to-polygon
 * distance for range and terrain queries, the separating axis theorem for
 * footprint overlap checks, and polyline smoothing for contour lines.
 *
 * Coordinates are inches, origin top-left, x to the right, y downward.
 * Angles (facing) are radians, 0 along +x, increasing clockwise (because
 * y points down, a clockwise angle on screen is a positive angle here).
 *
 * No DOM, no canvas, no React: this module is pure arithmetic so the
 * engine can stay deterministic and testable in isolation.
 */

/**
 * Clamps a number to a range.
 *
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

/**
 * Linear interpolation between a and b.
 *
 * @param {number} a
 * @param {number} b
 * @param {number} t - 0 returns a, 1 returns b.
 * @returns {number}
 */
export function lerp(a, b, t) {
  return a + (b - a) * t
}

/**
 * Builds the four corners of an oriented rectangle footprint, front edge
 * first. `width` runs across the front, `depth` runs front to back.
 *
 * @param {{x: number, y: number}} centre - Footprint centre point.
 * @param {number} width - Across the front, in inches.
 * @param {number} depth - Front to back, in inches.
 * @param {number} facing - Radians, 0 along +x, clockwise.
 * @returns {{x: number, y: number}[]} Corners in order: front-left,
 *   front-right, back-right, back-left.
 */
export function rectPolygon(centre, width, depth, facing) {
  const hw = width / 2
  const hd = depth / 2
  const cos = Math.cos(facing)
  const sin = Math.sin(facing)
  // Local +x is "forward" (the facing direction), so depth runs along
  // local x and width runs along local y, perpendicular to it.
  const local = [
    { x: hd, y: -hw },
    { x: hd, y: hw },
    { x: -hd, y: hw },
    { x: -hd, y: -hw },
  ]
  return local.map((p) => ({
    x: centre.x + p.x * cos - p.y * sin,
    y: centre.y + p.x * sin + p.y * cos,
  }))
}

/**
 * The midpoint of a rectangle footprint's front edge (the first two
 * corners returned by rectPolygon), used as the reference point for
 * measuring range and for snapping the measuring tool.
 *
 * @param {{x: number, y: number}[]} polygon - As returned by rectPolygon.
 * @returns {{x: number, y: number}}
 */
export function frontCentre(polygon) {
  return {
    x: (polygon[0].x + polygon[1].x) / 2,
    y: (polygon[0].y + polygon[1].y) / 2,
  }
}

/**
 * Ray-casting point-in-polygon test. Works for simple convex or concave
 * polygons (terrain feature outlines are hand-authored and not always
 * convex, unlike unit footprints).
 *
 * @param {{x: number, y: number}} point
 * @param {{x: number, y: number}[]} polygon
 * @returns {boolean}
 */
export function pointInPolygon(point, polygon) {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const vi = polygon[i]
    const vj = polygon[j]
    const intersects =
      vi.y > point.y !== vj.y > point.y &&
      point.x < ((vj.x - vi.x) * (point.y - vi.y)) / (vj.y - vi.y) + vi.x
    if (intersects) inside = !inside
  }
  return inside
}

/**
 * Shortest distance from a point to a line segment.
 *
 * @param {{x: number, y: number}} point
 * @param {{x: number, y: number}} a - Segment start.
 * @param {{x: number, y: number}} b - Segment end.
 * @returns {number}
 */
export function distancePointToSegment(point, a, b) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSq = dx * dx + dy * dy
  let t = lengthSq === 0 ? 0 : ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSq
  t = clamp(t, 0, 1)
  const projX = a.x + t * dx
  const projY = a.y + t * dy
  return Math.hypot(point.x - projX, point.y - projY)
}

/**
 * Shortest distance from a point to a polygon's boundary. Returns 0 if
 * the point lies inside the polygon, matching "range to nearest point of
 * the target's footprint" in DESIGN.md section 9.2, where a point inside
 * the footprint is at range zero.
 *
 * @param {{x: number, y: number}} point
 * @param {{x: number, y: number}[]} polygon
 * @returns {number}
 */
export function distancePointToPolygon(point, polygon) {
  if (pointInPolygon(point, polygon)) return 0
  let min = Infinity
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    min = Math.min(min, distancePointToSegment(point, polygon[j], polygon[i]))
  }
  return min
}

/**
 * Projects a convex polygon's vertices onto an axis and returns the
 * [min, max] interval. Internal helper for the separating axis theorem.
 *
 * @param {{x: number, y: number}[]} polygon
 * @param {{x: number, y: number}} axis - Does not need to be normalised.
 * @returns {[number, number]}
 */
function projectOntoAxis(polygon, axis) {
  let min = Infinity
  let max = -Infinity
  for (const p of polygon) {
    const dot = p.x * axis.x + p.y * axis.y
    min = Math.min(min, dot)
    max = Math.max(max, dot)
  }
  return [min, max]
}

/**
 * Tests whether two convex polygons overlap using the separating axis
 * theorem. Used for footprint-overlap checks during movement (a unit's
 * path must not end overlapping another unit's footprint).
 *
 * @param {{x: number, y: number}[]} polyA - Convex polygon (e.g. a unit
 *   footprint from rectPolygon).
 * @param {{x: number, y: number}[]} polyB - Convex polygon.
 * @returns {boolean} True if the polygons overlap or touch.
 */
export function polygonsIntersectSAT(polyA, polyB) {
  const polygons = [polyA, polyB]
  for (const polygon of polygons) {
    for (let i = 0; i < polygon.length; i += 1) {
      const a = polygon[i]
      const b = polygon[(i + 1) % polygon.length]
      const axis = { x: -(b.y - a.y), y: b.x - a.x }
      const [minA, maxA] = projectOntoAxis(polyA, axis)
      const [minB, maxB] = projectOntoAxis(polyB, axis)
      if (maxA < minB || maxB < minA) return false
    }
  }
  return true
}

/**
 * Chaikin's corner-cutting algorithm: smooths a polyline by repeatedly
 * replacing each edge with two points one quarter and three quarters
 * along it. DESIGN.md section 6.3 calls for one or two iterations on
 * extracted contour lines so they don't look like raw marching-squares
 * output.
 *
 * @param {{x: number, y: number}[]} points - The polyline to smooth. Not
 *   mutated.
 * @param {number} [iterations] - Defaults to 1.
 * @returns {{x: number, y: number}[]} A new, smoothed polyline.
 */
export function chaikinSmooth(points, iterations = 1) {
  let result = points
  for (let pass = 0; pass < iterations; pass += 1) {
    if (result.length < 3) break
    const next = [result[0]]
    for (let i = 0; i < result.length - 1; i += 1) {
      const a = result[i]
      const b = result[i + 1]
      next.push(
        { x: lerp(a.x, b.x, 0.25), y: lerp(a.y, b.y, 0.25) },
        { x: lerp(a.x, b.x, 0.75), y: lerp(a.y, b.y, 0.75) },
      )
    }
    next.push(result[result.length - 1])
    result = next
  }
  return result
}
