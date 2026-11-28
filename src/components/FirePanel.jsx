/**
 * The Fire phase's target-and-shooters flow (DESIGN.md section 11.3):
 * once a target is clicked, this lists every eligible friendly shooter
 * with a checkbox and its range band, and resolves a group fire against
 * the ones ticked.
 *
 * @param {object} props
 * @param {object} props.state - The current GameState.
 * @param {string} props.targetId
 * @param {(shooterIds: string[]) => void} props.onResolve
 * @param {() => void} props.onCancel
 * @returns {JSX.Element}
 */
import { useEffect, useRef, useState } from 'react'
import { eligibleShooters } from '../engine/fire.js'

export default function FirePanel({ state, targetId, onResolve, onCancel }) {
  const dialogRef = useRef(null)
  const target = state.units[targetId]
  const candidates = eligibleShooters(state, state.activeSide, targetId)
  const [checked, setChecked] = useState(() => new Set(candidates.map((c) => c.unitId)))

  // A native <dialog> gets focus trapping and Escape-to-close for free;
  // showModal() is how it actually opens as a modal (a plain `open`
  // attribute would render it inline instead).
  useEffect(() => {
    dialogRef.current?.showModal()
  }, [])

  const toggle = (unitId) => {
    setChecked((prev) => {
      const next = new Set(prev)
      if (next.has(unitId)) next.delete(unitId)
      else next.add(unitId)
      return next
    })
  }

  return (
    <dialog ref={dialogRef} className="fire-panel" aria-label={`Fire at ${target.name}`} onClose={onCancel}>
      <h2 className="fire-panel-title">Fire at {target.name}</h2>
      {candidates.length === 0 ? (
        <p className="fire-panel-empty">No friendly unit can bring this target under fire.</p>
      ) : (
        <ul className="fire-panel-list">
          {candidates.map((candidate) => {
            const shooter = state.units[candidate.unitId]
            return (
              <li key={candidate.unitId} className="fire-panel-row">
                <label>
                  <input
                    type="checkbox"
                    checked={checked.has(candidate.unitId)}
                    onChange={() => toggle(candidate.unitId)}
                  />
                  {shooter.name} &mdash; {candidate.weaponId}, {candidate.bandName} range
                  {candidate.losPartial ? ' (partially hidden)' : ''}
                </label>
              </li>
            )
          })}
        </ul>
      )}
      <div className="fire-panel-actions">
        <button type="button" className="toolbar-toggle" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="toolbar-toggle toolbar-toggle--active"
          disabled={checked.size === 0}
          onClick={() => onResolve([...checked])}
        >
          Resolve fire
        </button>
      </div>
    </dialog>
  )
}
