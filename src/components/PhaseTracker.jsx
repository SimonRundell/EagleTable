/**
 * The strip across the top of the game screen: turn number, whose turn
 * it is, the current phase, and the button that advances it. DESIGN.md
 * section 8 and 11.3.
 *
 * @param {object} props
 * @param {object} props.state - The current GameState.
 * @param {() => void} props.onEndPhase
 * @returns {JSX.Element}
 */
import { PHASE_ORDER } from '../engine/turn.js'

const PHASE_LABELS = {
  rally: 'Rally',
  command: 'Command',
  charge: 'Charge',
  movement: 'Movement',
  fire: 'Fire',
  melee: 'Melee',
  morale: 'Morale',
  end: 'End',
}

export default function PhaseTracker({ state, onEndPhase }) {
  const sideName = state.scenario.sideNames?.[state.activeSide === 'A' ? 0 : 1] ?? `Side ${state.activeSide}`

  return (
    <div className="phase-tracker" role="group" aria-label="Turn and phase">
      <div className="phase-tracker-info">
        <span className="phase-tracker-turn">
          Turn {state.turn} of {state.scenario.turnLimit}
        </span>
        <span className="phase-tracker-side">{sideName}&rsquo;s turn</span>
      </div>
      <ol className="phase-tracker-steps">
        {PHASE_ORDER.map((phase) => (
          <li
            key={phase}
            className={`phase-step${phase === state.phase ? ' phase-step--active' : ''}`}
            aria-current={phase === state.phase ? 'step' : undefined}
          >
            {PHASE_LABELS[phase]}
          </li>
        ))}
      </ol>
      <button type="button" className="phase-tracker-end-button" onClick={onEndPhase} disabled={!!state.victory}>
        End Phase
      </button>
    </div>
  )
}
