# Eagle Table

A digital Napoleonic tabletop wargame. See [DESIGN.md](DESIGN.md) for the
full design brief and [CLAUDE.md](CLAUDE.md) for the project's coding
conventions. This README is updated at the end of every build phase.

## Status

**Phase 2: Units, formations, tools — done.** "The Farm Road" now has
both armies deployed: visit `/game`, click a unit to select it, change
its formation from the side panel, drag a line with the Measure tool, or
use the Line of sight tool to check whether a wood or the ridge blocks a
shot. Still no turn sequence, dice or AI — that starts in Phase 3.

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

### What Phase 2 added

- `src/data/rules.json` — weapon range bands, formation footprint/move
  tables, nation colours and patterns, and line-of-sight heights, all in
  one tunable data file per DESIGN.md's own instruction.
- `src/data/orbat.json` — 35 combat templates (line, light, guard
  infantry; light and heavy cavalry; foot and horse artillery; seven per
  nation) plus one leader template per nation, per DESIGN.md section 7.4.
  Three documented flavour differences: British line gets a first-volley
  bonus (implemented when fire lands in Phase 3), Prussian line is rated
  `raw` to represent Landwehr drafts, Russian guard infantry moves one
  inch slower in every formation.
- `src/engine/rules.js`, `orbat.js`, `units.js` — typed accessors over
  the data files, footprint/front-centre/fire-arc helpers for a unit
  instance, and `instantiateUnit(s)` turning a scenario's bare
  `{templateCode, x, y, ...}` force entries into full unit objects.
- `src/engine/los.js` — `hasLineOfSight`: samples the line between two
  points, blocking on woods (allowing the 2in edge penetration DESIGN.md
  section 6.2 asks for), buildings, and the raised terrain itself;
  reports `partial` when a crest hides only the target's lower half.
- `src/render/unitLayer.js` — draws every unit's footprint in its
  nation's colour plus a secondary pattern (hatch/dots/cross/stripes) so
  colour is never the only cue, a facing-aware type icon, an upright
  name-and-strength label, and status badges.
- `src/render/overlayLayer.js` — range rings and a shaded fire-arc wedge
  for the selected unit, pinned/in-progress measurements coloured by
  range band, the line-of-sight tool's result line, and the optional
  whole-map visibility shading.
- `src/render/hitTest.js` — a 4in spatial grid for click-to-select, and
  nearest-unit lookup for the measuring tool's snap-to-centre.
- `Renderer` gained unit selection (click, or `Tab`/`Shift+Tab` to
  cycle), three tools (Select, Measure, Line of sight — keys `M`/`L`),
  and toggles for range rings (`R`) and visibility shading. `Esc` clears
  pinned measurements and the line-of-sight tool's "from" unit.
- `Battlefield.jsx` gained the tool/layer toolbar, a selected-unit side
  panel with formation-change buttons, and a collapsible `Legend.jsx`
  explaining every icon, badge and nation colour.
- "The Farm Road" now has both sides deployed (DESIGN.md section 15):
  three infantry battalions, one cavalry regiment, one battery and a
  leader per side, including a light infantry company garrisoning
  Rougemont Farm.

Changing a unit's formation is an instant, free visual change in this
phase — there's no movement cost or turn sequence yet to attach it to.
That arrives with the engine in Phase 3.

### A deliberate departure from DESIGN.md section 11.2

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
  not distinguished yet since command rolls themselves are Phase 3.
- The accessibility-review skill wasn't available to invoke in this
  session (returned "unknown skill"); checked manually instead against
  CLAUDE.md's accessibility minimums — 44px touch targets, keyboard
  operability, and contrast spot-checked at roughly 5.6:1 and 6:1 for the
  toolbar and unit panel text, both above the 4.5:1 minimum.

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
- [ ] Phase 3: Engine rules and turn sequence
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
