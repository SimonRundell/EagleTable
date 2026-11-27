/**
 * Draws the cached, rarely-redrawn part of the battlefield: ground tint,
 * hill shading, contour lines and terrain features (DESIGN.md section
 * 11.2, layers 1 to 4). Renderer.js draws this into an offscreen canvas
 * once per zoom level or scenario load, then blits it during pan so
 * panning never has to re-walk the terrain data.
 */
import {
  palette,
  tracePolyline,
  drawWoods,
  drawBrush,
  drawField,
  drawMarsh,
  drawBuilding,
  drawRoad,
  drawStream,
  drawBridge,
} from './symbols.js'

const FEATURE_DRAWERS = {
  woods: drawWoods,
  brush: drawBrush,
  field: drawField,
  marsh: drawMarsh,
  building: drawBuilding,
  road: drawRoad,
  stream: drawStream,
  bridge: drawBridge,
}

/**
 * Renders a soft hill-shading tint: a small offscreen bitmap, one pixel
 * per raster grid point, elevation mapped to alpha, scaled up with the
 * canvas's own smoothing for a cheap blur. DESIGN.md section 11.2 calls
 * this "very light, optional".
 *
 * @param {CanvasRenderingContext2D} ctx - Destination context.
 * @param {import('../engine/terrain.js').HeightRaster} raster
 * @param {import('./camera.js').Camera} camera
 * @param {object} map - The scenario's map object, for widthIn/heightIn.
 */
function drawHillShading(ctx, raster, camera, map) {
  let min = Infinity
  let max = -Infinity
  for (let i = 0; i < raster.data.length; i += 1) {
    if (raster.data[i] < min) min = raster.data[i]
    if (raster.data[i] > max) max = raster.data[i]
  }
  const range = Math.max(1e-6, max - min)
  if (range < 0.5) return

  const off = document.createElement('canvas')
  off.width = raster.cols
  off.height = raster.rows
  const octx = off.getContext('2d')
  const imageData = octx.createImageData(raster.cols, raster.rows)
  for (let i = 0; i < raster.data.length; i += 1) {
    const t = (raster.data[i] - min) / range
    const idx = i * 4
    imageData.data[idx] = 90
    imageData.data[idx + 1] = 74
    imageData.data[idx + 2] = 45
    imageData.data[idx + 3] = Math.round(t * 85)
  }
  octx.putImageData(imageData, 0, 0)

  const topLeft = camera.worldToScreen(0, 0)
  const bottomRight = camera.worldToScreen(map.widthIn, map.heightIn)
  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.drawImage(off, topLeft.x, topLeft.y, bottomRight.x - topLeft.x, bottomRight.y - topLeft.y)
  ctx.restore()
}

/**
 * Draws every contour line, with index contours (every 5th level) heavier
 * and labelled with their elevation.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {import('../engine/terrain.js').ContourLine[]} contours
 * @param {import('./camera.js').Camera} camera
 */
function drawContours(ctx, contours, camera) {
  for (const line of contours) {
    tracePolyline(ctx, line.points, camera)
    ctx.strokeStyle = line.isIndex ? palette.contourIndex : palette.contour
    ctx.lineWidth = line.isIndex ? 1.6 : 0.8
    ctx.stroke()
  }

  ctx.font = '10px "Crimson Pro", Georgia, serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const line of contours) {
    if (!line.isIndex || line.points.length === 0) continue
    const mid = line.points[Math.floor(line.points.length / 2)]
    const s = camera.worldToScreen(mid.x, mid.y)
    const label = `${Math.round(line.level)}m`
    const metrics = ctx.measureText(label)
    const padX = 3
    const padY = 2
    ctx.fillStyle = palette.contourLabelBg
    ctx.fillRect(
      s.x - metrics.width / 2 - padX,
      s.y - 6 - padY,
      metrics.width + padX * 2,
      12 + padY * 2,
    )
    ctx.fillStyle = palette.contourLabelText
    ctx.fillText(label, s.x, s.y)
  }
}

/**
 * Renders the full cached terrain layer (ground, hill shading, contours,
 * features) into the given context, which the caller is expected to have
 * already cleared and sized to the viewport.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} options
 * @param {object} options.map - The scenario's map object.
 * @param {import('../engine/terrain.js').HeightRaster} options.raster
 * @param {import('../engine/terrain.js').ContourLine[]} options.contours
 * @param {import('./camera.js').Camera} options.camera
 * @param {boolean} [options.showContours] - Defaults to true.
 */
export function renderTerrainLayer(ctx, { map, raster, contours, camera, showContours = true }) {
  const topLeft = camera.worldToScreen(0, 0)
  const bottomRight = camera.worldToScreen(map.widthIn, map.heightIn)
  const tableWidthPx = bottomRight.x - topLeft.x
  const tableHeightPx = bottomRight.y - topLeft.y

  ctx.fillStyle = palette.ground
  ctx.fillRect(topLeft.x, topLeft.y, tableWidthPx, tableHeightPx)

  drawHillShading(ctx, raster, camera, map)
  if (showContours) drawContours(ctx, contours, camera)

  ;(map.features ?? []).forEach((feature, index) => {
    const drawer = FEATURE_DRAWERS[feature.type]
    if (drawer) drawer(ctx, feature, camera, index)
  })

  ctx.strokeStyle = palette.contourIndex
  ctx.lineWidth = 2
  ctx.strokeRect(topLeft.x, topLeft.y, tableWidthPx, tableHeightPx)
}
