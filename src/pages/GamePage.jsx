/**
 * The game screen. Two players share this one page in hot-seat mode, or
 * one side can be handed to the computer opponent (DESIGN.md section
 * 12): either way, the engine's `activeSide` alternates and this page
 * translates whichever side is deciding into `useGame`'s `dispatch`.
 * Owns the small amount of UI-only state the engine doesn't (which unit
 * is selected, which action is armed, which panels are open).
 *
 * @returns {JSX.Element}
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import theFarmRoad from '../data/scenarios/the-farm-road.json'
import { useGame } from '../hooks/useGame.js'
import { planAiStep } from '../ai/marshal.js'
import GameSetup from '../components/GameSetup.jsx'
import Battlefield from '../components/Battlefield.jsx'
import PhaseTracker from '../components/PhaseTracker.jsx'
import OrbatTree from '../components/OrbatTree.jsx'
import UnitCard from '../components/UnitCard.jsx'
import ActionBar from '../components/ActionBar.jsx'
import FirePanel from '../components/FirePanel.jsx'
import DicePanel from '../components/DicePanel.jsx'
import CombatLog from '../components/CombatLog.jsx'
import Toast from '../components/Toast.jsx'
import VictoryScreen from '../components/VictoryScreen.jsx'

const AI_DELAY_MS = [300, 600]

export default function GamePage() {
  const { state, log, dispatch } = useGame(theFarmRoad)
  const rendererRef = useRef(null)

  const [setup, setSetup] = useState(null)
  const [selectedUnitId, setSelectedUnitId] = useState(null)
  const [pendingAction, setPendingAction] = useState(null)
  const [fireTargetId, setFireTargetId] = useState(null)
  const [toastMessage, setToastMessage] = useState(null)
  const [dismissedDiceId, setDismissedDiceId] = useState(null)

  const isAiTurn = setup?.mode === 'pvc' && !state.victory && state.activeSide === setup.aiSide

  // The computer's turn, per DESIGN.md section 12.1: on every state
  // change while it's the AI's turn, ask the Marshal for the next step
  // and dispatch it after a short "thinking" delay (skipped for "fast
  // AI"). Re-running this effect off `state` itself is what chains one
  // step after another — each dispatch produces a new `state`, which
  // re-fires the effect for the next step — and the `setTimeout` is also
  // what DESIGN.md asks for to keep a long AI turn from freezing the UI.
  useEffect(() => {
    if (!isAiTurn) return undefined
    let cancelled = false
    const delayMs = setup.fastAi ? 20 : AI_DELAY_MS[0] + Math.random() * (AI_DELAY_MS[1] - AI_DELAY_MS[0])
    const timer = setTimeout(() => {
      if (cancelled) return
      const plan = planAiStep(state, setup.aiSide, setup.difficulty)
      dispatch(plan ? plan.action : { type: 'END_PHASE' })
    }, delayMs)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [state, setup, isAiTurn, dispatch])

  const unitsArray = useMemo(() => Object.values(state.units), [state.units])
  const selectedUnit = selectedUnitId ? state.units[selectedUnitId] : null

  // Only END_PHASE ever changes state.phase/state.turn; clearing
  // whatever the player had half-armed right here (rather than reacting
  // to the phase change afterward) avoids an extra render.
  const handleEndPhase = () => {
    if (isAiTurn) return
    setPendingAction(null)
    setFireTargetId(null)
    dispatch({ type: 'END_PHASE' })
  }

  const reportRejection = (events) => {
    const rejected = events.find((e) => e.type === 'ACTION_REJECTED')
    if (rejected) setToastMessage(rejected.errors.join(' '))
    return rejected
  }

  const handleSelectFromTree = (unit) => {
    rendererRef.current?.setSelectedUnit(unit.id)
    rendererRef.current?.centreOn(unit.x, unit.y)
  }

  const handleCanvasClick = (worldPoint, hitUnit) => {
    if (isAiTurn || !pendingAction) return
    if (pendingAction.type === 'move') {
      if (hitUnit) return
      reportRejection(dispatch({ type: 'MOVE', unitId: pendingAction.unitId, path: [worldPoint] }))
      // A plain click on empty ground deselects by default; keep the
      // mover selected so its card and further actions stay on screen.
      rendererRef.current?.setSelectedUnit(pendingAction.unitId)
      setPendingAction(null)
    } else if (pendingAction.type === 'charge') {
      if (!hitUnit || hitUnit.side === state.activeSide) return
      reportRejection(dispatch({ type: 'DECLARE_CHARGE', chargerId: pendingAction.unitId, targetId: hitUnit.id }))
      rendererRef.current?.setSelectedUnit(pendingAction.unitId)
      setPendingAction(null)
    } else if (pendingAction.type === 'fire') {
      if (!hitUnit || hitUnit.side === state.activeSide) return
      setFireTargetId(hitUnit.id)
      setPendingAction(null)
    }
  }

  const handleFormationChange = (formation) => {
    if (isAiTurn) return
    reportRejection(dispatch({ type: 'CHANGE_FORMATION', unitId: selectedUnit.id, formation }))
  }

  const handleResolveFire = (shooterIds) => {
    reportRejection(dispatch({ type: 'FIRE', shooterIds, targetId: fireTargetId }))
    setFireTargetId(null)
  }

  const latestDiceEntry = useMemo(() => {
    const diceEntries = log.filter((e) => e.type === 'FIRE_RESULT' || e.type === 'MELEE_RESULT')
    const last = diceEntries[diceEntries.length - 1]
    return last && last.id !== dismissedDiceId ? last : null
  }, [log, dismissedDiceId])

  const canChangeFormation =
    !isAiTurn && state.phase === 'movement' && selectedUnit?.side === state.activeSide && !selectedUnit?.flags.moved

  if (!setup) {
    return <GameSetup sideNames={theFarmRoad.sideNames} onStart={setSetup} />
  }

  return (
    <div className="game-page">
      <PhaseTracker state={state} onEndPhase={handleEndPhase} disabled={isAiTurn} />
      {isAiTurn && <p className="ai-turn-banner">The computer is thinking...</p>}
      <div className="game-body">
        <OrbatTree
          units={state.units}
          sideNames={state.scenario.sideNames}
          selectedUnitId={selectedUnitId}
          onSelectUnit={handleSelectFromTree}
        />
        <Battlefield
          scenarioMap={state.scenario.map}
          units={unitsArray}
          rendererRef={rendererRef}
          onSelectionChange={(summary) => setSelectedUnitId(summary?.id ?? null)}
          onCanvasClick={handleCanvasClick}
        >
          {selectedUnit && (
            <UnitCard unit={selectedUnit} canChangeFormation={canChangeFormation} onFormationChange={handleFormationChange} />
          )}
          {!isAiTurn && (
            <ActionBar
              phase={state.phase}
              activeSide={state.activeSide}
              selectedUnit={selectedUnit}
              pendingAction={pendingAction}
              onBeginMove={() => setPendingAction({ type: 'move', unitId: selectedUnit.id })}
              onBeginCharge={() => setPendingAction({ type: 'charge', unitId: selectedUnit.id })}
              onBeginFire={() => setPendingAction({ type: 'fire' })}
              onCancel={() => setPendingAction(null)}
            />
          )}
          {fireTargetId && (
            <FirePanel state={state} targetId={fireTargetId} onResolve={handleResolveFire} onCancel={() => setFireTargetId(null)} />
          )}
          <DicePanel entry={latestDiceEntry} onDismiss={() => setDismissedDiceId(latestDiceEntry?.id)} />
        </Battlefield>
        <CombatLog entries={log} />
      </div>
      <Toast message={toastMessage} onDismiss={() => setToastMessage(null)} />
      {state.victory && <VictoryScreen victory={state.victory} sideNames={state.scenario.sideNames} />}
    </div>
  )
}
