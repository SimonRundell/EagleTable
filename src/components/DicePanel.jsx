/**
 * Shows the most recent dice resolution in full: every shooter's (or
 * melee side's) dice, modifiers and hits, plus the group total. DESIGN.md
 * section 11.3 describes a dice animation; this shows the instant result
 * instead, which happens to already be what `prefers-reduced-motion`
 * would ask for; everything is also in the combat log's scrollback for
 * when a human wants to check the maths later.
 *
 * @param {object} props
 * @param {object | null} props.entry - The latest FIRE_RESULT or
 *   MELEE_RESULT log entry, or null to render nothing.
 * @param {() => void} props.onDismiss
 * @returns {JSX.Element | null}
 */
export default function DicePanel({ entry, onDismiss }) {
  if (!entry) return null

  return (
    <div className="dice-panel" role="status">
      <div className="dice-panel-header">
        <h2 className="dice-panel-title">
          {entry.type === 'FIRE_RESULT' ? (entry.reason === 'defensive' ? 'Defensive fire' : 'Fire result') : 'Melee result'}
        </h2>
        <button type="button" className="dice-panel-close" onClick={onDismiss} aria-label="Dismiss">
          &times;
        </button>
      </div>

      {entry.type === 'FIRE_RESULT' && (
        <>
          <p className="dice-panel-target">On {entry.targetName}</p>
          <table className="dice-panel-table">
            <thead>
              <tr>
                <th>Shooter</th>
                <th>Weapon</th>
                <th>Band</th>
                <th>Dice</th>
                <th>Rolls</th>
                <th>Hits</th>
              </tr>
            </thead>
            <tbody>
              {entry.shooterResults.map((s) => (
                <tr key={s.shooterId}>
                  <td>{s.shooterName}</td>
                  <td>{s.weaponId}</td>
                  <td>{s.bandName}</td>
                  <td>
                    {s.diceCount} (need {s.hitNumber}
                    {s.modifier ? (s.modifier > 0 ? ` -${s.modifier}` : ` +${-s.modifier}`) : ''}+)
                  </td>
                  <td className="dice-panel-rolls">{s.rolls.join(' ')}</td>
                  <td>{s.hits}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="dice-panel-total">
            Group total: {entry.totalHits} hits, {entry.totalCasualtyMen} casualties
          </p>
        </>
      )}

      {entry.type === 'MELEE_RESULT' && (
        <table className="dice-panel-table">
          <thead>
            <tr>
              <th>Side</th>
              <th>Dice</th>
              <th>Rolls</th>
              <th>Hits</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Attacker</td>
              <td>{entry.attackerRoll.dice}</td>
              <td className="dice-panel-rolls">{entry.attackerRoll.rolls.join(' ')}</td>
              <td>{entry.attackerRoll.hits}</td>
            </tr>
            <tr>
              <td>Defender</td>
              <td>{entry.defenderRoll.dice}</td>
              <td className="dice-panel-rolls">{entry.defenderRoll.rolls.join(' ')}</td>
              <td>{entry.defenderRoll.hits}</td>
            </tr>
          </tbody>
        </table>
      )}
    </div>
  )
}
