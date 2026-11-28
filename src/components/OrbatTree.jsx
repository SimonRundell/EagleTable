/**
 * The left-hand order of battle: every unit, grouped by side then by
 * its leader, per DESIGN.md section 11.3. Clicking a unit selects it and
 * centres the camera on it.
 *
 * @param {object} props
 * @param {object} props.units - `state.units`.
 * @param {string} props.sideNames - `[nameForA, nameForB]`.
 * @param {string | null} props.selectedUnitId
 * @param {(unit: object) => void} props.onSelectUnit
 * @returns {JSX.Element}
 */
const STATUS_DOT = { steady: null, shaken: 'S', routing: 'R', destroyed: 'D' }

function groupBySide(units, side) {
  const sideUnits = Object.values(units).filter((u) => u.side === side)
  const leaders = sideUnits.filter((u) => u.type === 'leader')
  const groups = leaders.map((leader) => ({
    leader,
    members: sideUnits.filter((u) => u.parentId === leader.id),
  }))
  const unassigned = sideUnits.filter((u) => u.type !== 'leader' && !leaders.some((l) => l.id === u.parentId))
  return { groups, unassigned }
}

function UnitRow({ unit, selected, onSelectUnit }) {
  const dot = STATUS_DOT[unit.status.cohesion]
  return (
    <li>
      <button
        type="button"
        className={`orbat-row${selected ? ' orbat-row--selected' : ''}`}
        onClick={() => onSelectUnit(unit)}
      >
        <span className="orbat-row-name">{unit.name}</span>
        <span className="orbat-row-meta">
          {unit.men}/{unit.maxMen}
          {dot ? ` (${dot})` : ''}
        </span>
      </button>
    </li>
  )
}

export default function OrbatTree({ units, sideNames, selectedUnitId, onSelectUnit }) {
  return (
    <nav className="orbat-tree" aria-label="Order of battle">
      {['A', 'B'].map((side, index) => {
        const { groups, unassigned } = groupBySide(units, side)
        return (
          <section key={side} className="orbat-side">
            <h2 className="orbat-side-heading">{sideNames?.[index] ?? `Side ${side}`}</h2>
            {groups.map(({ leader, members }) => (
              <div key={leader.id} className="orbat-group">
                <h3 className="orbat-group-heading">{leader.name}</h3>
                <ul className="orbat-row-list">
                  {members.map((unit) => (
                    <UnitRow key={unit.id} unit={unit} selected={unit.id === selectedUnitId} onSelectUnit={onSelectUnit} />
                  ))}
                </ul>
              </div>
            ))}
            {unassigned.length > 0 && (
              <ul className="orbat-row-list">
                {unassigned.map((unit) => (
                  <UnitRow key={unit.id} unit={unit} selected={unit.id === selectedUnitId} onSelectUnit={onSelectUnit} />
                ))}
              </ul>
            )}
          </section>
        )
      })}
    </nav>
  )
}
