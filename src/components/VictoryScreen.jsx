/**
 * The result screen shown once `checkVictory` ends the game (DESIGN.md
 * section 10.5 and the Phase 3 smoke test).
 *
 * @param {object} props
 * @param {object} props.victory - `{winner, reason, scores}`.
 * @param {string[]} props.sideNames - `[nameForA, nameForB]`.
 * @returns {JSX.Element}
 */
import { useEffect, useRef } from 'react'

const REASON_TEXT = {
  breakpoint: 'broke under losses',
  turnLimit: 'the turn limit was reached',
}

export default function VictoryScreen({ victory, sideNames }) {
  const dialogRef = useRef(null)
  const winnerName =
    victory.winner === 'draw' ? null : sideNames?.[victory.winner === 'A' ? 0 : 1] ?? `Side ${victory.winner}`

  // A native <dialog> gets focus trapping and correct "modal result"
  // semantics for free; showModal() is how it opens as a modal rather
  // than rendering inline.
  useEffect(() => {
    dialogRef.current?.showModal()
  }, [])

  return (
    <dialog ref={dialogRef} className="victory-screen" aria-label="Game result" onCancel={(e) => e.preventDefault()}>
      <div className="victory-card">
        <h1 className="victory-title">{winnerName ? `${winnerName} win` : 'A draw'}</h1>
        <p className="victory-reason">
          {victory.reason === 'breakpoint'
            ? `The losing army ${REASON_TEXT.breakpoint}.`
            : `Game over: ${REASON_TEXT.turnLimit}.`}
        </p>
        <dl className="victory-scores">
          <div>
            <dt>{sideNames?.[0] ?? 'Side A'}</dt>
            <dd>{victory.scores.A}</dd>
          </div>
          <div>
            <dt>{sideNames?.[1] ?? 'Side B'}</dt>
            <dd>{victory.scores.B}</dd>
          </div>
        </dl>
      </div>
    </dialog>
  )
}
