# Eagle Table

A digital Napoleonic tabletop wargame. See [DESIGN.md](DESIGN.md) for the
full design brief and [CLAUDE.md](CLAUDE.md) for the project's coding
conventions. This README is updated at the end of every build phase.

## Status

**Phase 3: Engine rules and turn sequence — done.** "The Farm Road" is a
complete, playable hot-seat game: visit `/game` and play it out turn by
turn through to a victory screen. Still no computer opponent (Phase 4) or
accounts/networking (Phase 5) — both sides share this one screen, taking
turns as DESIGN.md section 8 describes.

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

### What Phase 3 added

The engine (`src/engine/`), all pure functions with no DOM/canvas/React
dependency, per DESIGN.md section 4:

- `turn.js` — `createGame`, `applyAction`, `validateAction`,
  `legalActions`, and the phase machine: a player turn runs Rally,
  Command, Charge, Movement, Fire, Melee, Morale, End in order (section
  8). Rally, Command, Melee and Morale have no choices of their own in
  this ruleset, so entering one auto-resolves every roll it calls for
  (each with its own sub-seed, so a whole batch stays deterministic from
  the one seed `applyAction` was given) and reports every roll as an
  event. Charge, Movement and Fire are where the active player acts.
- `movement.js` — terrain movement cost (section 6.2's multipliers,
  slope, a stream-crossing penalty), sampled every 0.25in along a path,
  plus destination-footprint overlap and proximity checks.
- `fire.js` — `eligibleShooters` (range, arc, line of sight, blocked by a
  formed friendly unit) and `resolveFireGroup`: every modifier in section
  9.1 (cover, skirmish target, column/square vs artillery, disordered or
  fast-moved halves dice, flank/rear, first volley, the grand battery
  bonus), a natural 6 always hitting and a natural 1 always missing.
- `melee.js`, `morale.js`, `command.js` — melee dice and retreat/pursuit
  (section 10.3), morale tests and rallying (10.4), and command rolls for
  units outside their leader's radius (8.1).
- `victory.js` — objectives scored by whichever side holds them
  uncontested, a point per broken enemy unit, and an immediate loss if an
  army's broken units pass its break point (10.5).
- `hash.js`, and `diceFor`/`rollD6` added to `rng.js` — `stateHash` and
  the seeded-dice entry point from section 4's engine surface; not
  exercised yet (no networking until Phase 5) but part of the surface
  from the start.

The hot-seat UI:

- `hooks/useGame.js` wraps the engine in React state and accumulates
  every event into a combat log.
- `PhaseTracker.jsx`, `ActionBar.jsx`, `FirePanel.jsx`, `DicePanel.jsx`,
  `CombatLog.jsx`, `UnitCard.jsx` (promoted from Phase 2's inline panel,
  now showing quality, status, weapon ranges and template notes),
  `OrbatTree.jsx`, `Toast.jsx` and `VictoryScreen.jsx`. `FirePanel` and
  `VictoryScreen` are native `<dialog>` elements (`showModal()`), for
  focus trapping and correct modal semantics without hand-rolling them.
- Declaring a charge or choosing a fire target is "press the button,
  then click the target on the map" (DESIGN.md section 11.3's Fire
  flow); `Renderer` reports plain clicks via `onCanvasClick` for the
  page to interpret against whatever's armed. Movement is simplified to
  "press Move, click a destination" rather than dragging a multi-waypoint
  path — a straight line is a legitimate subset of what section 10.1
  describes, chosen to keep this phase's scope bounded.
- Formation changes now cost half the unit's movement allowance and must
  happen before it moves, per section 7.2, rather than Phase 2's free
  instant change.

### A geometry bug found and fixed this phase

`rectPolygon`'s local corners had width and depth on the wrong axes: for
a unit facing east, "front" was computed facing north instead. It was
invisible in Phase 2's own testing because every placed unit used facing
`0` or `π`, and a rectangle mirrored through its own centre looks
identical either way. It surfaced immediately once Phase 3 needed
`getUnitFrontCentre` for fire and charge range — any unit at a non-axis
facing had its range and arc checks computed from a point 90° off from
where it should be. Fixed in `geometry.js`; re-verified the full engine
test suite below afterward.

### Testing note: scripting rapid UI interaction

Driving many `END_PHASE` clicks in a tight loop with no yield between
them lets React 18 batch every dispatch against the same stale `state`
closure — only the last one actually took effect, no matter how many
times the button was clicked. A real player clicking at human speed
never hits this (each click already gets its own event loop turn); it
only came up because this session's automated browser preview reports
`document.hidden`, which also throttles `setTimeout` to about a second,
making the obvious fix (await a short delay between clicks) look like a
severe performance bug rather than a test-script issue. Awaiting a
microtask (`await Promise.resolve()`) between clicks avoided both
problems and let a full 8-turn game run via script in well under a
second.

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
  dragged, multi-waypoint path (see "What Phase 3 added" above).
- The accessibility-review skill wasn't available to invoke in this
  session (returned "unknown skill"); checked manually instead against
  CLAUDE.md's accessibility minimums — 44px touch targets, keyboard
  operability, and contrast spot-checked at roughly 5.6:1 and 6:1 for the
  toolbar and unit panel text, both above the 4.5:1 minimum.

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
- [ ] Phase 4: Computer opponent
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
