/**
 * The pre-game chooser: hot-seat (two humans share the screen) or play
 * against the computer, and if so which side to take, how hard the
 * Marshal should play, and whether to wait out its 300-600ms "thinking"
 * delay between actions or skip straight through it (DESIGN.md section
 * 12.1's "fast AI" setting).
 *
 * @param {object} props
 * @param {string[]} props.sideNames - `[nameForA, nameForB]`.
 * @param {(setup: object) => void} props.onStart - Called with
 *   `{mode: 'hotseat' | 'pvc', aiSide: 'A' | 'B' | null, difficulty, fastAi}`.
 * @returns {JSX.Element}
 */
import { useState } from 'react'

const DIFFICULTIES = [
  { value: 'recruit', label: 'Recruit', description: 'Makes mistakes, rarely reacts to a cavalry threat in time.' },
  { value: 'veteran', label: 'Veteran', description: 'Plays it straight: sound tactics, no lookahead.' },
  { value: 'marshal', label: 'Marshal', description: 'Also coordinates grand batteries where it can.' },
]

export default function GameSetup({ sideNames, onStart }) {
  const [mode, setMode] = useState('hotseat')
  const [humanSide, setHumanSide] = useState('A')
  const [difficulty, setDifficulty] = useState('veteran')
  const [fastAi, setFastAi] = useState(false)

  const handleStart = () => {
    onStart({
      mode,
      aiSide: mode === 'pvc' ? (humanSide === 'A' ? 'B' : 'A') : null,
      difficulty,
      fastAi,
    })
  }

  return (
    <div className="game-setup">
      <div className="game-setup-card">
        <h1 className="game-setup-title">The Farm Road</h1>
        <p className="game-setup-summary">
          A French column has pushed up the road toward Rougemont Farm, where a British brigade has
          formed along the low ridge behind it.
        </p>

        <fieldset className="game-setup-fieldset">
          <legend>How do you want to play?</legend>
          <div className="game-setup-options">
            <label className="game-setup-radio">
              <input type="radio" name="mode" value="hotseat" checked={mode === 'hotseat'} onChange={() => setMode('hotseat')} />
              Hot-seat (two players, one screen)
            </label>
            <label className="game-setup-radio">
              <input type="radio" name="mode" value="pvc" checked={mode === 'pvc'} onChange={() => setMode('pvc')} />
              Against the computer
            </label>
          </div>
        </fieldset>

        {mode === 'pvc' && (
          <>
            <fieldset className="game-setup-fieldset">
              <legend>Which side do you want to play?</legend>
              <div className="game-setup-options">
                {['A', 'B'].map((side, index) => (
                  <label className="game-setup-radio" key={side}>
                    <input
                      type="radio"
                      name="humanSide"
                      value={side}
                      checked={humanSide === side}
                      onChange={() => setHumanSide(side)}
                    />
                    {sideNames?.[index] ?? `Side ${side}`}
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset className="game-setup-fieldset">
              <legend>How hard should the computer play?</legend>
              <div className="game-setup-options">
                {DIFFICULTIES.map((d) => (
                  <label className="game-setup-radio game-setup-radio--wide" key={d.value}>
                    <input
                      type="radio"
                      name="difficulty"
                      value={d.value}
                      checked={difficulty === d.value}
                      onChange={() => setDifficulty(d.value)}
                    />
                    <span>
                      <strong>{d.label}</strong> &mdash; {d.description}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <label className="game-setup-checkbox">
              <input type="checkbox" checked={fastAi} onChange={(e) => setFastAi(e.target.checked)} />
              Fast AI (skip the pause between its moves)
            </label>
          </>
        )}

        <button type="button" className="game-setup-start" onClick={handleStart}>
          Start game
        </button>
      </div>
    </div>
  )
}
