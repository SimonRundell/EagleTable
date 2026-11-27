/**
 * Root application component. Owns the router. Pages for login, the lobby,
 * scenario setup, the battlefield and replay are added in later build
 * phases; for now a single placeholder route proves the shell works.
 *
 * @returns {JSX.Element} The routed application.
 */
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import HomePage from './pages/HomePage.jsx'
import GamePage from './pages/GamePage.jsx'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/game" element={<GamePage />} />
      </Routes>
    </BrowserRouter>
  )
}
