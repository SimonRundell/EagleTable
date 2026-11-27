/**
 * Hosts the battlefield canvas for a scenario. For now it loads "The
 * Farm Road" directly from the bundled scenario data so the renderer can
 * be smoke-tested; once scenario endpoints and real game state exist
 * (Phase 3 onward) this page will load a specific game instead.
 *
 * @returns {JSX.Element}
 */
import theFarmRoad from '../data/scenarios/the-farm-road.json'
import Battlefield from '../components/Battlefield.jsx'

export default function GamePage() {
  return (
    <div className="game-page">
      <Battlefield scenarioMap={theFarmRoad.map} />
    </div>
  )
}
