/**
 * Hosts the canvas renderer and the small HUD toolbar above it (grid,
 * contours, fit-to-table). Owns only the state a human actually reads
 * (which toggles are on); the camera's position and zoom live entirely
 * inside the Renderer instance so a pointer drag never triggers a React
 * re-render. See DESIGN.md section 11.2.
 *
 * @param {object} props
 * @param {object} props.scenarioMap - A scenario's `map` object to load.
 * @returns {JSX.Element}
 */
import { useEffect, useRef, useState } from 'react'
import { Renderer } from '../render/Renderer.js'

export default function Battlefield({ scenarioMap }) {
  const canvasRef = useRef(null)
  const rendererRef = useRef(null)
  const [gridVisible, setGridVisible] = useState(false)
  const [contoursVisible, setContoursVisible] = useState(true)

  useEffect(() => {
    const renderer = new Renderer(canvasRef.current)
    rendererRef.current = renderer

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
        setGridVisible((value) => !value)
      } else if (e.key === 'c' || e.key === 'C') {
        setContoursVisible((value) => !value)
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
    rendererRef.current?.setGrid(gridVisible)
  }, [gridVisible])

  useEffect(() => {
    rendererRef.current?.setContours(contoursVisible)
  }, [contoursVisible])

  return (
    <div className="battlefield">
      <div className="battlefield-toolbar" role="toolbar" aria-label="Map display options">
        <button
          type="button"
          className={`toolbar-toggle${gridVisible ? ' toolbar-toggle--active' : ''}`}
          aria-pressed={gridVisible}
          onClick={() => setGridVisible((value) => !value)}
        >
          Grid <span className="toolbar-toggle-key">G</span>
        </button>
        <button
          type="button"
          className={`toolbar-toggle${contoursVisible ? ' toolbar-toggle--active' : ''}`}
          aria-pressed={contoursVisible}
          onClick={() => setContoursVisible((value) => !value)}
        >
          Contours <span className="toolbar-toggle-key">C</span>
        </button>
        <button
          type="button"
          className="toolbar-toggle"
          onClick={() => rendererRef.current?.fitToTable()}
        >
          Fit to table
        </button>
      </div>
      <canvas ref={canvasRef} className="battlefield-canvas" />
    </div>
  )
}
