/**
 * The battlefield's imperative canvas renderer. Owns the camera, the
 * cached terrain bitmap, the live grid overlay and the minimap. Pan and
 * zoom are handled here directly, since they are high-frequency pointer
 * events that should never flow through React state. Anything a human
 * reads in a panel (which toggles are on, which unit is selected) stays
 * in React; this class just applies it when told.
 *
 * Redraws happen synchronously whenever something changes (DESIGN.md
 * section 11.2's "dirty flag" idea, without deferring the repaint to the
 * next requestAnimationFrame): a browser suspends rAF callbacks for a
 * backgrounded or hidden tab, which would otherwise leave the canvas
 * blank until the tab regains focus. The terrain bitmap is cached and
 * only rebuilt when the camera's scale or the viewport size actually
 * changes, so repeated synchronous redraws stay cheap.
 */
import { buildHeightRaster, extractContours, normalizeMapFeatures } from '../engine/terrain.js'
import { Camera } from './camera.js'
import { renderTerrainLayer } from './terrainLayer.js'
import { palette } from './symbols.js'

const MINIMAP_MAX_WIDTH = 160
const MINIMAP_MARGIN = 10

export class Renderer {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    this.map = null
    this.raster = null
    this.contours = []
    this.camera = null
    this.showGrid = false
    this.showContours = true
    this.panning = false
    this.spaceHeld = false
    this.lastPointer = { x: 0, y: 0 }
    this.terrainCache = null
    this.minimapCanvas = null
    this.miniCamera = null

    this._onPointerDown = this.handlePointerDown.bind(this)
    this._onPointerMove = this.handlePointerMove.bind(this)
    this._onPointerUp = this.handlePointerUp.bind(this)
    this._onWheel = this.handleWheel.bind(this)
    this.attachEvents()
  }

  attachEvents() {
    this.canvas.addEventListener('pointerdown', this._onPointerDown)
    this.canvas.addEventListener('pointermove', this._onPointerMove)
    this.canvas.addEventListener('pointerup', this._onPointerUp)
    this.canvas.addEventListener('pointercancel', this._onPointerUp)
    this.canvas.addEventListener('wheel', this._onWheel, { passive: false })
  }

  detachEvents() {
    this.canvas.removeEventListener('pointerdown', this._onPointerDown)
    this.canvas.removeEventListener('pointermove', this._onPointerMove)
    this.canvas.removeEventListener('pointerup', this._onPointerUp)
    this.canvas.removeEventListener('pointercancel', this._onPointerUp)
    this.canvas.removeEventListener('wheel', this._onWheel)
  }

  /** @param {boolean} held - Whether the space bar is currently held. */
  setSpaceHeld(held) {
    this.spaceHeld = held
  }

  handlePointerDown(e) {
    const isPanTrigger = e.button === 1 || (e.button === 0 && this.spaceHeld)
    if (!isPanTrigger) return
    this.panning = true
    this.lastPointer = { x: e.clientX, y: e.clientY }
    this.canvas.setPointerCapture(e.pointerId)
    e.preventDefault()
  }

  handlePointerMove(e) {
    if (!this.panning || !this.camera) return
    const dx = e.clientX - this.lastPointer.x
    const dy = e.clientY - this.lastPointer.y
    this.lastPointer = { x: e.clientX, y: e.clientY }
    this.camera.pan(dx, dy)
    this.markDirty()
  }

  handlePointerUp(e) {
    if (!this.panning) return
    this.panning = false
    if (this.canvas.hasPointerCapture?.(e.pointerId)) {
      this.canvas.releasePointerCapture(e.pointerId)
    }
  }

  handleWheel(e) {
    if (!this.camera) return
    e.preventDefault()
    const rect = this.canvas.getBoundingClientRect()
    const sx = e.clientX - rect.left
    const sy = e.clientY - rect.top
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12
    this.camera.zoomAt(sx, sy, factor)
    this.markDirty()
  }

  /**
   * Loads a scenario's map: rasterises its hills, extracts contours,
   * resets the camera to frame the whole table, and rebuilds the
   * minimap. Call once per scenario (or when the scenario changes).
   *
   * @param {object} map - A scenario's `map` object.
   */
  loadScenario(rawMap) {
    const map = normalizeMapFeatures(rawMap)
    this.map = map
    this.raster = buildHeightRaster(map)
    this.contours = extractContours(this.raster, map.contourIntervalM ?? 5)
    this.camera = new Camera({ widthIn: map.widthIn, heightIn: map.heightIn })
    this.resize()
    this.camera.fitToTable()
    this.buildMinimapCache()
    this.terrainCache = null
    this.markDirty()
  }

  /** Re-reads the canvas's CSS size and updates the camera and DPR scale. */
  resize() {
    if (!this.camera) return
    const rect = this.canvas.getBoundingClientRect()
    const width = Math.max(1, Math.round(rect.width))
    const height = Math.max(1, Math.round(rect.height))
    const dpr = window.devicePixelRatio || 1
    this.canvas.width = width * dpr
    this.canvas.height = height * dpr
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    this.camera.resize(width, height)
    this.terrainCache = null
    this.markDirty()
  }

  /** @param {boolean} visible */
  setGrid(visible) {
    if (this.showGrid === visible) return
    this.showGrid = visible
    this.markDirty()
  }

  /** @param {boolean} visible */
  setContours(visible) {
    if (this.showContours === visible) return
    this.showContours = visible
    this.terrainCache = null
    this.markDirty()
  }

  /** Frames the whole table, as if freshly loaded. */
  fitToTable() {
    if (!this.camera) return
    this.camera.fitToTable()
    this.markDirty()
  }

  /** Redraws immediately. See the class doc comment for why this isn't rAF-deferred. */
  markDirty() {
    this.draw()
  }

  draw() {
    if (!this.map || !this.camera) return
    const needsRebuild =
      !this.terrainCache ||
      this.terrainCache.scale !== this.camera.scale ||
      this.terrainCache.viewportWidth !== this.camera.viewportWidth ||
      this.terrainCache.viewportHeight !== this.camera.viewportHeight
    if (needsRebuild) this.rebuildTerrainCache()

    const offsetX = (this.terrainCache.centreX - this.camera.centreX) * this.camera.scale
    const offsetY = (this.terrainCache.centreY - this.camera.centreY) * this.camera.scale

    this.ctx.clearRect(0, 0, this.camera.viewportWidth, this.camera.viewportHeight)
    this.ctx.drawImage(this.terrainCache.canvas, offsetX, offsetY)
    if (this.showGrid) this.drawGrid()
    this.drawMinimap()
  }

  rebuildTerrainCache() {
    if (!this.terrainCacheCanvas) this.terrainCacheCanvas = document.createElement('canvas')
    this.terrainCacheCanvas.width = this.camera.viewportWidth
    this.terrainCacheCanvas.height = this.camera.viewportHeight
    const octx = this.terrainCacheCanvas.getContext('2d')
    octx.clearRect(0, 0, this.camera.viewportWidth, this.camera.viewportHeight)
    renderTerrainLayer(octx, {
      map: this.map,
      raster: this.raster,
      contours: this.contours,
      camera: this.camera,
      showContours: this.showContours,
    })
    this.terrainCache = {
      canvas: this.terrainCacheCanvas,
      centreX: this.camera.centreX,
      centreY: this.camera.centreY,
      scale: this.camera.scale,
      viewportWidth: this.camera.viewportWidth,
      viewportHeight: this.camera.viewportHeight,
    }
  }

  drawGrid() {
    const ctx = this.ctx
    const camera = this.camera
    const worldTL = camera.screenToWorld(0, 0)
    const worldBR = camera.screenToWorld(camera.viewportWidth, camera.viewportHeight)
    const startX = Math.max(0, Math.floor(worldTL.x))
    const endX = Math.min(this.map.widthIn, Math.ceil(worldBR.x))
    const startY = Math.max(0, Math.floor(worldTL.y))
    const endY = Math.min(this.map.heightIn, Math.ceil(worldBR.y))

    for (let x = startX; x <= endX; x += 1) {
      const heavy = x % 6 === 0
      ctx.strokeStyle = heavy ? palette.gridHeavy : palette.grid
      ctx.lineWidth = heavy ? 1.2 : 0.6
      const a = camera.worldToScreen(x, Math.max(0, startY))
      const b = camera.worldToScreen(x, Math.min(this.map.heightIn, endY))
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
    }
    for (let y = startY; y <= endY; y += 1) {
      const heavy = y % 6 === 0
      ctx.strokeStyle = heavy ? palette.gridHeavy : palette.grid
      ctx.lineWidth = heavy ? 1.2 : 0.6
      const a = camera.worldToScreen(Math.max(0, startX), y)
      const b = camera.worldToScreen(Math.min(this.map.widthIn, endX), y)
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
    }
  }

  buildMinimapCache() {
    const aspect = this.map.heightIn / this.map.widthIn
    const width = MINIMAP_MAX_WIDTH
    const height = Math.round(width * aspect)
    this.minimapCanvas = document.createElement('canvas')
    this.minimapCanvas.width = width
    this.minimapCanvas.height = height
    this.miniCamera = new Camera({ widthIn: this.map.widthIn, heightIn: this.map.heightIn })
    this.miniCamera.resize(width, height)
    this.miniCamera.fitToTable()
    const mctx = this.minimapCanvas.getContext('2d')
    renderTerrainLayer(mctx, {
      map: this.map,
      raster: this.raster,
      contours: this.contours,
      camera: this.miniCamera,
      showContours: true,
    })
  }

  drawMinimap() {
    if (!this.minimapCanvas) return
    const ctx = this.ctx
    const x = this.camera.viewportWidth - this.minimapCanvas.width - MINIMAP_MARGIN
    const y = this.camera.viewportHeight - this.minimapCanvas.height - MINIMAP_MARGIN

    ctx.save()
    ctx.globalAlpha = 0.95
    ctx.drawImage(this.minimapCanvas, x, y)
    ctx.globalAlpha = 1
    ctx.strokeStyle = palette.contourIndex
    ctx.lineWidth = 1.5
    ctx.strokeRect(x, y, this.minimapCanvas.width, this.minimapCanvas.height)

    const worldTL = this.camera.screenToWorld(0, 0)
    const worldBR = this.camera.screenToWorld(this.camera.viewportWidth, this.camera.viewportHeight)
    const miniTL = this.miniCamera.worldToScreen(worldTL.x, worldTL.y)
    const miniBR = this.miniCamera.worldToScreen(worldBR.x, worldBR.y)
    ctx.strokeStyle = '#a43d3d'
    ctx.lineWidth = 1.5
    ctx.strokeRect(x + miniTL.x, y + miniTL.y, miniBR.x - miniTL.x, miniBR.y - miniTL.y)
    ctx.restore()
  }

  /** Removes DOM event listeners. */
  destroy() {
    this.detachEvents()
  }
}
