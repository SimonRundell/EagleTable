/**
 * Wraps the pure engine (`src/engine/`) in React state: holds the
 * current GameState, exposes `dispatch(action)` to apply one, and
 * accumulates every event into an append-only combat log.
 *
 * Each dispatched action gets a freshly generated seed, as DESIGN.md
 * section 13.6 describes for a saved/PvP game's submitting client; in
 * this hot-seat phase there is no server to issue it, so the hook plays
 * that role locally.
 *
 * @param {object} scenario - A scenario definition to start a new game
 *   from. Only read once, on mount.
 * @returns {{state: object, log: object[], dispatch: (action: object) => void}}
 */
import { useRef, useState } from 'react'
import { createGame, applyAction } from '../engine/turn.js'

function generateSeed() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function useGame(scenario) {
  const [state, setState] = useState(() => createGame(scenario))
  const [log, setLog] = useState(() => [])
  const nextLogId = useRef(0)

  /**
   * @param {object} action - `{type, ...}`, see DESIGN.md section 4.
   * @returns {object[]} The events this action produced, so a caller can
   *   react immediately (e.g. a toast on `ACTION_REJECTED`) without
   *   waiting on the log.
   */
  function dispatch(action) {
    const result = applyAction(state, action, generateSeed())
    setState(result.state)
    if (result.events.length > 0) {
      const withIds = result.events.map((event) => ({ ...event, id: nextLogId.current++ }))
      setLog((prev) => [...prev, ...withIds])
    }
    return result.events
  }

  return { state, log, dispatch }
}
