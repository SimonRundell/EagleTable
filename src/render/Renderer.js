/**
 * The battlefield's imperative canvas renderer. Owns the camera, the
 * cached terrain bitmap, the units on the table, the active tool
 * (select, measure, line of sight) and the live grid/range-ring/overlay
 * drawing. Pan and zoom are handled here directly, since they are
 * high-frequency pointer events that should never flow through React
 * state. Anything a human reads in a panel (which toggles are on, which
 * unit is selected) stays in React, notified through the
 * `onSelectionChange` callback; this class just applies what it's told
 * and reports back what was clicked.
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
import { hasLineOfSight } from '../engine/los.js'
import { getUnitFootprint } from '../engine/units.js'
import { Camera } from './camera.js'
import { renderTerrainLayer } from './terrainLayer.js'
import { palette } from './symbols.js'
import { renderUnitLayer } from './unitLayer.js'
import { renderRangeRings, renderMeasurements, renderLosLine, renderVisibilityShading } from './overlayLayer.js'
import { buildSpatialIndex, hitTestUnits, findNearestUnit } from './hitTest.js'

const MINIMAP_MAX_WIDTH = 160
const MINIMAP_MARGIN = 10
const CLICK_THRESHOLD_PX = 4
const VISIBILITY_GRID_STEP_IN = 1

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

    this.units = []
    this.spatialIndex = null
    this.selectedUnitId = null
    this.onSelectionChange = null
    this.onCanvasClick = null
    this.tool = 'select'
    this.showRangeRings = false
    this.showVisibilityShading = false
    this.visibilityGrid = null
    this.measurements = []
    this.pendingMeasurement = null
    this.losFromUnitId = null
    this.hoveredUnitId = null
    this.activeDrag = null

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

  /** Screen-space pointer position relative to the canvas, in CSS pixels. */
  localPoint(e) {
    const rect = this.canvas.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  handlePointerDown(e) {
    const isPanTrigger = e.button === 1 || (e.button === 0 && this.spaceHeld)
    if (isPanTrigger) {
      this.panning = true
      this.lastPointer = { x: e.clientX, y: e.clientY }
      this.canvas.setPointerCapture(e.pointerId)
      e.preventDefault()
      return
    }
    if (e.button !== 0 || !this.camera) return

    const local = this.localPoint(e)
    const world = this.camera.screenToWorld(local.x, local.y)
    this.activeDrag = { pointerId: e.pointerId, downScreen: { x: e.clientX, y: e.clientY } }

    if (this.tool === 'measure') {
      const snapped = e.altKey ? null : findNearestUnit(world, this.units)
      const start = snapped ? { x: snapped.x, y: snapped.y } : world
      this.pendingMeasurement = { start, end: world, fromUnitId: snapped?.id ?? null, pinned: false }
      this.markDirty()
    }
    this.canvas.setPointerCapture(e.pointerId)
  }

  handlePointerMove(e) {
    if (this.panning) {
      const dx = e.clientX - this.lastPointer.x
      const dy = e.clientY - this.lastPointer.y
      this.lastPointer = { x: e.clientX, y: e.clientY }
      this.camera.pan(dx, dy)
      this.markDirty()
      return
    }
    if (!this.camera) return
    const local = this.localPoint(e)
    const world = this.camera.screenToWorld(local.x, local.y)

    if (this.tool === 'measure' && this.pendingMeasurement) {
      this.pendingMeasurement.end = world
      this.markDirty()
    }
    if (this.tool === 'los') {
      const hit = hitTestUnits(world, this.units, getUnitFootprint, this.spatialIndex)
      const nextHoveredId = hit?.id ?? null
      if (nextHoveredId !== this.hoveredUnitId) {
        this.hoveredUnitId = nextHoveredId
        this.markDirty()
      }
    }
  }

  handlePointerUp(e) {
    if (this.panning) {
      this.panning = false
      if (this.canvas.hasPointerCapture?.(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId)
      return
    }
    if (!this.activeDrag || this.activeDrag.pointerId !== e.pointerId) return

    const moved = Math.hypot(e.clientX - this.activeDrag.downScreen.x, e.clientY - this.activeDrag.downScreen.y)
    const isClick = moved < CLICK_THRESHOLD_PX
    const local = this.localPoint(e)
    const world = this.camera.screenToWorld(local.x, local.y)

    if (this.tool === 'measure') {
      if (this.pendingMeasurement) {
        this.pendingMeasurement.end = world
        this.pendingMeasurement.pinned = true
        this.measurements.push(this.pendingMeasurement)
        this.pendingMeasurement = null
      }
    } else if (this.tool === 'los') {
      if (isClick) {
        const hit = hitTestUnits(world, this.units, getUnitFootprint, this.spatialIndex)
        this.losFromUnitId = hit?.id ?? null
      }
    } else if (isClick) {
      // Select first, call out second: a game-action handler reacting to
      // this click (e.g. GamePage committing a move and wanting the
      // mover to stay selected afterward) gets the final say over
      // whatever plain selection this click would otherwise produce.
      const hit = hitTestUnits(world, this.units, getUnitFootprint, this.spatialIndex)
      this.setSelectedUnit(hit?.id ?? null)
      this.onCanvasClick?.(world, hit ?? null)
    }

    this.activeDrag = null
    if (this.canvas.hasPointerCapture?.(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId)
    this.markDirty()
  }

  handleWheel(e) {
    if (!this.camera) return
    e.preventDefault()
    const local = this.localPoint(e)
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12
    this.camera.zoomAt(local.x, local.y, factor)
    this.markDirty()
  }

  /**
   * Loads a scenario's map: rasterises its hills, extracts contours,
   * resets the camera to frame the whole table, and rebuilds the
   * minimap. Call once per scenario (or when the scenario changes).
   *
   * @param {object} rawMap - A scenario's `map` object.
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
    this.visibilityGrid = null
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

  /**
   * Replaces the units on the table and rebuilds the selection spatial
   * index. Mutating a unit returned from `getSelectedUnit()` and calling
   * this again (or `markDirty()`) is how formation changes get applied.
   *
   * @param {object[]} units - Unit instances (DESIGN.md section 7.1).
   */
  setUnits(units) {
    this.units = units
    this.spatialIndex = buildSpatialIndex(units, getUnitFootprint)
    this.visibilityGrid = null
    this.markDirty()
  }

  /** @param {(summary: object | null) => void} callback */
  setSelectionListener(callback) {
    this.onSelectionChange = callback
  }

  /**
   * @param {(worldPoint: {x: number, y: number}, hitUnit: object | null) => void} callback
   *   Fires on every plain click handled by the Select tool (not a drag,
   *   not a pan), whether or not it landed on a unit. Lets the host page
   *   drive game actions (picking a move destination, a charge or fire
   *   target) off the same click the renderer already uses for
   *   selection, without duplicating hit-testing in React.
   */
  setCanvasClickListener(callback) {
    this.onCanvasClick = callback
  }

  /** Recentres the camera on a world point without changing zoom (for the order-of-battle list). */
  centreOn(x, y) {
    if (!this.camera) return
    this.camera.centreX = x
    this.camera.centreY = y
    this.camera.clampCentre()
    this.markDirty()
  }

  /** @param {string | null} unitId */
  setSelectedUnit(unitId) {
    this.selectedUnitId = unitId
    this.visibilityGrid = null
    this.onSelectionChange?.(this.getSelectedUnitSummary())
    this.markDirty()
  }

  /** Selects the next (or previous) unit in table order, for the Tab key. */
  cycleSelection(direction) {
    if (this.units.length === 0) return
    const ids = this.units.map((u) => u.id)
    const currentIndex = ids.indexOf(this.selectedUnitId)
    const nextIndex = (currentIndex + direction + ids.length) % ids.length
    this.setSelectedUnit(ids[nextIndex])
  }

  /** @returns {object | null} A plain summary of the selected unit, for React. */
  getSelectedUnitSummary() {
    const unit = this.units.find((u) => u.id === this.selectedUnitId)
    if (!unit) return null
    return {
      id: unit.id,
      name: unit.name,
      nation: unit.nation,
      type: unit.type,
      men: unit.men,
      maxMen: unit.maxMen,
      formation: unit.formation,
      availableFormations: unit.availableFormations,
    }
  }

  /**
   * Changes a unit's formation. Phase 2 is the renderer and tools only:
   * this is an instant visual change with no movement cost or turn
   * sequence attached (that arrives with the engine in Phase 3).
   *
   * @param {string} unitId
   * @param {string} formation
   */
  setUnitFormation(unitId, formation) {
    const unit = this.units.find((u) => u.id === unitId)
    if (!unit) return
    unit.formation = formation
    if (unit.type === 'artillery') unit.status.limbered = formation === 'limbered'
    this.spatialIndex = buildSpatialIndex(this.units, getUnitFootprint)
    this.visibilityGrid = null
    this.onSelectionChange?.(this.getSelectedUnitSummary())
    this.markDirty()
  }

  /** @param {'select' | 'measure' | 'los'} tool */
  setTool(tool) {
    this.tool = tool
    this.pendingMeasurement = null
    this.hoveredUnitId = null
    this.markDirty()
  }

  /** Clears pinned measurements and the line-of-sight tool's "from" unit. */
  clearToolState() {
    this.measurements = []
    this.pendingMeasurement = null
    this.losFromUnitId = null
    this.hoveredUnitId = null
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

  /** @param {boolean} visible */
  setShowRangeRings(visible) {
    this.showRangeRings = visible
    this.markDirty()
  }

  /** @param {boolean} visible */
  setShowVisibilityShading(visible) {
    this.showVisibilityShading = visible
    if (visible) this.ensureVisibilityGrid()
    this.markDirty()
  }

  /**
   * Computes (and caches) which points on the table the selected unit
   * can see, for the "shade the area a selected unit can see" toggle
   * (DESIGN.md section 9.3). Recomputed only when the selection, a
   * unit's position/formation, or the scenario changes.
   */
  ensureVisibilityGrid() {
    const unit = this.units.find((u) => u.id === this.selectedUnitId)
    if (!unit || !this.raster) {
      this.visibilityGrid = null
      return
    }
    if (this.visibilityGrid?.forUnitId === unit.id) return

    const stepIn = VISIBILITY_GRID_STEP_IN
    const cols = Math.ceil(this.map.widthIn / stepIn) + 1
    const rows = Math.ceil(this.map.heightIn / stepIn) + 1
    const visible = new Uint8Array(cols * rows)
    const fromPoint = { x: unit.x, y: unit.y }
    const fromIsArtillery = unit.type === 'artillery'

    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const toPoint = { x: col * stepIn, y: row * stepIn }
        const result = hasLineOfSight({ raster: this.raster, map: this.map, fromPoint, toPoint, fromIsArtillery })
        visible[row * cols + col] = result.visible ? 1 : 0
      }
    }
    this.visibilityGrid = { visible, cols, rows, stepIn, forUnitId: unit.id }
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

    const ctx = this.ctx
    ctx.clearRect(0, 0, this.camera.viewportWidth, this.camera.viewportHeight)
    ctx.drawImage(this.terrainCache.canvas, offsetX, offsetY)
    if (this.showGrid) this.drawGrid()

    if (this.showVisibilityShading && this.visibilityGrid) {
      renderVisibilityShading(ctx, this.visibilityGrid, this.camera)
    }
    const selectedUnit = this.units.find((u) => u.id === this.selectedUnitId)
    if (this.showRangeRings && selectedUnit) renderRangeRings(ctx, selectedUnit, this.camera)

    renderUnitLayer(ctx, this.units, this.camera, this.selectedUnitId)

    const measurementsToDraw = this.pendingMeasurement
      ? [...this.measurements, this.pendingMeasurement]
      : this.measurements
    if (measurementsToDraw.length) renderMeasurements(ctx, measurementsToDraw, this.units, this.camera)

    if (this.tool === 'los' && this.losFromUnitId && this.hoveredUnitId && this.hoveredUnitId !== this.losFromUnitId) {
      const fromUnit = this.units.find((u) => u.id === this.losFromUnitId)
      const toUnit = this.units.find((u) => u.id === this.hoveredUnitId)
      if (fromUnit && toUnit) {
        const result = hasLineOfSight({
          raster: this.raster,
          map: this.map,
          fromPoint: { x: fromUnit.x, y: fromUnit.y },
          toPoint: { x: toUnit.x, y: toUnit.y },
          fromIsArtillery: fromUnit.type === 'artillery',
          toIsCavalry: toUnit.type === 'cavalry',
        })
        renderLosLine(ctx, { x: fromUnit.x, y: fromUnit.y }, { x: toUnit.x, y: toUnit.y }, result, this.camera)
      }
    }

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
