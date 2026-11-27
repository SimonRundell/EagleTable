/**
 * A compact reference panel explaining the map's visual language: the
 * four unit-type icons, the status badge letters, and each nation's
 * colour and pattern. DESIGN.md section 7.3 asks for a legend since
 * status is never shown by colour alone.
 *
 * @param {object} props
 * @param {{key: string, label: string, colour: string}[]} props.badges
 * @returns {JSX.Element}
 */
import { listNations } from '../engine/rules.js'

const TYPE_ICONS = [
  { label: 'Infantry', shape: 'infantry' },
  { label: 'Cavalry', shape: 'cavalry' },
  { label: 'Artillery', shape: 'artillery' },
  { label: 'Leader', shape: 'leader' },
]

function TypeIcon({ shape }) {
  return (
    <svg className="legend-icon" viewBox="-10 -10 20 20" aria-hidden="true">
      {shape === 'infantry' && (
        <>
          <line x1="-7" y1="-7" x2="7" y2="7" />
          <line x1="7" y1="-7" x2="-7" y2="7" />
        </>
      )}
      {shape === 'cavalry' && <line x1="-7" y1="-7" x2="7" y2="7" />}
      {shape === 'artillery' && <circle cx="0" cy="0" r="3.5" fill="currentColor" stroke="none" />}
      {shape === 'leader' && (
        <>
          <line x1="0" y1="-7" x2="0" y2="7" />
          <polygon points="0,-7 7,-4 0,0" fill="currentColor" stroke="none" />
        </>
      )}
    </svg>
  )
}

export default function Legend({ badges }) {
  return (
    <div className="legend" role="complementary" aria-label="Map legend">
      <section className="legend-section">
        <h3 className="legend-heading">Unit types</h3>
        {TYPE_ICONS.map((icon) => (
          <div className="legend-row" key={icon.shape}>
            <TypeIcon shape={icon.shape} />
            <span>{icon.label}</span>
          </div>
        ))}
      </section>
      <section className="legend-section">
        <h3 className="legend-heading">Status</h3>
        {badges.map((badge) => (
          <div className="legend-row" key={badge.key}>
            <span className="legend-badge" style={{ backgroundColor: badge.colour }}>
              {badge.key}
            </span>
            <span>{badge.label}</span>
          </div>
        ))}
      </section>
      <section className="legend-section">
        <h3 className="legend-heading">Nations</h3>
        {listNations().map(([code, nation]) => (
          <div className="legend-row" key={code}>
            <span className="legend-swatch" style={{ backgroundColor: nation.colour }} />
            <span>{nation.name}</span>
          </div>
        ))}
      </section>
    </div>
  )
}
