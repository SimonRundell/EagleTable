/**
 * A scrolling, append-only log of every event the engine has produced
 * this game: dice rolls, moves, charges, morale tests, phase and turn
 * changes. Each entry is a one-line summary; most expand to show the
 * full dice working, the way a player would check the maths at a real
 * table (DESIGN.md section 1, goal 6). Set in Courier New per section
 * 3's font rule for anything resembling a printed dispatch.
 *
 * @param {object} props
 * @param {object[]} props.entries - Events from `useGame`'s log, each
 *   with a unique `id`.
 * @returns {JSX.Element}
 */
import { useEffect, useRef } from 'react'

/** A compact, human-readable one-liner for a log entry. */
function summarise(entry) {
  switch (entry.type) {
    case 'PHASE_CHANGE':
      return `-- ${entry.phase.toUpperCase()} phase (side ${entry.activeSide}) --`
    case 'TURN_CHANGE':
      return `== Turn ${entry.turn}: side ${entry.activeSide} ==`
    case 'COMMAND_ROLL':
      return `${entry.unitName}: command roll ${entry.roll}${formatModifier(entry.modifier)} — ${entry.passed ? 'in command' : 'FAILED, cannot advance'}`
    case 'RALLY_ROLL':
      return `${entry.unitName}: rally roll ${entry.roll}${formatModifier(entry.modifier)} = ${entry.total} — ${entry.passed ? 'rallied' : 'still shaken'}`
    case 'FIRE_RESULT':
      return `${entry.reason === 'defensive' ? 'Defensive fire' : 'Fire'} on ${entry.targetName}: ${entry.totalHits} hits, ${entry.totalCasualtyMen} casualties`
    case 'MELEE_RESULT':
      return `Melee: ${entry.attackerRoll.hits} vs ${entry.defenderRoll.hits} hits — ${entry.outcome === 'tie' ? 'locked, fights on' : `${entry.outcome} wins, loser falls back ${entry.retreatIn}in`}`
    case 'MORALE_TEST':
      return `${entry.unitName}: morale ${entry.roll}${formatModifier(entry.modifier)} = ${entry.total} — ${entry.result}`
    case 'CHARGE_CONTACT':
      return `Charge goes in: contact declared`
    case 'CHARGE_HALTED':
      return `${entry.unitName}: charge halted short, disordered`
    case 'CHANGE_FORMATION':
      return `${entry.unitName} forms ${entry.formation}`
    case 'MOVE':
      return `${entry.unitName} moves (${entry.costIn.toFixed(1)}in used)`
    case 'ROUT_MOVE':
      return `${entry.unitName} routs away`
    case 'UNIT_ROUTED_OFF_TABLE':
      return `${entry.unitName} routs off the table — destroyed`
    case 'VICTORY':
      return `*** GAME OVER: ${entry.winner === 'draw' ? 'draw' : `side ${entry.winner} wins`} (${entry.reason}) ***`
    case 'ACTION_REJECTED':
      return `Rejected: ${entry.errors.join(' ')}`
    default:
      return entry.type
  }
}

function formatModifier(modifier) {
  if (!modifier) return ''
  return modifier > 0 ? ` +${modifier}` : ` ${modifier}`
}

/** The dice-by-dice detail for entry types that have one, or null. */
function Detail({ entry }) {
  if (entry.type === 'FIRE_RESULT') {
    return (
      <ul className="combat-log-detail">
        {entry.shooterResults.map((s) => (
          <li key={s.shooterId}>
            {s.shooterName}: {s.weaponId} at {s.bandName} range, {s.diceCount} dice
            {formatModifier(s.modifier)}, need {s.hitNumber}+ — rolled [{s.rolls.join(', ')}] = {s.hits} hits
          </li>
        ))}
      </ul>
    )
  }
  if (entry.type === 'MELEE_RESULT') {
    return (
      <ul className="combat-log-detail">
        <li>
          Attacker: {entry.attackerRoll.dice} dice{formatModifier(entry.attackerRoll.modifier)} — rolled [
          {entry.attackerRoll.rolls.join(', ')}] = {entry.attackerRoll.hits} hits
        </li>
        <li>
          Defender: {entry.defenderRoll.dice} dice{formatModifier(entry.defenderRoll.modifier)} — rolled [
          {entry.defenderRoll.rolls.join(', ')}] = {entry.defenderRoll.hits} hits
        </li>
      </ul>
    )
  }
  return null
}

export default function CombatLog({ entries }) {
  const scrollRef = useRef(null)

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [entries.length])

  return (
    <div className="combat-log" ref={scrollRef} role="log" aria-label="Combat log">
      {entries.length === 0 && <p className="combat-log-empty">No events yet.</p>}
      {entries.map((entry) => {
        const hasDetail = entry.type === 'FIRE_RESULT' || entry.type === 'MELEE_RESULT'
        if (!hasDetail) {
          return (
            <p key={entry.id} className="combat-log-line">
              {summarise(entry)}
            </p>
          )
        }
        return (
          <details key={entry.id} className="combat-log-entry">
            <summary>{summarise(entry)}</summary>
            <Detail entry={entry} />
          </details>
        )
      })}
    </div>
  )
}
