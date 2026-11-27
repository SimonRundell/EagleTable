/**
 * Procedural, schematic drawing for every terrain feature type (DESIGN.md
 * section 6.4). No bitmap art: every symbol is paths and shapes drawn
 * straight into the 2D canvas context, coloured from the palette below.
 *
 * Canvas has no CSS, so this is the one place colours are plain strings
 * rather than tokens from src/index.css (CLAUDE.md's single-stylesheet
 * rule explicitly exempts canvas drawing code). The palette here is a
 * hand-matched canvas equivalent of the Napoleonic mood in index.css.
 */
import { pointInPolygon } from '../engine/geometry.js'
import { hashStringToSeed, mulberry32 } from '../engine/rng.js'

export const palette = {
  ground: '#d9c9a0',
  contour: '#8a7452',
  contourIndex: '#6b5636',
  contourLabelBg: 'rgba(247, 241, 227, 0.88)',
  contourLabelText: '#3a2f1c',
  grid: 'rgba(58, 47, 28, 0.12)',
  gridHeavy: 'rgba(58, 47, 28, 0.28)',
  hillShade: 'rgba(90, 74, 45, 0.3)',
  woodsFill: 'rgba(107, 138, 88, 0.55)',
  woodsEdge: '#4f6b43',
  woodsTree: '#3c5733',
  brushFill: 'rgba(196, 189, 110, 0.45)',
  brushEdge: '#9c9358',
  brushHatch: '#8a7f45',
  fieldFill: 'rgba(222, 214, 173, 0.35)',
  fieldEdge: '#b7a978',
  fieldFurrow: 'rgba(150, 132, 86, 0.5)',
  marshFill: 'rgba(117, 150, 148, 0.45)',
  marshEdge: '#4d6e6a',
  marshDash: '#3d5c58',
  buildingFill: '#5b4a3a',
  buildingHatch: 'rgba(0, 0, 0, 0.25)',
  buildingEdge: '#2e2419',
  buildingLabel: '#f2e9d6',
  roadFill: '#c7a86b',
  roadEdge: '#8a7045',
  streamFill: '#4f7f94',
  streamEdge: '#375a69',
  fordBar: '#e4d9b8',
  bridgeTick: '#6b4e30',
}

/** Traces a world-space polygon as a closed canvas path. */
export function tracePolygon(ctx, polygon, camera) {
  ctx.beginPath()
  polygon.forEach((p, i) => {
    const s = camera.worldToScreen(p.x, p.y)
    if (i === 0) ctx.moveTo(s.x, s.y)
    else ctx.lineTo(s.x, s.y)
  })
  ctx.closePath()
}

/** Traces a world-space polyline (not closed) as a canvas path. */
export function tracePolyline(ctx, points, camera) {
  ctx.beginPath()
  points.forEach((p, i) => {
    const s = camera.worldToScreen(p.x, p.y)
    if (i === 0) ctx.moveTo(s.x, s.y)
    else ctx.lineTo(s.x, s.y)
  })
}

/** Shoelace formula, for deciding how many scatter marks a patch needs. */
function polygonArea(polygon) {
  let sum = 0
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    sum += polygon[j].x * polygon[i].y - polygon[i].x * polygon[j].y
  }
  return Math.abs(sum) / 2
}

/**
 * Scatters `count` points inside a polygon using a seeded RNG, so the
 * scatter is identical on every redraw instead of shimmering.
 *
 * @param {{x:number,y:number}[]} polygon - World-space polygon.
 * @param {number} count
 * @param {() => number} rng
 * @returns {{x:number,y:number}[]}
 */
function scatterInPolygon(polygon, count, rng) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of polygon) {
    minX = Math.min(minX, p.x)
    minY = Math.min(minY, p.y)
    maxX = Math.max(maxX, p.x)
    maxY = Math.max(maxY, p.y)
  }
  const points = []
  let attempts = 0
  while (points.length < count && attempts < count * 25) {
    attempts += 1
    const candidate = {
      x: minX + rng() * (maxX - minX),
      y: minY + rng() * (maxY - minY),
    }
    if (pointInPolygon(candidate, polygon)) points.push(candidate)
  }
  return points
}

/**
 * Woods: pale green fill, scattered tree-crown circles with a seeded
 * jitter, a thicker darker edge so the wood reads clearly against brush.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} feature - A `woods` feature, world-space polygon.
 * @param {import('./camera.js').Camera} camera
 * @param {number} featureIndex - Used to seed the tree scatter.
 */
export function drawWoods(ctx, feature, camera, featureIndex) {
  tracePolygon(ctx, feature.polygon, camera)
  ctx.fillStyle = palette.woodsFill
  ctx.fill()
  ctx.strokeStyle = palette.woodsEdge
  ctx.lineWidth = 1.5
  ctx.stroke()

  const rng = mulberry32(hashStringToSeed(`woods-${featureIndex}`))
  const area = polygonArea(feature.polygon)
  const count = Math.max(6, Math.min(140, Math.round(area / 2.2)))
  const trees = scatterInPolygon(feature.polygon, count, rng)
  ctx.fillStyle = palette.woodsTree
  for (const tree of trees) {
    const s = camera.worldToScreen(tree.x, tree.y)
    const radius = (1.1 + rng() * 0.9) * Math.max(0.6, Math.min(1.4, camera.scale / 20))
    ctx.beginPath()
    ctx.arc(s.x, s.y, radius * 2.2, 0, Math.PI * 2)
    ctx.fill()
  }
}

/**
 * Brush: stippled yellow-green hatch over a pale fill.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} feature
 * @param {import('./camera.js').Camera} camera
 * @param {number} featureIndex
 */
export function drawBrush(ctx, feature, camera, featureIndex) {
  tracePolygon(ctx, feature.polygon, camera)
  ctx.fillStyle = palette.brushFill
  ctx.fill()
  ctx.strokeStyle = palette.brushEdge
  ctx.lineWidth = 1
  ctx.stroke()

  const rng = mulberry32(hashStringToSeed(`brush-${featureIndex}`))
  const area = polygonArea(feature.polygon)
  const count = Math.max(10, Math.min(220, Math.round(area / 1.1)))
  const marks = scatterInPolygon(feature.polygon, count, rng)
  ctx.strokeStyle = palette.brushHatch
  ctx.lineWidth = 1
  for (const mark of marks) {
    const s = camera.worldToScreen(mark.x, mark.y)
    const len = 2 + rng() * 2
    ctx.beginPath()
    ctx.moveTo(s.x - len, s.y + len * 0.5)
    ctx.lineTo(s.x + len, s.y - len * 0.5)
    ctx.stroke()
  }
}

/**
 * Field: a very pale tint with faint furrow lines running across it.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} feature
 * @param {import('./camera.js').Camera} camera
 */
export function drawField(ctx, feature, camera) {
  tracePolygon(ctx, feature.polygon, camera)
  ctx.fillStyle = palette.fieldFill
  ctx.fill()
  ctx.strokeStyle = palette.fieldEdge
  ctx.lineWidth = 1
  ctx.stroke()

  ctx.save()
  tracePolygon(ctx, feature.polygon, camera)
  ctx.clip()
  const minY = Math.min(...feature.polygon.map((p) => p.y))
  const maxY = Math.max(...feature.polygon.map((p) => p.y))
  const minX = Math.min(...feature.polygon.map((p) => p.x))
  const maxX = Math.max(...feature.polygon.map((p) => p.x))
  ctx.strokeStyle = palette.fieldFurrow
  ctx.lineWidth = 1
  const spacingIn = 1.5
  for (let y = minY; y <= maxY; y += spacingIn) {
    const a = camera.worldToScreen(minX, y)
    const b = camera.worldToScreen(maxX, y)
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.stroke()
  }
  ctx.restore()
}

/**
 * Marsh: blue-green fill with short horizontal dashes scattered across
 * it.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} feature
 * @param {import('./camera.js').Camera} camera
 * @param {number} featureIndex
 */
export function drawMarsh(ctx, feature, camera, featureIndex) {
  tracePolygon(ctx, feature.polygon, camera)
  ctx.fillStyle = palette.marshFill
  ctx.fill()
  ctx.strokeStyle = palette.marshEdge
  ctx.lineWidth = 1
  ctx.stroke()

  const rng = mulberry32(hashStringToSeed(`marsh-${featureIndex}`))
  const area = polygonArea(feature.polygon)
  const count = Math.max(8, Math.min(160, Math.round(area / 1.8)))
  const marks = scatterInPolygon(feature.polygon, count, rng)
  ctx.strokeStyle = palette.marshDash
  ctx.lineWidth = 1.2
  for (const mark of marks) {
    const s = camera.worldToScreen(mark.x, mark.y)
    const len = 2.5 + rng() * 1.5
    ctx.beginPath()
    ctx.moveTo(s.x - len, s.y)
    ctx.lineTo(s.x + len, s.y)
    ctx.stroke()
  }
}

/**
 * Building: a dark rectangle with diagonal hatching and its name in
 * small label text.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} feature - A `building` feature; may have a `name`.
 * @param {import('./camera.js').Camera} camera
 */
export function drawBuilding(ctx, feature, camera) {
  tracePolygon(ctx, feature.polygon, camera)
  ctx.fillStyle = palette.buildingFill
  ctx.fill()

  ctx.save()
  tracePolygon(ctx, feature.polygon, camera)
  ctx.clip()
  const s0 = camera.worldToScreen(feature.polygon[0].x, feature.polygon[0].y)
  ctx.strokeStyle = palette.buildingHatch
  ctx.lineWidth = 1
  for (let offset = -200; offset <= 200; offset += 6) {
    ctx.beginPath()
    ctx.moveTo(s0.x + offset, s0.y - 200)
    ctx.lineTo(s0.x + offset + 200, s0.y + 200)
    ctx.stroke()
  }
  ctx.restore()

  tracePolygon(ctx, feature.polygon, camera)
  ctx.strokeStyle = palette.buildingEdge
  ctx.lineWidth = 1.5
  ctx.stroke()

  if (feature.name) {
    const cx = feature.polygon.reduce((sum, p) => sum + p.x, 0) / feature.polygon.length
    const cy = feature.polygon.reduce((sum, p) => sum + p.y, 0) / feature.polygon.length
    const s = camera.worldToScreen(cx, cy)
    ctx.fillStyle = palette.buildingLabel
    ctx.font = '11px "Crimson Pro", Georgia, serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(feature.name, s.x, s.y + 16)
  }
}

/** Draws a world-space polyline as a two-tone band (edge, then fill). */
function drawBand(ctx, points, camera, widthIn, fillColour, edgeColour) {
  const widthPx = Math.max(1, widthIn * camera.scale)
  tracePolyline(ctx, points, camera)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = edgeColour
  ctx.lineWidth = widthPx + 2
  ctx.stroke()
  tracePolyline(ctx, points, camera)
  ctx.strokeStyle = fillColour
  ctx.lineWidth = widthPx
  ctx.stroke()
}

/**
 * Road: a tan band with a darker edge.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} feature - A `road` feature; `polyline` and `widthIn`.
 * @param {import('./camera.js').Camera} camera
 */
export function drawRoad(ctx, feature, camera) {
  drawBand(ctx, feature.polyline, camera, feature.widthIn ?? 1, palette.roadFill, palette.roadEdge)
}

/**
 * Bridge: a road band with cross ticks ("sleepers") along its length.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} feature - A `bridge` feature; `polyline` and `widthIn`.
 * @param {import('./camera.js').Camera} camera
 */
export function drawBridge(ctx, feature, camera) {
  const widthIn = feature.widthIn ?? 1
  drawBand(ctx, feature.polyline, camera, widthIn, palette.roadFill, palette.roadEdge)

  ctx.strokeStyle = palette.bridgeTick
  ctx.lineWidth = 2
  for (let i = 0; i < feature.polyline.length - 1; i += 1) {
    const a = feature.polyline[i]
    const b = feature.polyline[i + 1]
    const segLen = Math.hypot(b.x - a.x, b.y - a.y)
    const steps = Math.max(1, Math.round(segLen / 0.8))
    const dx = (b.x - a.x) / steps
    const dy = (b.y - a.y) / steps
    const nx = -dy
    const ny = dx
    const nLen = Math.hypot(nx, ny) || 1
    for (let s = 0; s <= steps; s += 1) {
      const px = a.x + dx * s
      const py = a.y + dy * s
      const p1 = camera.worldToScreen(px + (nx / nLen) * widthIn * 0.5, py + (ny / nLen) * widthIn * 0.5)
      const p2 = camera.worldToScreen(px - (nx / nLen) * widthIn * 0.5, py - (ny / nLen) * widthIn * 0.5)
      ctx.beginPath()
      ctx.moveTo(p1.x, p1.y)
      ctx.lineTo(p2.x, p2.y)
      ctx.stroke()
    }
  }
}

/**
 * Stream: a blue band with short bars marking any fords.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} feature - A `stream` feature; `polyline`, `widthIn`,
 *   optional `fords` (an array of [x, y] points).
 * @param {import('./camera.js').Camera} camera
 */
export function drawStream(ctx, feature, camera) {
  const widthIn = feature.widthIn ?? 0.6
  drawBand(ctx, feature.polyline, camera, widthIn, palette.streamFill, palette.streamEdge)

  if (!feature.fords?.length) return
  ctx.strokeStyle = palette.fordBar
  ctx.lineWidth = 2
  for (const [fx, fy] of feature.fords) {
    let best = null
    let bestDist = Infinity
    for (let i = 0; i < feature.polyline.length - 1; i += 1) {
      const a = feature.polyline[i]
      const b = feature.polyline[i + 1]
      const midx = (a.x + b.x) / 2
      const midy = (a.y + b.y) / 2
      const d = Math.hypot(fx - midx, fy - midy)
      if (d < bestDist) {
        bestDist = d
        best = { a, b }
      }
    }
    if (!best) continue
    const dx = best.b.x - best.a.x
    const dy = best.b.y - best.a.y
    const len = Math.hypot(dx, dy) || 1
    const nx = -dy / len
    const ny = dx / len
    const half = (widthIn * 0.7) / 2 + 0.3
    const p1 = camera.worldToScreen(fx + nx * half, fy + ny * half)
    const p2 = camera.worldToScreen(fx - nx * half, fy - ny * half)
    ctx.beginPath()
    ctx.moveTo(p1.x, p1.y)
    ctx.lineTo(p2.x, p2.y)
    ctx.stroke()
  }
}
