/**
 * Hosts the canvas renderer, the HUD toolbar above it (grid, contours,
 * tool selection, range rings, visibility shading, legend) and the
 * selected-unit panel. Owns only the state a human actually reads (which
 * toggles are on, which unit is selected, in plain-object summary form);
 * the camera's position and zoom, and the authoritative unit data, live
 * entirely inside the Renderer instance so a pointer drag never triggers
 * a React re-render. See DESIGN.md section 11.2 and section 11.3.
 *
 * @param {object} props
 * @param {object} props.scenarioMap - A scenario's `map` object to load.
 * @param {object[]} props.units - Unit instances to place on the table.
 * @returns {JSX.Element}
 */
import { useEffect, useRef, useState } from 'react'
import { Renderer } from '../render/Renderer.js'
import { BADGE_LEGEND } from '../render/unitLayer.js'
import { getNationStyle } from '../engine/rules.js'
import Legend from './Legend.jsx'

const FORMATION_LABELS = {
  line: 'Line',
  column: 'Column',
  square: 'Square',
  skirmish: 'Skirmish',
  march: 'March column',
  limbered: 'Limbered',
  unlimbered: 'Unlimbered',
  default: 'Default',
}

export default function Battlefield({ scenarioMap, units }) {
  const canvasRef = useRef(null)
  const rendererRef = useRef(null)
  const [gridVisible, setGridVisible] = useState(false)
  const [contoursVisible, setContoursVisible] = useState(true)
  const [tool, setTool] = useState('select')
  const [rangeRingsVisible, setRangeRingsVisible] = useState(false)
  const [visibilityShadingVisible, setVisibilityShadingVisible] = useState(false)
  const [legendVisible, setLegendVisible] = useState(false)
  const [selectedUnit, setSelectedUnit] = useState(null)

  useEffect(() => {
    const renderer = new Renderer(canvasRef.current)
    rendererRef.current = renderer
    renderer.setSelectionListener(setSelectedUnit)

    const handleResize = () => renderer.resize()
    const resizeObserver = new ResizeObserver(handleResize)
    resizeObserver.observe(canvasRef.current)

    const isTypingTarget = (target) =>
      target instanceof HTMLElement && ['INPUT', 'TEXTAREA'].includes(target.tagName)

    const handleKeyDown = (e) => {
      if (isTypingTarget(e.target)) return
      if (e.code === 'Space') {
        renderer.setSpaceHeld(true)
        e.preventDefault()
      } else if (e.key === 'g' || e.key === 'G') {
        setGridVisible((v) => !v)
      } else if (e.key === 'c' || e.key === 'C') {
        setContoursVisible((v) => !v)
      } else if (e.key === 'm' || e.key === 'M') {
        setTool((t) => (t === 'measure' ? 'select' : 'measure'))
      } else if (e.key === 'l' || e.key === 'L') {
        setTool((t) => (t === 'los' ? 'select' : 'los'))
      } else if (e.key === 'r' || e.key === 'R') {
        setRangeRingsVisible((v) => !v)
      } else if (e.key === 'Tab') {
        e.preventDefault()
        renderer.cycleSelection(e.shiftKey ? -1 : 1)
      } else if (e.key === 'Escape') {
        setTool('select')
        renderer.clearToolState()
      }
    }
    const handleKeyUp = (e) => {
      if (e.code === 'Space') renderer.setSpaceHeld(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      resizeObserver.disconnect()
      renderer.destroy()
    }
  }, [])

  useEffect(() => {
    if (scenarioMap) rendererRef.current?.loadScenario(scenarioMap)
  }, [scenarioMap])

  useEffect(() => {
    if (units) rendererRef.current?.setUnits(units)
  }, [units])

  useEffect(() => {
    rendererRef.current?.setGrid(gridVisible)
  }, [gridVisible])

  useEffect(() => {
    rendererRef.current?.setContours(contoursVisible)
  }, [contoursVisible])

  useEffect(() => {
    rendererRef.current?.setTool(tool)
  }, [tool])

  useEffect(() => {
    rendererRef.current?.setShowRangeRings(rangeRingsVisible)
  }, [rangeRingsVisible])

  useEffect(() => {
    rendererRef.current?.setShowVisibilityShading(visibilityShadingVisible)
  }, [visibilityShadingVisible])

  const handleFormationChange = (formation) => {
    if (!selectedUnit) return
    rendererRef.current?.setUnitFormation(selectedUnit.id, formation)
  }

  const toolHint = {
    select: 'Click a unit to select it.',
    measure: 'Drag to measure. Hold Alt to ignore unit snapping. Esc clears pinned lines.',
    los: 'Click a unit, then hover another to check its line of sight.',
  }[tool]

  return (
    <div className="battlefield">
      <div className="battlefield-toolbar" role="toolbar" aria-label="Map display options">
        <div className="toolbar-group" role="group" aria-label="Tool">
          {['select', 'measure', 'los'].map((t) => (
            <button
              key={t}
              type="button"
              className={`toolbar-toggle${tool === t ? ' toolbar-toggle--active' : ''}`}
              aria-pressed={tool === t}
              onClick={() => setTool(t)}
            >
              {t === 'select' ? 'Select' : t === 'measure' ? 'Measure' : 'Line of sight'}
              <span className="toolbar-toggle-key">{t === 'select' ? '' : t === 'measure' ? 'M' : 'L'}</span>
            </button>
          ))}
        </div>
        <div className="toolbar-group" role="group" aria-label="Map layers">
          <button
            type="button"
            className={`toolbar-toggle${gridVisible ? ' toolbar-toggle--active' : ''}`}
            aria-pressed={gridVisible}
            onClick={() => setGridVisible((v) => !v)}
          >
            Grid <span className="toolbar-toggle-key">G</span>
          </button>
          <button
            type="button"
            className={`toolbar-toggle${contoursVisible ? ' toolbar-toggle--active' : ''}`}
            aria-pressed={contoursVisible}
            onClick={() => setContoursVisible((v) => !v)}
          >
            Contours <span className="toolbar-toggle-key">C</span>
          </button>
          <button
            type="button"
            className={`toolbar-toggle${rangeRingsVisible ? ' toolbar-toggle--active' : ''}`}
            aria-pressed={rangeRingsVisible}
            onClick={() => setRangeRingsVisible((v) => !v)}
          >
            Range rings <span className="toolbar-toggle-key">R</span>
          </button>
          <button
            type="button"
            className={`toolbar-toggle${visibilityShadingVisible ? ' toolbar-toggle--active' : ''}`}
            aria-pressed={visibilityShadingVisible}
            onClick={() => setVisibilityShadingVisible((v) => !v)}
            disabled={!selectedUnit}
            title={selectedUnit ? 'Shade what the selected unit can see' : 'Select a unit first'}
          >
            Visibility
          </button>
          <button
            type="button"
            className={`toolbar-toggle${legendVisible ? ' toolbar-toggle--active' : ''}`}
            aria-pressed={legendVisible}
            onClick={() => setLegendVisible((v) => !v)}
          >
            Legend
          </button>
          <button type="button" className="toolbar-toggle" onClick={() => rendererRef.current?.fitToTable()}>
            Fit to table
          </button>
        </div>
      </div>
      <p className="battlefield-hint">{toolHint}</p>
      <div className="battlefield-stage">
        <canvas ref={canvasRef} className="battlefield-canvas" />
        {selectedUnit && (
          <aside className="unit-panel" aria-label="Selected unit">
            <h2 className="unit-panel-name">{selectedUnit.name}</h2>
            <p className="unit-panel-meta">
              <span
                className="unit-panel-swatch"
                style={{ backgroundColor: getNationStyle(selectedUnit.nation).colour }}
                aria-hidden="true"
              />
              {getNationStyle(selectedUnit.nation).name} &middot; {selectedUnit.type}
            </p>
            <p className="unit-panel-meta">
              {selectedUnit.type === 'artillery'
                ? `${selectedUnit.men} of ${selectedUnit.maxMen} guns`
                : `${selectedUnit.men} of ${selectedUnit.maxMen} men`}
            </p>
            {selectedUnit.availableFormations.length > 1 && (
              <div className="unit-panel-formations">
                {selectedUnit.availableFormations.map((formation) => (
                  <button
                    key={formation}
                    type="button"
                    className={`toolbar-toggle${selectedUnit.formation === formation ? ' toolbar-toggle--active' : ''}`}
                    aria-pressed={selectedUnit.formation === formation}
                    onClick={() => handleFormationChange(formation)}
                  >
                    {FORMATION_LABELS[formation] ?? formation}
                  </button>
                ))}
              </div>
            )}
          </aside>
        )}
        {legendVisible && <Legend badges={BADGE_LEGEND} />}
      </div>
    </div>
  )
}
