/**
 * The battlefield camera: converts between world coordinates (inches,
 * origin top-left) and screen coordinates (CSS pixels, origin top-left of
 * the canvas), and owns panning and zooming. Framework-free so it can be
 * unit tested and reused by the minimap.
 */
import { clamp } from '../engine/geometry.js'

export class Camera {
  /**
   * @param {object} options
   * @param {number} options.widthIn - Table width, inches.
   * @param {number} options.heightIn - Table height, inches.
   */
  constructor({ widthIn, heightIn }) {
    this.tableWidthIn = widthIn
    this.tableHeightIn = heightIn
    this.viewportWidth = 1
    this.viewportHeight = 1
    this.centreX = widthIn / 2
    this.centreY = heightIn / 2
    this.scale = 1
    this.minScale = 0.1
    this.maxScale = 10
  }

  /**
   * Updates the viewport size (call on canvas resize) and recomputes the
   * zoom clamp range: zoomed out no further than the whole table fitting
   * on screen, zoomed in no further than about 12 inches across.
   *
   * @param {number} viewportWidth - CSS pixels.
   * @param {number} viewportHeight - CSS pixels.
   */
  resize(viewportWidth, viewportHeight) {
    this.viewportWidth = viewportWidth
    this.viewportHeight = viewportHeight
    this.minScale = Math.min(viewportWidth / this.tableWidthIn, viewportHeight / this.tableHeightIn)
    this.maxScale = Math.max(this.minScale, Math.min(viewportWidth, viewportHeight) / 12)
    this.scale = clamp(this.scale, this.minScale, this.maxScale)
  }

  /** Frames the whole table in the viewport, centred. */
  fitToTable() {
    this.scale = this.minScale
    this.centreX = this.tableWidthIn / 2
    this.centreY = this.tableHeightIn / 2
  }

  /**
   * @param {number} x - World x, inches.
   * @param {number} y - World y, inches.
   * @returns {{x: number, y: number}} Screen coordinates, CSS pixels.
   */
  worldToScreen(x, y) {
    return {
      x: this.viewportWidth / 2 + (x - this.centreX) * this.scale,
      y: this.viewportHeight / 2 + (y - this.centreY) * this.scale,
    }
  }

  /**
   * @param {number} sx - Screen x, CSS pixels.
   * @param {number} sy - Screen y, CSS pixels.
   * @returns {{x: number, y: number}} World coordinates, inches.
   */
  screenToWorld(sx, sy) {
    return {
      x: this.centreX + (sx - this.viewportWidth / 2) / this.scale,
      y: this.centreY + (sy - this.viewportHeight / 2) / this.scale,
    }
  }

  /**
   * Pans the camera by a screen-space delta (e.g. from a pointer drag).
   *
   * @param {number} dxScreen - Pixels moved right.
   * @param {number} dyScreen - Pixels moved down.
   */
  pan(dxScreen, dyScreen) {
    this.centreX -= dxScreen / this.scale
    this.centreY -= dyScreen / this.scale
    this.clampCentre()
  }

  /**
   * Zooms in or out by `factor`, keeping the world point currently under
   * (screenX, screenY) fixed on screen, the way scroll-wheel zoom around
   * the cursor should feel.
   *
   * @param {number} screenX - Pixels.
   * @param {number} screenY - Pixels.
   * @param {number} factor - Multiplier on the current scale, e.g. 1.1
   *   to zoom in or 1 / 1.1 to zoom out.
   */
  zoomAt(screenX, screenY, factor) {
    const worldPoint = this.screenToWorld(screenX, screenY)
    this.scale = clamp(this.scale * factor, this.minScale, this.maxScale)
    this.centreX = worldPoint.x - (screenX - this.viewportWidth / 2) / this.scale
    this.centreY = worldPoint.y - (screenY - this.viewportHeight / 2) / this.scale
    this.clampCentre()
  }

  /**
   * Keeps the camera centre from drifting far past the table edge, so
   * panning can't lose the battlefield entirely. Allows a half-viewport
   * of slack so the table edge can still reach the centre of the screen.
   */
  clampCentre() {
    const slackX = this.viewportWidth / (2 * this.scale)
    const slackY = this.viewportHeight / (2 * this.scale)
    this.centreX = clamp(this.centreX, -slackX, this.tableWidthIn + slackX)
    this.centreY = clamp(this.centreY, -slackY, this.tableHeightIn + slackY)
  }
}
