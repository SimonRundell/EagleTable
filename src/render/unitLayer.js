/**
 * Draws every unit on the battlefield: an oriented footprint in the
 * owning nation's colour and a secondary pattern (so colour alone never
 * carries which side a unit belongs to), a type icon that turns with the
 * unit's facing, an upright name-and-strength label, and small status
 * badges. DESIGN.md section 7.3.
 */
import { getUnitFootprint } from '../engine/units.js'
import { getNationStyle, getFootprintDims } from '../engine/rules.js'

export const badgePalette = {
  shaken: '#b26a00',
  routing: '#7a2e2e',
  disordered: '#6b6358',
  fired: '#1f5fbf',
  moved: '#2e7d32',
  limbered: '#6b4e30',
}

export const BADGE_LEGEND = [
  { key: 'S', label: 'Shaken', colour: badgePalette.shaken },
  { key: 'R', label: 'Routing', colour: badgePalette.routing },
  { key: 'D', label: 'Disordered', colour: badgePalette.disordered },
  { key: 'F', label: 'Fired', colour: badgePalette.fired },
  { key: 'M', label: 'Moved', colour: badgePalette.moved },
  { key: 'L', label: 'Limbered', colour: badgePalette.limbered },
]

/** Perceived brightness of a hex colour, to pick a readable icon/text colour. */
function luminanceOf(hex) {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255
}

/** Traces a world-space polygon as a screen-space canvas path. */
function tracePolygon(ctx, polygon, camera) {
  ctx.beginPath()
  polygon.forEach((p, i) => {
    const s = camera.worldToScreen(p.x, p.y)
    if (i === 0) ctx.moveTo(s.x, s.y)
    else ctx.lineTo(s.x, s.y)
  })
  ctx.closePath()
}

/** Fills a traced, clipped polygon with a secondary pattern for colourblind accessibility. */
function fillPattern(ctx, polygon, camera, pattern, strokeColour) {
  if (pattern === 'solid') return
  const screenPoints = polygon.map((p) => camera.worldToScreen(p.x, p.y))
  const minX = Math.min(...screenPoints.map((p) => p.x))
  const maxX = Math.max(...screenPoints.map((p) => p.x))
  const minY = Math.min(...screenPoints.map((p) => p.y))
  const maxY = Math.max(...screenPoints.map((p) => p.y))

  ctx.save()
  tracePolygon(ctx, polygon, camera)
  ctx.clip()
  ctx.strokeStyle = strokeColour
  ctx.lineWidth = 1
  const step = 5

  if (pattern === 'hatch' || pattern === 'cross') {
    for (let offset = minX + minY - (maxY - minY); offset <= maxX + maxY; offset += step) {
      ctx.beginPath()
      ctx.moveTo(offset - (maxY - minY), minY)
      ctx.lineTo(offset, maxY)
      ctx.stroke()
    }
  }
  if (pattern === 'cross') {
    for (let offset = minX - (maxY - minY); offset <= maxX + (maxY - minY); offset += step) {
      ctx.beginPath()
      ctx.moveTo(offset + (maxY - minY), minY)
      ctx.lineTo(offset, maxY)
      ctx.stroke()
    }
  }
  if (pattern === 'dots') {
    ctx.fillStyle = strokeColour
    for (let y = minY; y <= maxY; y += step) {
      for (let x = minX; x <= maxX; x += step) {
        ctx.beginPath()
        ctx.arc(x, y, 0.8, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
  if (pattern === 'stripes') {
    for (let x = minX; x <= maxX; x += step) {
      ctx.beginPath()
      ctx.moveTo(x, minY)
      ctx.lineTo(x, maxY)
      ctx.stroke()
    }
  }
  ctx.restore()
}

/** Draws the type icon, rotated with the unit's facing. */
function drawIcon(ctx, unit, screenCentre, camera, iconColour) {
  const size = Math.max(5, Math.min(11, camera.scale * 0.4))
  ctx.save()
  ctx.translate(screenCentre.x, screenCentre.y)
  ctx.rotate(unit.facing)
  ctx.strokeStyle = iconColour
  ctx.fillStyle = iconColour
  ctx.lineWidth = Math.max(1, size * 0.18)
  ctx.lineCap = 'round'

  if (unit.type === 'infantry') {
    ctx.beginPath()
    ctx.moveTo(-size, -size)
    ctx.lineTo(size, size)
    ctx.moveTo(size, -size)
    ctx.lineTo(-size, size)
    ctx.stroke()
  } else if (unit.type === 'cavalry') {
    ctx.beginPath()
    ctx.moveTo(-size, -size)
    ctx.lineTo(size, size)
    ctx.stroke()
  } else if (unit.type === 'artillery') {
    const guns = Math.max(1, Math.round(unit.men))
    const showAll = camera.scale > 25 && guns > 1
    const count = showAll ? Math.min(guns, 8) : 1
    const spacing = size * 0.9
    const totalWidth = (count - 1) * spacing
    for (let i = 0; i < count; i += 1) {
      const gx = -totalWidth / 2 + i * spacing
      ctx.beginPath()
      ctx.arc(gx, 0, size * 0.35, 0, Math.PI * 2)
      ctx.fill()
    }
  } else if (unit.type === 'leader') {
    ctx.beginPath()
    ctx.moveTo(0, -size)
    ctx.lineTo(0, size)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(0, -size)
    ctx.lineTo(size, -size * 0.5)
    ctx.lineTo(0, 0)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
}

/** Draws the unit's upright name-and-strength label below its footprint. */
function drawLabel(ctx, unit, footprintScreen, camera) {
  const maxY = Math.max(...footprintScreen.map((p) => p.y))
  const cx = footprintScreen.reduce((sum, p) => sum + p.x, 0) / footprintScreen.length
  const fontSize = Math.max(9, Math.min(13, camera.scale * 0.55))
  ctx.textAlign = 'center'
  ctx.font = `${fontSize}px "Crimson Pro", Georgia, serif`
  ctx.fillStyle = '#2a2015'
  ctx.strokeStyle = 'rgba(247, 241, 227, 0.9)'
  ctx.lineWidth = 3
  const nameY = maxY + fontSize + 2
  const menY = nameY + fontSize
  ctx.strokeText(unit.name, cx, nameY)
  ctx.fillText(unit.name, cx, nameY)
  const menLabel = unit.type === 'artillery' ? `${unit.men} guns` : `${unit.men}`
  ctx.strokeText(menLabel, cx, menY)
  ctx.fillText(menLabel, cx, menY)
}

/** Draws small coloured status badges above the footprint for any active flags. */
function drawBadges(ctx, unit, footprintScreen) {
  const active = []
  if (unit.status?.cohesion === 'shaken') active.push(['S', badgePalette.shaken])
  if (unit.status?.cohesion === 'routing') active.push(['R', badgePalette.routing])
  if (unit.status?.disordered) active.push(['D', badgePalette.disordered])
  if (unit.flags?.fired) active.push(['F', badgePalette.fired])
  if (unit.flags?.moved) active.push(['M', badgePalette.moved])
  if (unit.status?.limbered) active.push(['L', badgePalette.limbered])
  if (active.length === 0) return

  const minY = Math.min(...footprintScreen.map((p) => p.y))
  const cx = footprintScreen.reduce((sum, p) => sum + p.x, 0) / footprintScreen.length
  const radius = 6
  const spacing = 14
  const startX = cx - ((active.length - 1) * spacing) / 2
  const y = minY - radius - 3

  active.forEach(([letter, colour], i) => {
    const x = startX + i * spacing
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, Math.PI * 2)
    ctx.fillStyle = colour
    ctx.fill()
    ctx.fillStyle = '#f7f1e3'
    ctx.font = 'bold 9px "Crimson Pro", Georgia, serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(letter, x, y + 0.5)
  })
  ctx.textBaseline = 'alphabetic'
}

/**
 * Draws every unit in `units`, in back-to-front order by world y so
 * nearer units overlap units behind them.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object[]} units - Unit instances (DESIGN.md section 7.1).
 * @param {import('./camera.js').Camera} camera
 * @param {string | null} selectedUnitId
 */
export function renderUnitLayer(ctx, units, camera, selectedUnitId) {
  const ordered = [...units].sort((a, b) => a.y - b.y)

  for (const unit of ordered) {
    const footprint = getUnitFootprint(unit)
    const footprintScreen = footprint.map((p) => camera.worldToScreen(p.x, p.y))
    const style = getNationStyle(unit.nation)
    const dashed = getFootprintDims(unit.type, unit.formation, unit.men, unit.maxMen).dashed

    if (unit.id === selectedUnitId) {
      tracePolygon(ctx, footprint, camera)
      ctx.save()
      ctx.strokeStyle = '#e0bc72'
      ctx.lineWidth = 3
      ctx.setLineDash([6, 3])
      ctx.stroke()
      ctx.restore()
    }

    tracePolygon(ctx, footprint, camera)
    ctx.save()
    if (dashed) ctx.setLineDash([4, 3])
    ctx.fillStyle = style.colour
    ctx.fill()
    ctx.strokeStyle = '#2a2015'
    ctx.lineWidth = 1.2
    ctx.stroke()
    ctx.restore()

    const iconColour = luminanceOf(style.colour) > 0.55 ? '#2a2015' : '#f2e9d6'
    fillPattern(ctx, footprint, camera, style.pattern, iconColour)

    // Thicker front edge, drawn over the pattern, to make facing unmistakable.
    ctx.save()
    ctx.beginPath()
    const frontA = camera.worldToScreen(footprint[0].x, footprint[0].y)
    const frontB = camera.worldToScreen(footprint[1].x, footprint[1].y)
    ctx.moveTo(frontA.x, frontA.y)
    ctx.lineTo(frontB.x, frontB.y)
    ctx.strokeStyle = '#1a140d'
    ctx.lineWidth = 2.5
    ctx.stroke()
    ctx.restore()

    const screenCentre = camera.worldToScreen(unit.x, unit.y)
    drawIcon(ctx, unit, screenCentre, camera, iconColour)
    drawBadges(ctx, unit, footprintScreen)
    drawLabel(ctx, unit, footprintScreen, camera)
  }
}
