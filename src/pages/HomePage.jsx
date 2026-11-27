/**
 * Placeholder landing page shown while the real lobby, scenario picker and
 * battlefield are still being built. Replaced in later build phases.
 *
 * @returns {JSX.Element} The home page shell.
 */
import { Link } from 'react-router-dom'

export default function HomePage() {
  return (
    <main className="home-page">
      <h1 className="home-page-title">Eagle Table</h1>
      <p className="home-page-tagline">A digital Napoleonic tabletop wargame.</p>
      <p className="home-page-status">
        No lobby or units yet. <Link to="/game">View the Farm Road map</Link> to see the
        terrain renderer.
      </p>
    </main>
  )
}
