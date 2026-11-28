/**
 * The right-hand panel for the selected unit (DESIGN.md section 11.3):
 * name, nation, quality, strength, formation, status, its weapons'
 * ranges, and its template notes. Formation-change buttons only appear
 * when it's that unit's own side's Movement phase and it hasn't already
 * moved.
 *
 * @param {object} props
 * @param {object} props.unit - A full unit instance from GameState.
 * @param {boolean} props.canChangeFormation
 * @param {(formation: string) => void} props.onFormationChange
 * @returns {JSX.Element}
 */
import { getNationStyle, getWeapon } from '../engine/rules.js'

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

const STATUS_LABELS = {
  steady: null,
  shaken: 'Shaken',
  routing: 'Routing',
  destroyed: 'Destroyed',
}

export default function UnitCard({ unit, canChangeFormation, onFormationChange }) {
  const style = getNationStyle(unit.nation)
  const cohesionLabel = STATUS_LABELS[unit.status.cohesion]

  return (
    <aside className="unit-panel" aria-label="Selected unit">
      <h2 className="unit-panel-name">{unit.name}</h2>
      <p className="unit-panel-meta">
        <span className="unit-panel-swatch" style={{ backgroundColor: style.colour }} aria-hidden="true" />
        {style.name} &middot; {unit.quality} {unit.type}
      </p>
      <p className="unit-panel-meta">
        {unit.type === 'artillery' ? `${unit.men} of ${unit.maxMen} guns` : `${unit.men} of ${unit.maxMen} men`}
        {' · '}
        {FORMATION_LABELS[unit.formation] ?? unit.formation}
      </p>
      {(cohesionLabel || unit.status.disordered) && (
        <p className="unit-panel-status">
          {[cohesionLabel, unit.status.disordered ? 'Disordered' : null].filter(Boolean).join(', ')}
        </p>
      )}

      {unit.weapons?.length > 0 && (
        <ul className="unit-panel-weapons">
          {unit.weapons.map((weaponId) => {
            const weapon = getWeapon(weaponId)
            return (
              <li key={weaponId}>
                {weapon.label}: {weapon.bands.map((b) => `${b.name} ${b.minIn}-${b.maxIn}in`).join(', ')}
              </li>
            )
          })}
        </ul>
      )}

      {unit.notes && <p className="unit-panel-notes">{unit.notes}</p>}

      {canChangeFormation && unit.availableFormations.length > 1 && (
        <div className="unit-panel-formations">
          {unit.availableFormations.map((formation) => (
            <button
              key={formation}
              type="button"
              className={`toolbar-toggle${unit.formation === formation ? ' toolbar-toggle--active' : ''}`}
              aria-pressed={unit.formation === formation}
              onClick={() => onFormationChange(formation)}
            >
              {FORMATION_LABELS[formation] ?? formation}
            </button>
          ))}
        </div>
      )}
    </aside>
  )
}
