# Eagle Table

A digital Napoleonic tabletop wargame. See [DESIGN.md](DESIGN.md) for the
full design brief and [CLAUDE.md](CLAUDE.md) for the project's coding
conventions. This README is updated at the end of every build phase.

## Status

**Phase 4: Computer opponent — done.** Visit `/game` and choose hot-seat
or against the computer, pick a side and a difficulty (Recruit, Veteran
or Marshal), and play "The Farm Road" through to a victory screen either
way. Still no accounts or networking (Phase 5) — a PvC game runs entirely
in the browser, no server involved, per DESIGN.md's goal 5.

<details>
<summary>Phase 3: Engine rules and turn sequence — done</summary>

- `src/engine/turn.js`, `movement.js`, `fire.js`, `melee.js`, `morale.js`,
  `command.js`, `victory.js`, `hash.js` — the full phase machine (Rally,
  Command, Charge, Movement, Fire, Melee, Morale, End) and every rule
  from DESIGN.md sections 6, 8, 9 and 10.
- A full hot-seat UI: `PhaseTracker`, `OrbatTree`, `UnitCard`,
  `ActionBar`, `FirePanel`, `DicePanel`, `CombatLog`, `Toast` and
  `VictoryScreen`, wired together by `hooks/useGame.js`.
</details>

<details>
<summary>Phase 2: Units, formations, tools — done</summary>

- `src/data/rules.json`, `orbat.json` — weapon/formation/nation data and
  35 ORBAT templates across 5 nations plus a leader template per nation.
- `src/engine/rules.js`, `orbat.js`, `units.js`, `los.js` — data
  accessors, unit-instance helpers (footprint, front-centre, fire arc),
  and `hasLineOfSight`.
- `src/render/unitLayer.js`, `overlayLayer.js`, `hitTest.js` — unit
  rendering (nation colour plus a secondary pattern, type icon, label,
  status badges), range rings, measurements, the LoS tool's result line,
  and click-to-select.
- Three battlefield tools (Select, Measure, Line of sight), a
  selected-unit panel with (then purely cosmetic) formation buttons, and
  a `Legend.jsx`. "The Farm Road" got its forces: three infantry
  battalions, one cavalry regiment, one battery and a leader per side.
</details>

<details>
<summary>Phase 1: Geometry, terrain, renderer — done</summary>

- `src/engine/geometry.js` — oriented rectangle footprints, point-in-polygon,
  point-to-polygon distance, the separating axis theorem for footprint
  overlap, and Chaikin smoothing.
- `src/engine/terrain.js` — rasterises a scenario's hills into a height
  field and extracts contour lines from it by marching squares.
  `normalizeMapFeatures` also converts a scenario's `[x, y]` tuple
  polygons (the JSON authoring format DESIGN.md section 6.1 specifies)
  into the `{x, y}` points the rest of the engine and renderer use.
- `src/engine/rng.js` — a small seeded PRNG (mulberry32), used to jitter
  tree crowns and brush marks consistently between redraws; it also
  drives dice rolls from Phase 3 onward.
- `src/render/` — `camera.js`, `symbols.js`, `terrainLayer.js` and
  `Renderer.js`, the imperative canvas class a React ref holds.
- `src/data/scenarios/the-farm-road.json` — the tutorial scenario's map
  (DESIGN.md section 15): a low ridge, a wood, Rougemont Farm and the
  road past it.
</details>

<details>
<summary>Phase 0: Scaffold — done</summary>

The React shell boots, routing is wired, the Axios client exists, and the
config files needed for local development and deployment are in place.
</details>

### What Phase 4 added

`src/ai/`, per DESIGN.md section 12, using only the engine's public
surface (`legalActions`, `validateAction`, `applyAction`) — the Marshal
never reaches into state a human player wouldn't also see:

- `evaluators.js` — the scoring heuristics from section 12.2:
  `objectivePull`/`unclaimedObjectives` (which objectives a side doesn't
  hold uncontested yet), `terrainScore` (cover and high ground),
  `cohesionScore` (stay within the leader's command radius), `fireValue`
  (an expected-casualties estimate for a prospective group fire),
  `chargeValue` (cavalry vs. formed infantry, flank/rear, a disordered or
  unarmed target), and `desiredFormation` (square against a cavalry
  threat, column while advancing, line once close).
- `marshal.js` — `planAiStep(state, side, difficulty)`: for the active
  phase, scores every candidate from `legalActions` and returns the best
  one, or null once nothing clears the bar (telling the caller to
  `END_PHASE`). Charge, Movement and Fire are where it actually decides
  something; Rally, Command, Melee and Morale already auto-resolve in
  this ruleset, so there's nothing for the AI to choose there either.
  Three difficulties (section 12.3): Recruit adds random scoring error,
  ignores the flank/rear charge bonus, and only reacts to a cavalry
  threat already at charge range rather than a move-away; Veteran plays
  it straight; Marshal also gives a small bonus to a fire target that
  would trigger the grand battery bonus. **Full minimax lookahead is not
  implemented** — Marshal's "plans two moves ahead" from section 12.3 is
  scoped down to the grand-battery coordination touch above; genuine
  one-ply search over every candidate action's engine-simulated outcome
  was a bigger undertaking than this phase's budget allowed, and is the
  main thing a real Phase 4.1 would add.
- `GameSetup.jsx` — the pre-game choice of hot-seat or against the
  computer, which side to play, difficulty, and a "fast AI" checkbox that
  skips section 12.1's 300-600ms "thinking" pause between its actions.
- `GamePage.jsx` gained an effect that, while it's the computer's turn,
  asks the Marshal for the next step and dispatches it after that pause
  — re-running off `state` itself is what chains one step into the next,
  and the `setTimeout` is what keeps a long AI turn from freezing the UI,
  per section 12.3's chunking instruction. Human controls (the action
  bar, formation buttons, End Phase) are disabled while the banner reads
  "The computer is thinking...".

### Two bugs found and fixed this phase

A geometry bug survived from Phase 2: `rectPolygon`'s local corners had
width and depth on the wrong axes, so a unit facing east had its "front"
computed facing north instead. Invisible in Phase 2's own testing because
every placed unit faced along an axis, and a rectangle mirrored through
its own centre looks identical either way; it surfaced the moment fire
and charge range started using `getUnitFrontCentre` for real. Fixed in
`geometry.js`.

A stall this phase: the very first AI-vs-AI test run never reached
victory in 5000 steps. A unit that failed its command roll can't advance
toward the enemy (DESIGN.md section 8.1), but `planMovement` didn't know
that — it kept proposing the same move, the engine kept correctly
rejecting it, and since a rejected action never changes state, the AI
proposed the identical move forever. Fixed by having the AI's own
move-destination search respect `commandFailed` the same way the
engine's `validateAction` does, so it holds position instead.

### Testing note: scripting rapid UI interaction (from Phase 3, still relevant)

Driving many `END_PHASE` clicks in a tight loop with no yield between
them lets React 18 batch every dispatch against the same stale `state`
closure — only the last one actually took effect, no matter how many
times the button was clicked. A real player clicking at human speed
never hits this (each click already gets its own event loop turn); it
only came up because this session's automated browser preview sometimes
reports `document.hidden`, which also throttles `setTimeout` to about a
second, making the obvious fix (await a short delay between clicks) look
like a severe performance bug rather than a test-script issue. Awaiting a
microtask (`await Promise.resolve()`) between clicks avoided both and let
a full 8-turn game run via script in well under a second; the AI's own
real `setTimeout`-based turn loop was instead verified by just waiting
out its (very short, "fast AI") delay in real time.

### A deliberate departure from DESIGN.md section 11.2 (still true from Phase 1)

Section 11.2 suggests a `requestAnimationFrame` loop gated by a dirty
flag. In testing, a backgrounded or hidden browser tab suspends `rAF`
entirely, which would leave the canvas blank until the tab regains
focus — including during this project's own automated preview tooling,
where the tab reports `document.hidden`. `Renderer.markDirty()` instead
redraws synchronously. The terrain bitmap is still cached and only
rebuilt when the camera's scale or the viewport size changes, so this
stays cheap even with units, range rings and overlays redrawing on every
pointer move at the current scale (a couple of dozen units). Worth
revisiting with `requestAnimationFrame` batching if profiling at 100+
units (DESIGN.md's stated target) shows it getting expensive.

### Known gaps

- No touch pinch-to-zoom yet (mouse wheel and middle-mouse/space-drag
  pan are implemented; DESIGN.md section 11.2 also asks for pinch on
  touch).
- `index.html` still references a `/favicon.png` that doesn't exist yet
  (noted in the Phase 0 report; still the owner's to add).
- Only one leader per side, always with a brigade's 12in command radius.
  DESIGN.md section 7.2 also mentions a 24in division-commander radius;
  not distinguished yet.
- A unit forced to react to a cavalry charge by forming square (section
  10.2, point 6) isn't offered that choice; charges resolve straight into
  contact (or halt on failed defensive-fire morale) without it.
- Movement is a single straight-line click-to-destination rather than a
  dragged, multi-waypoint path (see "What Phase 3 added" in the collapsed
  section above).
- The accessibility-review skill wasn't available to invoke in the Phase
  3 session (returned "unknown skill"); checked manually instead against
  CLAUDE.md's accessibility minimums — 44px touch targets, keyboard
  operability, and contrast spot-checked at roughly 5.6:1 and 6:1 for the
  toolbar and unit panel text, both above the 4.5:1 minimum.
- The Marshal doesn't reposition artillery or leaders, and treats cavalry
  the same as infantry for objective-seeking — all documented
  simplifications in `marshal.js` rather than the fuller "formation
  choice"/"cohesion" heuristics DESIGN.md section 12.2 describes.
- No real lookahead/minimax for Marshal difficulty (see "What Phase 4
  added" above).
- PvC is the only networked-feeling mode so far, and it isn't networked
  at all: both sides' state lives in the one browser tab, matching
  DESIGN.md goal 5's "fully playable without a server" for PvC
  specifically. AI vs AI (for, say, watching two difficulties play each
  other) isn't exposed in the UI, only used for this phase's own testing.

### Suggested for Phase 3 (not built — ask first, per DESIGN.md section 16)

A small set of deterministic Vitest tests would catch regressions in the
three modules most worth pinning down numerically:

- `fire.js` — a fixed seed's dice should always produce the same hits;
  worth covering the natural-6-always-hits/natural-1-always-misses rule,
  the heavy-cover dice halving, and the grand battery bonus's 3-battery/
  3in-cluster/Effective-range gating.
- `morale.js` — the pass/shaken/routing thresholds at each modifier
  total, and "a second failure while shaken becomes a rout".
- `los.js` — the four cases already checked by hand this session (clear,
  blocked by woods beyond the 2in edge allowance, blocked by the ridge,
  partial visibility over a crest) make a natural starting set.

This would need adding `vitest` as a dev dependency (DESIGN.md section 3
asks to keep the dependency list short and to justify additions) —
flagging it rather than adding it unasked.

## Stack

React + Vite (JavaScript, not TypeScript), React Router, Axios on the
front end. A PHP REST API in `/api` backed by MySQL, added from Phase 5
onward. See [DESIGN.md](DESIGN.md) section 3 for the full rationale and
section 11.1 for the target folder layout.

Dependencies beyond `react` and `react-dom`, each with its one-line
justification:

- `react-router-dom` — client-side routing between the lobby, game and
  help pages.
- `axios` — the project's one HTTP client, used for every call to the PHP
  API.

Geometry, terrain and AI code is hand-written in `src/engine/` and
`src/ai/` rather than pulled in as a library, per DESIGN.md section 3.

## Local development

This project targets **Laragon** (Apache on `http://localhost`, MySQL on
its default port), which is what is actually running on this development
machine. To work on the front end:

```
npm install
npm run dev
```

Vite serves the React app on its own port (usually 5173) with no proxy.
If that port is already in use, a dev server is already running: use it
rather than killing it or starting a second one.

The PHP API and database are not built yet (Phase 5). When they exist:

1. Point Laragon's Apache document root at this project's root folder, so
   `http://localhost/api/...` serves the `api/` directory directly.
2. Copy `.config.example.json` to `.config.json` and fill in real
   database credentials. Never commit `.config.json`.
3. Copy `.env.example` to `.env`. The default `VITE_API_BASE` assumes the
   Laragon document root above.

## Configuration files

- `.env.example` — the only setting the React app needs: the API base
  URL. Copy to `.env` for local development.
- `.config.example.json` — PHP-only settings (database credentials,
  allowed CORS origins, token lifetime). Copy to `.config.json`. Read by
  `api/db.php` once the backend exists, never by the browser.
- `.htaccess` — denies the browser access to `.config.json`, `.env*` and
  git files, and falls back unknown routes to `index.html` so React
  Router survives a hard refresh. See DESIGN.md section 14.2.

## Database naming

Every table, view and index is prefixed `et_` (for example `et_users`,
`et_games`, `et_game_actions`), per this project's CLAUDE.md convention
for shared hosting, even though DESIGN.md's own illustrative schema in
section 13.4 omits the prefix. The real `api/sql/schema.sql`, written in
Phase 5, uses the `et_` prefix throughout.

## Build phases

Built in the order set out in DESIGN.md section 16, with a stop to report
and a smoke test at the end of each phase:

- [x] Phase 0: Scaffold
- [x] Phase 1: Geometry, terrain, renderer
- [x] Phase 2: Units, formations, tools
- [x] Phase 3: Engine rules and turn sequence
- [x] Phase 4: Computer opponent
- [ ] Phase 5: Backend, accounts, PvP
- [ ] Phase 6: Lobby, replay, polish
- [ ] Phase 7: Documentation and deployment notes

## Trust model

Not yet applicable (no networking exists). See DESIGN.md section 13.6
once Phase 5 lands.

## Licence

Released under Creative Commons Attribution-NonCommercial-ShareAlike 4.0
International (CC BY-NC-SA 4.0). See [LICENSE.md](LICENSE.md) for the
precis and links to the full terms.

[![CC BY-NC-SA 4.0](https://licensebuttons.net/l/by-nc-sa/4.0/88x31.png)](https://creativecommons.org/licenses/by-nc-sa/4.0/)
