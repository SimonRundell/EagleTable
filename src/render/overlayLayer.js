/**
 * Everything drawn on top of (or, for range rings, just below) the units
 * themselves: range rings and the fire arc for the selected unit, pinned
 * and in-progress measurements with range-band colouring, the line of
 * sight tool's result line, and the optional whole-map visibility
 * shading for a selected unit. DESIGN.md sections 5, 9.3 and 11.3.
 */
import { getUnitFrontCentre, getUnitArcDegrees } from '../engine/units.js'
import { getWeapon, getRangeBand, getScale } from '../engine/rules.js'

const BAND_COLOURS = {
  Close: '#9c3b3b',
  Effective: '#b26a00',
  Long: '#3f6b3f',
}

/** Small helper: a text label on a parchment-coloured background, for readability over any terrain. */
function drawLabel(ctx, text, x, y) {
  ctx.font = '11px "Crimson Pro", Georgia, serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const metrics = ctx.measureText(text)
  const padX = 4
  const padY = 2
  ctx.fillStyle = 'rgba(247, 241, 227, 0.9)'
  ctx.fillRect(x - metrics.width / 2 - padX, y - 7 - padY, metrics.width + padX * 2, 14 + padY * 2)
  ctx.fillStyle = '#3a2f1c'
  ctx.fillText(text, x, y)
}

/**
 * Draws range rings (one per weapon range band) and a shaded fire-arc
 * wedge for a unit, using its first weapon. Purely a visualisation aid:
 * does not enforce anything.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} unit
 * @param {import('./camera.js').Camera} camera
 */
export function renderRangeRings(ctx, unit, camera) {
  if (!unit?.weapons?.length) return
  const weapon = getWeapon(unit.weapons[0])
  const origin = getUnitFrontCentre(unit)
  const screenOrigin = camera.worldToScreen(origin.x, origin.y)
  const arcDegrees = getUnitArcDegrees(unit)
  const maxRangeIn = Math.max(...weapon.bands.map((b) => b.maxIn))
  const screenRadius = maxRangeIn * camera.scale

  ctx.save()
  if (arcDegrees < 360) {
    const halfRad = (arcDegrees / 2) * (Math.PI / 180)
    ctx.beginPath()
    ctx.moveTo(screenOrigin.x, screenOrigin.y)
    ctx.arc(screenOrigin.x, screenOrigin.y, screenRadius, unit.facing - halfRad, unit.facing + halfRad)
    ctx.closePath()
    ctx.fillStyle = 'rgba(224, 188, 114, 0.12)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(224, 188, 114, 0.7)'
    ctx.lineWidth = 1
    ctx.stroke()
  } else {
    ctx.beginPath()
    ctx.arc(screenOrigin.x, screenOrigin.y, screenRadius, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(224, 188, 114, 0.08)'
    ctx.fill()
  }
  ctx.restore()

  ctx.save()
  ctx.strokeStyle = 'rgba(58, 47, 28, 0.55)'
  ctx.setLineDash([4, 3])
  ctx.lineWidth = 1
  for (const band of weapon.bands) {
    const r = band.maxIn * camera.scale
    ctx.beginPath()
    ctx.arc(screenOrigin.x, screenOrigin.y, r, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()

  for (const band of weapon.bands) {
    const r = band.maxIn * camera.scale
    drawLabel(ctx, `${band.name} ${band.maxIn}in`, screenOrigin.x, screenOrigin.y - r)
  }
}

/**
 * @typedef {object} Measurement
 * @property {{x: number, y: number}} start
 * @property {{x: number, y: number}} end
 * @property {string | null} fromUnitId - If the start snapped to a unit,
 *   its range bands colour the line.
 * @property {boolean} pinned - Pinned measurements are solid; the one
 *   still being dragged is dashed.
 */

/**
 * Draws every pinned measurement plus the in-progress one, each labelled
 * with its length in inches and yards and, if it started from a unit,
 * which range band it falls in.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Measurement[]} measurements
 * @param {object[]} units
 * @param {import('./camera.js').Camera} camera
 */
export function renderMeasurements(ctx, measurements, units, camera) {
  const scale = getScale()
  const unitsById = new Map(units.map((u) => [u.id, u]))
  for (const m of measurements) {
    const distIn = Math.hypot(m.end.x - m.start.x, m.end.y - m.start.y)
    const distYd = distIn * scale.inchesToYards
    let colour = '#3a2f1c'
    let bandLabel = ''
    const fromUnit = m.fromUnitId ? unitsById.get(m.fromUnitId) : null
    if (fromUnit?.weapons?.length) {
      const band = getRangeBand(fromUnit.weapons[0], distIn)
      bandLabel = band ? ` — ${band.name}` : ' — Out of range'
      colour = band ? (BAND_COLOURS[band.name] ?? colour) : '#6b6358'
    }

    const a = camera.worldToScreen(m.start.x, m.start.y)
    const b = camera.worldToScreen(m.end.x, m.end.y)
    ctx.save()
    ctx.strokeStyle = colour
    ctx.lineWidth = 2
    if (!m.pinned) ctx.setLineDash([6, 4])
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.stroke()
    ctx.fillStyle = colour
    for (const p of [a, b]) {
      ctx.beginPath()
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()

    const label = `${distIn.toFixed(1)}in / ${Math.round(distYd)}yd${bandLabel}`
    drawLabel(ctx, label, (a.x + b.x) / 2, (a.y + b.y) / 2 - 10)
  }
}

/**
 * Draws the line-of-sight tool's result: green for clear, amber for
 * partial (the target's lower half is hidden by a crest), red for
 * blocked, with a cross marking where the line is first obstructed.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{x: number, y: number}} fromPoint
 * @param {{x: number, y: number}} toPoint
 * @param {import('../engine/los.js').LosResult} result
 * @param {import('./camera.js').Camera} camera
 */
export function renderLosLine(ctx, fromPoint, toPoint, result, camera) {
  const colour = !result.visible ? '#b3261e' : result.partial ? '#b26a00' : '#2e7d32'
  const a = camera.worldToScreen(fromPoint.x, fromPoint.y)
  const b = camera.worldToScreen(toPoint.x, toPoint.y)
  ctx.save()
  ctx.strokeStyle = colour
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.moveTo(a.x, a.y)
  ctx.lineTo(b.x, b.y)
  ctx.stroke()
  ctx.restore()

  const statusLabel = !result.visible ? 'Blocked' : result.partial ? 'Partially hidden' : 'Clear'
  drawLabel(ctx, statusLabel, (a.x + b.x) / 2, (a.y + b.y) / 2 - 10)

  if (result.blockedAt) {
    const s = camera.worldToScreen(result.blockedAt.x, result.blockedAt.y)
    ctx.save()
    ctx.strokeStyle = colour
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(s.x - 5, s.y - 5)
    ctx.lineTo(s.x + 5, s.y + 5)
    ctx.moveTo(s.x + 5, s.y - 5)
    ctx.lineTo(s.x - 5, s.y + 5)
    ctx.stroke()
    ctx.restore()
  }
}

/**
 * Draws a precomputed visibility grid (see Renderer's
 * `computeVisibilityShading`) as a translucent tint: green where the
 * selected unit can see, nothing where it can't.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{visible: Uint8Array, cols: number, rows: number, stepIn: number}} grid
 * @param {import('./camera.js').Camera} camera
 */
export function renderVisibilityShading(ctx, grid, camera) {
  const cellScreenSize = grid.stepIn * camera.scale
  ctx.save()
  ctx.fillStyle = 'rgba(63, 107, 63, 0.22)'
  for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      if (!grid.visible[row * grid.cols + col]) continue
      const world = { x: col * grid.stepIn, y: row * grid.stepIn }
      const s = camera.worldToScreen(world.x - grid.stepIn / 2, world.y - grid.stepIn / 2)
      ctx.fillRect(s.x, s.y, cellScreenSize, cellScreenSize)
    }
  }
  ctx.restore()
}
