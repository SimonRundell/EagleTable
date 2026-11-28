/**
 * Context actions, shown at the bottom of the screen and depending on
 * the current phase (DESIGN.md section 11.3). Formation changes
 * (including limber/unlimber) live on the UnitCard itself. Move and
 * Declare charge act on the selected unit; Fire is a general "choose a
 * target, then its panel lists eligible shooters" mode that doesn't need
 * a unit pre-selected.
 *
 * @param {object} props
 * @param {string} props.phase
 * @param {string} props.activeSide
 * @param {object | null} props.selectedUnit - Whichever unit is
 *   currently selected; Move and Declare charge only show if it's the
 *   active side's and hasn't already acted.
 * @param {object | null} props.pendingAction - `{type: 'move' | 'charge' | 'fire'}` while armed.
 * @param {() => void} props.onBeginMove
 * @param {() => void} props.onBeginCharge
 * @param {() => void} props.onBeginFire
 * @param {() => void} props.onCancel
 * @returns {JSX.Element | null}
 */
const PENDING_HINTS = {
  move: 'Click a destination on the map.',
  charge: 'Click an enemy unit to declare the charge.',
  fire: 'Click an enemy unit to choose shooters.',
}

function PendingActionBar({ type, onCancel }) {
  return (
    <div className="action-bar" role="toolbar" aria-label="Pending action">
      <p className="action-bar-hint">{PENDING_HINTS[type]}</p>
      <button type="button" className="toolbar-toggle" onClick={onCancel}>
        Cancel
      </button>
    </div>
  )
}

/** Which of Move / Declare charge / Fire are available right now. */
function availableActions(phase, activeSide, selectedUnit) {
  const ownUnitActing =
    !!selectedUnit &&
    selectedUnit.side === activeSide &&
    !selectedUnit.flags.moved &&
    !selectedUnit.flags.charged &&
    !selectedUnit.flags.fired

  return {
    canMove: phase === 'movement' && ownUnitActing && selectedUnit.status.cohesion !== 'routing',
    canCharge: phase === 'charge' && ownUnitActing && !selectedUnit.formationChangedThisTurn,
    canFire: phase === 'fire',
  }
}

export default function ActionBar({ phase, activeSide, selectedUnit, pendingAction, onBeginMove, onBeginCharge, onBeginFire, onCancel }) {
  if (pendingAction) {
    return <PendingActionBar type={pendingAction.type} onCancel={onCancel} />
  }

  const { canMove, canCharge, canFire } = availableActions(phase, activeSide, selectedUnit)
  if (!canMove && !canCharge && !canFire) return null

  return (
    <div className="action-bar" role="toolbar" aria-label="Unit actions">
      {canMove && (
        <button type="button" className="toolbar-toggle" onClick={onBeginMove}>
          Move
        </button>
      )}
      {canCharge && (
        <button type="button" className="toolbar-toggle" onClick={onBeginCharge}>
          Declare charge
        </button>
      )}
      {canFire && (
        <button type="button" className="toolbar-toggle" onClick={onBeginFire}>
          Fire at...
        </button>
      )}
    </div>
  )
}
