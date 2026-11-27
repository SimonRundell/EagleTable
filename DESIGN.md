# DESIGN.md: Eagle Table (working title)

A digital tabletop Napoleonic wargame. It reproduces the traditional measured, turn-based way of playing miniatures games on a 2D top-down board, with Player vs Computer on one machine and Player vs Player on two machines.

This document is the brief for a Claude Code agent. Read all of it before writing code. Where it says "default", use the value given but keep it in a data file so it can be tuned without touching logic. Please also refer to the generic instructions in the CLAUDE.md document in this folder. Please pause and ask if there is a conflict between the two instructions, explaining the impact of each option for the application.

Author: Simon Rundell. Licence: CC BY-NC-SA 4.0 (see section 17).

---

## 1. Goals and non-goals

### Goals

1. Digitise the ritual of tabletop wargaming: ground measured in inches, a measuring tool you can use at any time, formed units on bases, facing and arcs, dice rolled and shown with their modifiers, a strict phase sequence. Assistance and hints for new players should be available in sidebars or popups to guide gameplay until hints are disabled in settings.
2. Show the battlefield as a top-down 2D map. Units are squares or rectangles whose footprint depends on formation, with a nation colour, a type icon and a text label (name and strength).
3. Show elevation with contour lines. Show woods, brush, buildings, fields, streams and roads schematically.
4. Calculate for the player: movement cost over terrain, range and arc to a target, line of sight over hills and woods, combined ("group") fire from several units, cannon fire by range band, charges, melee and morale.
5. Support three ways to play:
   - Player vs Computer on one machine, fully playable without a server.
   - Player vs Player on two machines through the PHP API (turn-based, polling).
   - Hot-seat (two humans, one machine). This comes almost free once the engine exists.
6. Show the working. Every roll displays the dice, the target number, each modifier and the result. A player should be able to check the maths the way they would at a real table.

### Non-goals (first build)

- No scenario or map editor. Scenarios are authored as JSON by hand.
- No fog of war. Tabletop games are open information, so both sides see everything.
- No real-time play, no WebSockets, no 3D, no sound requirement.
- No historical-accuracy claims for individual battles. Scenarios are fictional or loosely inspired.

These may be considered for later phases.

---

## 2. Decisions already made (do not re-ask)

| Topic | Decision |
|---|---|
| Rules | An original simplified rule set in the Black Powder / Napoleon's Battles tradition. Do not copy wording, tables or numbers from any published rulebook. |
| Turn model | Alternating "I go, you go". The active player runs the whole phase sequence, then the opponent does. |
| PvP sync | Turn-based, Axios polling against the PHP API. Server is the referee for ordering and dice seeds. Must work on Hostinger or Dreamhost shared hosting. |
| Computer opponent | Rule-based AI in client-side JavaScript, using the same engine module as the human player. |
| First build scope | Playable scenarios with the core rules, accounts and lobby, and an order of battle (ORBAT) library by nation. |
| Nations | France, Britain, Prussia, Austria, Russia. |

---

## 3. Technology stack and project conventions

Full stack: React + Vite + JavaScript + Axios + PHP + MySQL. Not TypeScript.

### Layout

- React app lives in the project root, matching the template from `npm create vite@latest` (choose React, JavaScript).
- PHP backend lives in `/api`.
- Runtime configuration is read from `.config.json` (see section 14). Never commit a real one. Commit `.config.example.json`.

### Rules for the agent

1. **After scaffolding the React project, run `npx -y react-doctor@latest install`** to add the react-doctor skill. Permission is pre-approved. Follow its guidance for the rest of the build.
2. **Single CSS file.** All styling goes in `src/index.css`. No component CSS files, no CSS modules, no inline `style` attributes unless there is no alternative (a dynamic value that cannot be a class or a CSS custom property set via `setProperty`). Canvas drawing code is exempt because canvas has no CSS.
3. **Documentation.** Every function, hook, component and module gets JSDoc. Every PHP file, class and function gets PHPDoc. Explain intent, not just types.
4. **Axios** is the only HTTP client. One configured instance in `src/api/client.js`. The React app never talks to MySQL directly. It calls PHP endpoints, which query MySQL.
5. **CORS.** Every PHP endpoint starts with `require_once __DIR__ . '/cors.php';` (adjust the relative path for subfolders), then `db.php`. Never write CORS headers inline. See section 14 for the exact behaviour of `cors.php`.
6. **Fonts.** See CLAUDE.md. Web CDN fonts are permitted. The combat log and any code or monospaced panel in Courier New.
7. **Writing style** in UI copy, comments and docs: plain, human sentences of mixed length. No em dashes. No stock phrases that sound machine-written.
8. **Local development.** Laragon serves PHP and MySQL through Apache on `http://localhost:80`. Vite serves only the React front end on its own port. No Vite proxy. If port 5173 is already in use, a dev server is already running: use it for testing and do not kill it or start another.
9. **Testing policy.** Run smoke tests only (section 16). The project owner runs everything else. You may suggest automated tests for the engine, but do not spend large amounts of effort or tokens on end-to-end suites. Ask before adding a test framework.
10. **Questions.** The owner allows up to 5 clarifying questions at the start and up to 5 more mid-task. Batch them. The owner grants permission for agent access to files and commands needed for the work.

### Suggested dependencies

Keep the list short: `react`, `react-dom`, `react-router-dom`, `axios`. For geometry and noise use hand-written helpers in `src/engine/geometry.js` rather than pulling libraries. Any extra dependency needs a one-line justification in the README.

---

## 4. Architecture overview

```
 React UI (pages, panels)  <-->  Game store (reducer)  <-->  ENGINE (pure JS, no DOM, no React)
        |                              |                          ^
   Canvas renderer              AI "Marshal" (client)             |
        |                              |                          |
        +------------- Axios ----------+------------------- same engine used by all
                         |
                    PHP REST API  <-->  MySQL
                    (referee: order, dice seeds, accounts, storage)
```

### The central rule

**The engine is a pure, deterministic JavaScript module** in `src/engine/`. It imports nothing from React, the DOM, Axios or the canvas. Given a state, an action and a random seed, it returns a new state and a list of events. Everything else (UI, AI, networking, replay) is built around that.

This one decision gives you:

- PvC with no server, because the browser runs the engine and the AI.
- PvP where both machines run the same engine on the same action log and reach the same state.
- Replays for free, because a game is its initial scenario plus an ordered list of actions with their seeds.
- Testable rules, because there is no hidden global state.

### Engine surface

```js
createGame(scenarioDef, orbat, options)      // -> GameState
validateAction(state, action)                 // -> { ok: boolean, errors: string[] }
applyAction(state, action, seed)              // -> { state, events }
legalActions(state, side)                     // -> Action[] (used by AI and UI hints)
diceFor(seed, label)                          // seeded RNG stream (see section 12)
stateHash(state)                              // stable hash for desync checks
```

State is plain JSON-serialisable data. `applyAction` must not mutate its input. Use structured cloning or a small immutable-update helper. Do not store functions, class instances, `Map` or `Set` in state.

---

## 5. Table, scale and measurement

- **Table size** default 72 x 48 inches (6 ft x 4 ft). Scenarios may set their own size. All engine coordinates are in **inches**, origin top-left, x to the right, y downward. Angles are in radians, 0 pointing along +x (east), increasing clockwise because y points down.
- **Ground scale** default 1 inch = 25 yards. Show both inches and yards in the measuring tool. Keep the scale in `rules.json` so it can change.
- **Vertical scale.** Elevations are stored in metres. For line of sight, convert horizontal inches to metres (1 inch = 22.86 m at the default scale).
- **Grid.** An optional 1 inch grid overlay, with heavier lines every 6 inches. Off by default, toggle with `G`.

### Measuring tool

Tabletop players measure whenever they like. Provide a Measure tool (key `M`) that is always available, in any phase, for either player, and never counts as an action:

- Click and drag to draw a line. Show length in inches and yards.
- Snap start to the nearest unit's reference point if within 0.5 inch: **front-centre of the unit footprint** for shooting and charging, **centre** otherwise. Offer a modifier key (hold `Alt`) to disable snapping.
- While measuring from a unit, colour the line by range band for that unit's weapon (section 9) and name the band: "Close", "Effective", "Long", "Out of range".
- Multiple pinned measurements can be kept and cleared with `Esc`.

---

## 6. Map and terrain

### 6.1 Terrain data model

A scenario's `map` object:

```json
{
  "widthIn": 72,
  "heightIn": 48,
  "contourIntervalM": 5,
  "hills": [
    { "x": 40, "y": 20, "rx": 12, "ry": 8, "rotation": 0.4, "heightM": 30 }
  ],
  "baseElevationM": 100,
  "features": [
    { "type": "woods",    "polygon": [[10,10],[18,9],[20,16],[11,18]] },
    { "type": "brush",    "polygon": [[...]] },
    { "type": "field",    "polygon": [[...]] },
    { "type": "marsh",    "polygon": [[...]] },
    { "type": "building", "polygon": [[30,30],[33,30],[33,32],[30,32]], "name": "La Haye Farm" },
    { "type": "road",     "polyline": [[0,25],[30,26],[72,24]], "widthIn": 1.0 },
    { "type": "stream",   "polyline": [[...]], "widthIn": 0.6, "fords": [[22.1,14.3]] },
    { "type": "bridge",   "polyline": [[...]], "widthIn": 1.0 }
  ]
}
```

Elevation is the sum of smooth Gaussian-style bumps (the `hills`) over `baseElevationM`. This is easy to author by hand and produces natural contours. On load, rasterise the height field into a `Float32Array` at 0.5 inch resolution and keep it for movement, line of sight and contour extraction.

### 6.2 Terrain effects (defaults, in `rules.json`)

| Terrain | Infantry | Cavalry | Artillery | Cover | Blocks LoS |
|---|---|---|---|---|---|
| Open / field | normal | normal | normal | none | no |
| Brush | x0.5 move | x0.5 | cannot enter (unlimbered path only on road) | light (-1 to be hit) | no (adds 1.5 m height) |
| Woods | x0.5 move, no Line formation | cannot enter | cannot enter | heavy (-1 to be hit, plus fire halved by half the shooters' dice) | yes, 12 m high; can see 2 inches into the edge |
| Building | one unit per building, Skirmish or Column only | cannot enter | cannot enter | heavy | yes, 8 m |
| Marsh | x0.5 | x0.5 | cannot enter | none | no |
| Stream | cross only at ford, bridge, or pay 3 inches of movement (infantry only) | ford or bridge only | bridge or ford only | none | no |
| Road | march column x1.5 move | x1.25 | limbered x1.5 | none | no |
| Slope | each contour line crossed uphill costs 0.5 inch; downhill free | 1 inch | 1 inch (limbered) | none | via height |

Hills do not give a hit bonus by themselves. Their value is line of sight, and the rule that a unit on higher ground is hit at -1 only if the shooter is below it **and** the crest line hides part of it (use the LoS function with a "target partially hidden" flag).

### 6.3 Contour lines

Extract contours with **marching squares** over the height raster at every `contourIntervalM`. Smooth the resulting polylines lightly (Chaikin, 1 to 2 iterations). Draw index contours (every 5th line) heavier and label them with their elevation in metres along the line. Contours are computed once per scenario load and cached in an offscreen canvas.

### 6.4 Schematic symbols

Draw every symbol procedurally. No bitmap art and no copyrighted assets.

- Woods: pale green fill, scattered small circle "tree crowns" placed by a seeded jitter so they do not shimmer on redraw.
- Brush: stippled yellow-green hatch.
- Field: very pale tint with faint furrow lines.
- Marsh: blue-green with short horizontal dashes.
- Building: dark rectangle with diagonal hatch, name label in small text.
- Road: tan band with a darker edge. Bridge: road band with cross ticks over a stream.
- Stream: blue band, ford shown as short bars across it.

---

## 7. Units, formations and the ORBAT

### 7.1 Unit model

```js
{
  id: "fr-18e-1",
  templateCode: "FR_LINE_INF",
  name: "2/18e Ligne",
  side: "A",                     // "A" or "B"
  nation: "FR",
  type: "infantry",              // infantry | cavalry | artillery | leader
  subtype: "line",               // line | light | guard | hussar | dragoon | cuirassier | lancer | foot | horse | howitzer
  quality: "trained",            // raw | trained | veteran | elite
  men: 540,                      // current strength (guns for artillery)
  maxMen: 600,
  formation: "line",
  x: 22.5, y: 31.0, facing: 0.0, // centre point, radians
  status: { cohesion: "steady",  // steady | shaken | routing | destroyed
            disordered: false, limbered: false },
  flags: { moved: false, fired: false, charged: false, rallied: false },
  parentId: "fr-brig-1",         // leader that commands it
  casualtiesThisPhase: 0
}
```

### 7.2 Formations and footprints

A unit's footprint is an oriented rectangle: `width` across the front, `depth` front to back. **Draw the front edge with a thicker line** and add a small facing chevron so facing is obvious.

Defaults for a full-strength 600-man infantry battalion (scale width with the square root of `men/maxMen` so weakened units shrink a little):

| Formation | Width x depth (in) | Move (in) | Notes |
|---|---|---|---|
| Line | 7.5 x 1.0 | 6 | Best firepower. Vulnerable to cavalry. 120 degree fire arc. |
| Attack column | 2.5 x 3.5 | 8 | Strong in melee, poor firepower, vulnerable to artillery. 60 degree fire arc. |
| Square | 3.5 x 3.5 | 3 | No flanks. Fire arc 360 degrees at half dice. Very strong vs cavalry, very weak vs artillery. |
| Skirmish (extended) | 7.5 x 0.75, drawn dashed | 8 | Light infantry. Fire arc 180 degrees. Hard to hit. Easily ridden down. |
| March column | 1.5 x 7.5 | 8 (12 on road) | Cannot fire. Charged in this formation counts as disordered and loses melee ties. |

Cavalry: line (8.0 x 1.2), column (2.5 x 4.0), dispersed not modelled. Artillery: **unlimbered** (footprint 2.0 x 1.2 for a battery, guns drawn as small dots) and **limbered** (1.2 x 3.0). Leaders: a small circle with a command radius ring (default 12 inches for a brigade commander, 24 for a division commander).

Changing formation costs half the unit's movement allowance and must be done at the start of its move. A unit that changes formation cannot charge that turn.

### 7.3 Unit rendering

Every unit block shows:

- Rotated rectangle filled with the **nation colour**: France blue, Britain red, Prussia dark slate, Austria light grey-white, Russia green. Add a secondary distinguishing pattern or edge treatment per nation so colour-blind players can still tell sides apart.
- **Type icon** centred (drawn with canvas paths): infantry = two crossed diagonals; cavalry = single diagonal slash; artillery = filled circle (a small dot for each gun if zoomed in); leader = pennant shape.
- **Text:** unit name above or inside depending on zoom, and men count beneath ("540"). Labels stay upright (do not rotate with the unit) and scale with zoom between a minimum and maximum size.
- **Status badges:** small coloured pips or letters at the corner: S shaken, R routing, D disordered, F fired, M moved, L limbered. Show a legend.
- **Selection highlight**, and a faint **ghost** of the start position and the path while a move is being previewed.

The renderer must handle 100+ units at 60 fps on a mid-range laptop. See section 11.

### 7.4 ORBAT library

Store unit templates in `src/data/orbat.json` (loaded into MySQL by the seed script too, section 13). A template:

```json
{
  "code": "FR_LINE_INF",
  "nation": "FR",
  "name": "French Line Infantry Battalion",
  "type": "infantry",
  "subtype": "line",
  "maxMen": 600,
  "quality": "trained",
  "weapons": ["musket"],
  "formations": ["line", "column", "square", "skirmish", "march"],
  "move": { "line": 6, "column": 8, "square": 3, "skirmish": 8, "march": 8 },
  "notes": "Standard battalion, six companies."
}
```

Seed at least, per nation: line infantry, light infantry, one elite or guard infantry, light cavalry, heavy cavalry (or dragoons), foot artillery battery, and horse artillery. That is about 35 templates. Use period-appropriate names. Values may be broadly similar between nations at first, with a few characteristic differences (for example British line gets +1 on the first volley at Effective range, Prussian landwehr is `raw`, Russian grenadiers are tough but slow). Document each such difference in the template `notes`.

---

## 8. Turn structure

A **game turn** is two **player turns** (side A then side B), or in the reverse order if the scenario says so. The scenario sets a turn limit.

Each player turn runs these phases in order. The engine tracks `state.turn`, `state.activeSide` and `state.phase`.

1. **Rally.** The active player's shaken and routing units attempt to recover (section 10.4).
2. **Command.** Roll initiative for units outside a leader's command radius (section 8.1). Units that fail may only hold position and fire.
3. **Charge.** Declare charges, resolve defensive fire from the target, check the charger's nerve, then move chargers into contact (section 10.2).
4. **Movement.** Move the remaining units, change formation, limber and unlimber.
5. **Fire.** Artillery and small-arms fire, one fire "group" at a time (section 9). Units that moved at more than half speed in a Line fire at reduced dice (see `rules.json`).
6. **Melee.** Resolve all contacts made in the Charge phase (section 10.3).
7. **Morale.** Resolve morale tests queued during the turn (section 10.4).
8. **End.** Clear per-turn flags, check victory conditions, pass play to the other side. After side B's End phase the turn counter increases.

The UI shows a **phase tracker** across the top. The active player presses **End Phase** to advance. The engine refuses actions that do not belong to the current phase.

### 8.1 Command

Every unit has a `parentId` pointing to a leader. A unit within the leader's command radius acts freely. A unit outside it rolls 1d6 and needs 4 or more to act normally that turn (+1 for veteran and elite, -1 for raw). Failure means it cannot move toward the enemy. It may fire and may retreat. Leaders themselves do not roll.

---

## 9. Fire: range, arcs, line of sight, group fire

### 9.1 Weapons and range bands

Defaults, all in inches, kept in `rules.json`:

| Weapon | Close | Effective | Long | Dice | Casualty per hit |
|---|---|---|---|---|---|
| Smoothbore musket | 0 to 4 | 4 to 8 | none | 1 per 100 men | 10 men |
| Rifle / light infantry carbine | 0 to 5 | 5 to 12 | none | 1 per 100 men | 8 men |
| Cavalry carbine | 0 to 3 | none | none | 1 per 100 men | 6 men |
| Foot 6-pdr roundshot | 0 to 12 | 12 to 24 | 24 to 30 | 1 per gun | 15 men |
| Heavy 12-pdr roundshot | 0 to 14 | 14 to 28 | 28 to 36 | 1 per gun | 15 men |
| Canister (any gun) | 0 to 6 | none | none | 2 per gun | 20 men |
| Howitzer shell | 0 to 10 | 10 to 20 | 20 to 24 | 1 per gun | 10 men, ignores light cover |

Hit number on 1d6 (defaults): Close 4+, Effective 5+, Long 6+. Each hit removes the "casualty per hit" figure from the target's men (cannons also cost a man-sized fraction of crew for gun losses, tracked as guns lost every 25% of crew lost, rounded).

Modifiers to the hit roll (cumulative, a natural 6 always hits, a natural 1 always misses):

- Target in light cover: -1. Heavy cover: -1, and halve the shooter's dice.
- Target in Skirmish formation: -1.
- Target in Column, Square or March column: +1 for artillery. Square also +1 for infantry fire at Close.
- Shooter disordered, shaken or has moved at more than half speed: halve dice (rounded up).
- Target hit in the flank or rear arc: +1.
- Shooter first volley and `veteran` or `elite`: +1 once.

### 9.2 Distance and arc rules

- Range is measured from the **front-centre of the shooter's footprint** to the **nearest point of the target's footprint**. Implement as point-to-convex-polygon distance.
- The target is eligible if any part of its footprint is inside the shooter's **fire arc** (section 7.2) and in range.
- Fire can be declared at only one target per unit per turn. A unit that fires cannot also charge.
- A unit may not fire through another unit of its own side that blocks the gap, unless it is artillery firing at Effective or Long range (over heads) or either unit is skirmishing. Keep this rule simple and visible: display "blocked by friendly unit" with the blocker highlighted.

### 9.3 Line of sight

Implement `hasLineOfSight(state, fromPoint, toUnit)`:

1. Sample the line at 0.25 inch steps.
2. Eye height is ground elevation plus 2.5 m at the shooter (artillery: 2.0 m). The target top is ground elevation plus 2.0 m (cavalry 2.5 m).
3. At each sample compute the line's height by linear interpolation between those two heights. The sample blocks if `groundHeight + obstacleHeight > lineHeight`, where `obstacleHeight` is 12 m for woods, 8 m for buildings, 0 for open ground, and ignoring the footprints that contain the shooter or target (but allow only 2 inches of penetration into woods).
4. Return `{ visible, partial, blockedAt }`. `partial` is true when only the target's lower part is hidden by a crest, which feeds the -1 modifier in section 6.2.

The UI has an **LoS tool** (key `L`): click a unit and hover another to see a green or red line with the blocking point marked. Also show a toggle to shade, on the whole map, the area a selected unit can see.

### 9.4 Group fire

This is a core feature. Several friendly units can combine fire onto a single target in one resolution.

1. In the Fire phase the player **selects a target** and then adds shooters. The UI lists every friendly unit that is eligible (in range, in arc, with LoS, not already fired) and shows each one's range band and dice.
2. The engine builds a **fire group**: `{ targetId, shooters: [unitId, ...] }`.
3. Each shooter rolls its own dice at the hit number for its own range band, with its own modifiers.
4. All hits are summed, then applied to the target as one casualty total, with the per-hit casualty value of the weapon that scored each hit.
5. The resolution panel lists each shooter's dice, hits and casualties, then the group total and the result for the target (casualties, morale test queued, destroyed).
6. **Grand battery bonus.** If three or more artillery batteries in the group are within 3 inches of each other and all fire roundshot at the same target, add +1 to every battery's hit roll at Effective range only. Keep this in `rules.json`.

Group fire is chosen when declaring a volley. The engine action is `FIRE { shooters: [...], targetId }`, and a single unit firing alone is a group of one.

---

## 10. Movement, charges, melee, morale

### 10.1 Movement

- The player drags a **path** for a unit on the canvas (series of waypoints). The preview shows cost used and remaining, colours each segment (white, yellow for slowed, red for impassable), and shows the **ending footprint** at the correct rotation.
- Cost = path length x terrain multiplier (section 6.2) + slope cost + pivot cost. Pivot cost is 1 inch per 45 degrees for Line, 0.5 inch for others. Sample terrain at 0.25 inch steps.
- The footprint at every 0.5 inch step along the path must not overlap enemy units, impassable terrain, or friendly units (skirmishers may pass through friendly formed units).
- Units may not end within 1 inch of an enemy unit unless charging.
- Movement is **previewed locally** and **committed** with an Accept button. Until committed, the player can drag again or cancel. In PvP, only the committed action is sent.

### 10.2 Charges

1. The charger declares a target within charge range: infantry 6 inches, cavalry 12 inches, measured front-centre to nearest point of the target, over legal ground.
2. **Defensive fire.** The target may fire at the charger at Close range (artillery uses canister) before contact, if it has not already fired this turn. Resolve it as normal fire.
3. If defensive fire causes a morale test on the charger, make it now. A failed test stops the charge: the charger halts at half distance, disordered.
4. Otherwise move the charger into contact, front edge to the target's nearest edge, aligned to the target's face.
5. Cavalry charging formed Line or Column infantry that did not form Square: +1 melee die per 100 men. Infantry in Square: cavalry take a morale test with -1 before contact.
6. Infantry cannot be forced into Square instantly: a unit may form Square as a **reaction** to a cavalry charge if it passes a 4+ roll (quality modifiers apply). Failing leaves it in its current formation.

### 10.3 Melee

Each side rolls 1d6 per 100 men (cavalry 1 per 80), cap 8 dice, hits on 4+. Modifiers: flank attack +1, rear attack +2 (apply to hit rolls), column versus line +1 for the column on the first round, attacker uphill +1, defender in heavy cover or buildings -1 for the attacker, disordered -1.

Compare hits. The side with fewer hits **loses** and must retreat 1d6 inches, disordered. Equal hits: both stay locked and fight again next Melee phase. Each side loses men equal to the hits scored against it x 10. The loser takes a morale test with -1 per hit by which it lost. The winner may pursue (cavalry only) up to 3 inches.

### 10.4 Morale

A unit queues a **morale test** when:

- It loses 8 percent or more of its men in one phase from fire.
- It loses a melee.
- It is hit in the flank or rear by fire or charge.
- A friendly unit within 4 inches routs.

Roll 1d6 and add: elite +2, veteran +1, trained 0, raw -1; leader within command radius +1; disordered -1; casualties this phase more than 15 percent, -1. Need **4 or more** to pass. A roll of 2 or 3 (after modifiers) makes the unit **Shaken** (disordered, cannot charge or advance toward the enemy). A roll of 1 or less makes it **Routing**: it moves away from the nearest enemy at full speed each Movement phase until it recovers or leaves the table (destroyed). A second failure while shaken becomes a rout.

Rally (phase 1): a shaken or routing unit rolls with the same modifiers. Pass: shaken becomes steady, routing becomes shaken. Units within 12 inches of a leader may add +1.

### 10.5 Victory

Scenarios list **objectives** (map points with a point value) and, optionally, an army breaking point. Default scoring: 3 points per held objective at the end, 1 point per enemy battalion or battery destroyed or routing at the end, and an army whose units destroyed or routing exceed 50 percent of starting units loses at once. The engine returns a `victory` object from `checkVictory(state)`, and the UI shows a result screen.

---

## 11. Frontend design

### 11.1 Project structure

```
/ (project root)
  index.html
  package.json
  vite.config.js
  .env.example                 # VITE_API_BASE only
  .config.example.json         # PHP settings (see section 14)
  .htaccess
  README.md
  LICENSE.md
  DESIGN.md
  public/
  src/
    main.jsx
    App.jsx
    index.css                  # the one and only stylesheet
    api/
      client.js                # axios instance, bearer token interceptor
      auth.js  games.js  scenarios.js  orbat.js
    engine/
      index.js                 # public surface
      geometry.js              # rect polygons, SAT, distance, point-in-poly
      terrain.js               # height raster, terrain queries, contours
      los.js
      movement.js
      fire.js
      melee.js
      morale.js
      turn.js                  # phase machine
      victory.js
      rng.js                   # seeded PRNG
      hash.js                  # stable state hash
      rules.js                 # loads rules.json
    ai/
      marshal.js               # AI driver
      evaluators.js            # scoring heuristics
    render/
      Renderer.js              # canvas drawing, layers, camera
      terrainLayer.js          # offscreen cached layer
      unitLayer.js  overlayLayer.js  symbols.js  camera.js  hitTest.js
    components/
      Battlefield.jsx          # canvas host component
      PhaseTracker.jsx  UnitCard.jsx  OrbatTree.jsx
      FirePanel.jsx  DicePanel.jsx  CombatLog.jsx
      MeasureToolbar.jsx  Legend.jsx  Toast.jsx
    pages/
      LoginPage.jsx  RegisterPage.jsx  LobbyPage.jsx
      NewGamePage.jsx  GamePage.jsx  ReplayPage.jsx  HelpPage.jsx
    hooks/
      useGame.js  useCamera.js  usePolling.js  useAuth.js
    data/
      rules.json  orbat.json  scenarios/*.json
  api/
    ... (section 13)
```

### 11.2 Rendering

Use one `<canvas>` with the 2D context. Do not use an SVG DOM for the board: 100+ units plus terrain symbols would be slow.

**Layers**, drawn in this order:

1. Ground tint and field patches (cached).
2. Hill shading (very light, optional, cached).
3. Contour lines and elevation labels (cached).
4. Terrain features: streams, roads, marsh, brush, woods, buildings (cached).
5. Grid (optional).
6. Overlays below units: range rings, fire arcs, command radii, LoS shading.
7. Units, drawn back to front by y.
8. Overlays above units: move paths and ghosts, measure lines, selection, hover highlights.
9. Dice and event animations (short, skippable).

Layers 1 to 4 are rendered into an offscreen canvas at the current zoom, and re-rendered only when zoom settles or the scenario changes. During pan, blit the cached bitmap with a translation.

**Camera:** pan with middle mouse or space-drag, zoom with the wheel around the cursor, two-finger pinch on touch. Clamp zoom between fitting the whole table and showing roughly 12 inches across. Provide a minimap in a corner.

**Hit testing:** transform the pointer to world coordinates through the inverse camera matrix, then test point-in-oriented-rectangle against units top-down. Use a spatial grid (4 inch cells) to avoid testing every unit.

**Redraw loop:** use `requestAnimationFrame` with a dirty flag. Redraw only when the camera, selection, preview or state changed.

**React boundary:** React owns the panels and routing. The renderer is an imperative class held in a ref, updated by an effect when state changes. Do not re-render React on every pointer move.

### 11.3 Interaction

- Left click selects. Left drag on a selected unit in Movement phase draws a path. Handles on a selected unit's corners rotate it (shown as small circles).
- Context actions appear in the **Action bar** at the bottom and depend on phase: Change formation, Limber or Unlimber, Declare charge, Fire at..., Rally, End Phase.
- **Fire flow:** choose "Fire", click the target, the panel lists eligible shooters with checkboxes and a preview ("6 dice at 4+, expected 3 hits"), press Resolve. The dice panel animates the dice and shows the working. Results append to the combat log.
- **Undo** exists only for uncommitted previews. Committed actions are final, as at a real table.
- **Keyboard:** `M` measure, `L` line of sight, `G` grid, `C` contours, `R` range rings for the selected unit, `Tab` cycle your units, `Space` end phase (with confirm), `Esc` cancel.
- The right panel shows a **UnitCard** for the selected unit: name, nation, quality, men, formation, status, current weapon ranges, and the notes from its template.
- The left panel shows the **OrbatTree**, grouped by leader, and clicking a unit centres the camera on it.
- The **CombatLog** uses Courier New, newest at the bottom, with each entry expandable to show the dice working.

### 11.4 Accessibility

- All information carried by colour is also carried by text, shape or pattern.
- All controls reachable by keyboard.
- Respect `prefers-reduced-motion`: replace dice animation with an instant result.
- Minimum label size on the map (10 px at default zoom).

---

## 12. Computer opponent ("Marshal")

Lives in `src/ai/`. It runs in the browser and uses only the public engine surface. It must never access state it would not see as a player (there is no hidden information in this game, so this is about structure rather than fairness).

### 12.1 Driver

On the AI's player turn, loop through the phases. For each phase:

1. Call `legalActions(state, side)` filtered to the phase.
2. Score candidates with evaluators.
3. Apply the best action through the same `validateAction` and `applyAction` path the human uses, with a locally generated seed.
4. Repeat until no action scores above a threshold, then issue `END_PHASE`.

Insert a short delay (300 to 600 ms) between actions and play the same animations so the human can follow. Offer a "fast AI" setting.

### 12.2 Evaluators (heuristics)

Keep them readable and separately tunable:

- **Objective pull:** move toward and hold objectives, weighted by points.
- **Fire value:** expected casualties inflicted minus expected exposure to return fire. Prefer targets in column or square for artillery.
- **Terrain:** prefer cover and high ground for defence, avoid woods for cavalry and artillery.
- **Cohesion:** keep units within leader radius, withdraw shaken units, do not leave guns undefended.
- **Charge value:** charge only when expected melee advantage is clear (flank, rear, disordered target, cavalry against line in the open) and defensive fire risk is acceptable.
- **Formation choice:** square when cavalry could reach within one charge distance, column to advance, line to hold and fire.
- **Group fire:** pool every eligible shooter on the best target rather than splitting.

### 12.3 Difficulty

Three levels: **Recruit** (adds a random error to scores, ignores flanks, rarely forms square), **Veteran** (default), **Marshal** (plans two moves ahead with a simple one-ply look at the opponent's best reply, coordinates grand batteries). Difficulty sets the error term, a "caution" weight and the lookahead depth.

Long computation must not freeze the UI. Chunk it with `await new Promise(r => setTimeout(r))` between units, or move the AI to a Web Worker if profiling shows a need.

---

## 13. Backend: PHP and MySQL

### 13.1 Layout

```
/api
  cors.php                   # shared, included first in every endpoint
  db.php                     # PDO connection from .config.json
  bootstrap.php              # json input helpers, response helpers, error handler
  auth_helpers.php           # bearer token lookup, require_auth()
  auth/      register.php  login.php  logout.php  me.php
  scenarios/ list.php  get.php
  orbat/     list.php  get.php
  games/     create.php  join.php  list.php  get.php
             action.php  ack.php  poll.php  resign.php  snapshot.php
  tools/     seed.php        # CLI only: loads rules, ORBAT and scenarios into MySQL
  sql/       schema.sql
  .htaccess                  # deny dotfiles, disable listings
```

### 13.2 `cors.php` (exact behaviour required)

- If the request `Origin` header matches `http://localhost` or `http://127.0.0.1` on **any port**, echo that exact origin back in `Access-Control-Allow-Origin` and add `Vary: Origin`. Allow production origins from `.config.json` (`allowedOrigins`).
- Set `Content-Type: application/json; charset=utf-8`.
- Set `Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS`.
- Set `Access-Control-Allow-Headers: Authorization, Content-Type`.
- For an `OPTIONS` preflight, return HTTP 200 and `exit()`.

Every endpoint begins:

```php
require_once __DIR__ . '/../cors.php';   // always first
require_once __DIR__ . '/../db.php';
require_once __DIR__ . '/../bootstrap.php';
```

### 13.3 Authentication

- Accounts: username, email, password. Hash with `password_hash()` (default algorithm) and check with `password_verify()`.
- Login returns an opaque random token (`bin2hex(random_bytes(32))`). Store only its SHA-256 hash in `auth_tokens` with an expiry (default 30 days). The client sends `Authorization: Bearer <token>` on every request via an Axios interceptor. Keep the token in `localStorage`. No cookies, which keeps CORS simple across Vite ports.
- Apply a simple rate limit to login and register (per IP, via a small table).
- Every query uses PDO **prepared statements**. Validate and cap the size of all JSON bodies (default 64 KB).
- Only participants can read or write a game. Never return `seed_secret`.

### 13.4 Database schema

Charset `utf8mb4`, InnoDB. Types are indicative.

```sql
users            (id PK, username UNIQUE, email UNIQUE, password_hash, created_at, last_login_at)
auth_tokens      (id PK, user_id FK, token_hash CHAR(64) UNIQUE, expires_at, created_at)
login_attempts   (id PK, ip VARCHAR(45), attempted_at, INDEX(ip, attempted_at))

unit_templates   (id PK, code UNIQUE, nation CHAR(2), name, type, subtype, definition JSON)
scenarios        (id PK, slug UNIQUE, name, summary, difficulty, turn_limit, definition JSON, version INT, active TINYINT)

games            (id PK, scenario_id FK, mode ENUM('pvp','pvc','hotseat'),
                  status ENUM('waiting','active','finished','abandoned'),
                  invite_code CHAR(8) UNIQUE,
                  side_a_user FK NULL, side_b_user FK NULL, ai_difficulty VARCHAR(12) NULL,
                  seed_secret CHAR(64),         -- never sent to clients
                  last_seq INT DEFAULT 0, turn INT, active_side CHAR(1), phase VARCHAR(16),
                  winner CHAR(1) NULL, created_at, updated_at)

game_actions     (id PK, game_id FK, seq INT, side CHAR(1), type VARCHAR(24),
                  payload JSON, action_seed CHAR(64), result_hash CHAR(16) NULL,
                  created_at, UNIQUE(game_id, seq))

game_snapshots   (id PK, game_id FK, seq INT, state JSON, created_at, UNIQUE(game_id, seq))
```

The scenario definition (map, forces with positions and formations, objectives, victory rules, turn limit) is one JSON document so the engine can create initial state from it. Units in a scenario reference `templateCode` values.

### 13.5 Endpoints

All return JSON `{ ok: true, ... }` or `{ ok: false, error: "message" }` with an appropriate HTTP status. Methods in brackets.

| Endpoint | Purpose |
|---|---|
| `auth/register.php` [POST] | Create account, return token and user. |
| `auth/login.php` [POST] | Verify credentials, return token and user. |
| `auth/logout.php` [POST] | Delete the current token. |
| `auth/me.php` [GET] | Current user. |
| `scenarios/list.php` [GET] | Active scenarios (summary only). |
| `scenarios/get.php?id=` [GET] | Full scenario definition. |
| `orbat/list.php?nation=` [GET] | Unit templates, optionally filtered. |
| `games/create.php` [POST] | Create a game: `scenarioId`, `mode`, `side` ('A'/'B'), `aiDifficulty`. Returns the game and an invite code if PvP. |
| `games/join.php` [POST] | Join a waiting PvP game by `inviteCode`. Sets status to active. |
| `games/list.php` [GET] | My games (waiting, active, finished) plus open games to join. |
| `games/get.php?id=` [GET] | Game metadata, scenario id, latest snapshot, and actions after it. |
| `games/action.php` [POST] | Submit an action (section 13.6). |
| `games/ack.php` [POST] | Submitting client reports the `result_hash` after applying. |
| `games/poll.php?id=&since=` [GET] | Actions with `seq > since`. Holds the request up to 20 s if none (long poll), then returns an empty list. |
| `games/resign.php` [POST] | Resign. Sets winner and status. |
| `games/snapshot.php` [POST] | Store a state snapshot every 20 actions or at turn end (client-supplied, used only to speed resume). |

### 13.6 Action flow, ordering and dice

PvC games run entirely locally. Logged-in players may also save them: the client posts the same actions to the same endpoints with `mode = pvc`, and the server generates seeds as below. Guests can play PvC with no server.

PvP and saved games use the **server-seeded dice** scheme so neither player can influence or predict the dice:

1. Client sends `POST games/action.php` with `{ gameId, baseSeq, action }`. `baseSeq` is the last seq the client has applied.
2. In one transaction the server locks the game row (`SELECT ... FOR UPDATE`), checks: caller is a participant, caller's side is `active_side`, `baseSeq == last_seq` (else 409 with the missing actions), status is active, JSON size is sane, action `type` is allowed in the current `phase`.
3. The server computes `action_seed = hash_hmac('sha256', gameId . ':' . seq, seed_secret)`, inserts the action with `seq = last_seq + 1`, updates `last_seq`, `phase`, `turn`, `active_side` from the lightweight fields the client includes (`END_PHASE`, `END_TURN`), and returns `{ seq, seed }`.
4. The submitting client now runs `applyAction(state, action, seed)` and updates its state. It then calls `ack.php` with `{ seq, resultHash }`.
5. The opponent's poll receives `{ seq, action, seed, resultHash }`. It applies the action with the same seed and compares its own `stateHash` with `resultHash`. A mismatch shows a "Game out of sync" banner and offers a resync (reload from latest snapshot plus log, or from the start).

Because dice come only from the server-issued seed and the engine is deterministic, both machines compute identical dice. The submitting client cannot see the seed before the server has recorded the action.

**Trust model (state this in the README):** the server enforces turn order, phase order, sequence and dice. It does **not** re-run the rules, because the engine is JavaScript. An illegal action from a modified client would fail `validateAction` on the opponent's machine and flag a desync. That is acceptable for friendly play. If stricter refereeing is wanted later, port `validateAction` to PHP or run the engine under Node on the server (note this in a "Future work" section of the README).

### 13.7 Polling

`usePolling` polls `games/poll.php` every 3 seconds when it is the opponent's turn, with a 20 s long-poll if the host allows it, backing off to 10 s when the tab is hidden (`document.visibilitychange`) and to 30 s after five empty responses. It stops when the game finishes. A player may close the browser and return later: `games/get.php` plus the log restores the game exactly, so play-by-post works.

---

## 14. Configuration, `.htaccess` and deployment

### 14.1 `.config.json`

Read by PHP only, from the project root (one level above `/api`). Example `.config.example.json`:

```json
{
  "db": { "host": "127.0.0.1", "name": "eagle_table", "user": "developer", "pass": "f3oHCjb7", "charset": "utf8mb4" },
  "tokenDays": 30,
  "allowedOrigins": ["https://example.com"],
  "maxJsonBytes": 65536,
  "pollSecondsMax": 20
}
```

The React app never reads `.config.json`. It needs only the API base URL, supplied by `VITE_API_BASE` in `.env` (for example `http://localhost/eagle-table/api` under Laragon, `/api` in production). Commit `.env.example`, not `.env`.

### 14.2 Root `.htaccess`

Use exactly this base, then add the protection block shown beneath it:

```apache
RewriteEngine On

# Let real files/directories (including /api/*) resolve normally.
RewriteCond %{REQUEST_FILENAME} -f [OR]
RewriteCond %{REQUEST_FILENAME} -d
RewriteRule ^ - [L]

# Everything else falls back to index.html so React Router can handle
# client-side routes (e.g. a hard refresh).
RewriteRule ^ index.html [L]
```

Add, **above** the rewrite rules, a block that denies browser access to the config file and other dotfiles:

```apache
# Never expose configuration or dotfiles to the browser.
<FilesMatch "^\.(config\.json|env.*|git.*)$">
  Require all denied
</FilesMatch>
```

Add `/api/.htaccess` that denies dotfiles the same way, disables directory listing (`Options -Indexes`), and denies direct access to `bootstrap.php`, `db.php`, `auth_helpers.php` and `tools/` and `sql/` (these are included by endpoints, never requested). Verify with a smoke test that `GET /.config.json` returns 403 or 404.

On shared hosting, where possible place `.config.json` **outside** the web root and let `db.php` look there first, falling back to the project root.

### 14.3 Deployment (Hostinger or Dreamhost)

1. `npm run build`, upload `dist/` contents to the web root, and `/api` and `.htaccess` alongside them.
2. Create the database, import `api/sql/schema.sql`, upload `.config.json`.
3. Run `php api/tools/seed.php /path/to/src/data` once (SSH) to load ORBAT and scenarios. If SSH is unavailable, include a one-time token-protected `tools/seed-web.php` that is deleted after use. Document both routes.
4. Smoke test (section 16).

---

## 15. Scenarios and content for the first build

Write two scenarios as JSON in `src/data/scenarios/`:

1. **"The Farm Road"** (tutorial, about 15 to 20 turns of fighting in 8 turns). Small table (48 x 36). Each side has three infantry battalions, one cavalry regiment and one battery, plus leaders. One farm (building), a wood, a low ridge and one road. Two objectives. Designed to exercise movement, fire, a charge and a morale test within 30 minutes.
2. **"Ridge and Hamlet"** (standard). Full 72 x 48 table. About 6 to 8 infantry battalions, 2 to 3 cavalry regiments and 2 to 3 batteries per side, two brigade commanders and one divisional commander. A hamlet, two woods, brush patches, a stream with a bridge and a ford, a main ridge with contours at 5 m, a road, and four objectives. Turn limit 12.

Each scenario has: `name`, `summary`, `sideNames` (for example "French" and "Allied"), `nations` per side, `turnLimit`, `firstSide`, `map`, `forces` (units with `templateCode`, `name`, `x`, `y`, `facing`, `formation`, `parentId`), `objectives`, `victory`, and a short "Briefing" text for the lobby.

Optionally later: a **Quatre Bras style** scenario with real historical flavour. Not in the first build.

---

## 16. Build phases, acceptance and smoke tests

Work in order. At the end of each phase, run the smoke check, write what you did in the README, and stop to report so the project owner can test. Do not move on until the owner agrees.

### Phase 0: Scaffold
- `npm create vite@latest` (React, JavaScript), run `npx -y react-doctor@latest install`, set up folders, `src/index.css`, router, Axios client, `.env.example`, `.config.example.json`, `.htaccess`, README, LICENSE.md.
- Smoke: `npm run dev` serves a blank shell. If port 5173 is already in use, use the running instance.

### Phase 1: Geometry, terrain, renderer
- `geometry.js`, `terrain.js` (height raster, contours by marching squares), `Renderer.js` with pan, zoom, grid, contours, symbols for every terrain type, minimap. Load a static scenario map.
- Smoke: "The Farm Road" map renders, contours are labelled, pan and zoom work, grid toggles.

### Phase 2: Units, formations, tools
- Unit drawing with colour, icon, label, status pips; selection; footprint by formation; Measure tool with band colouring; LoS tool; range rings and arcs.
- Smoke: units appear with correct footprints, changing formation redraws the rectangle, Measure reports inches and yards, LoS is blocked by a wood and by the ridge.

### Phase 3: Engine rules and turn sequence
- Implement section 8, 9, 10 in the engine with `rules.json`. Movement preview and commit, formation change, limber, charges, group fire, melee, morale, rally, victory. Dice panel and combat log showing the working.
- Hot-seat mode working end to end. This proves the engine before any networking.
- Smoke: complete a short hot-seat game of the tutorial scenario through to a victory screen. A group fire of two units shows each unit's dice and the group total.
- Suggest (do not build without asking) a small set of deterministic Vitest tests for `fire.js`, `morale.js` and `los.js`.

### Phase 4: Computer opponent
- Implement `src/ai/` per section 12. PvC with Recruit, Veteran and Marshal.
- Smoke: AI completes a whole tutorial game as either side with no errors or stalls, and its moves are legal.

### Phase 5: Backend, accounts, PvP
- `schema.sql`, `cors.php`, `db.php`, bootstrap, auth endpoints, scenario and ORBAT endpoints, seed script, game endpoints with the seed scheme, polling, hash check, snapshots, resign.
- Smoke: register and log in two accounts in two browsers, create and join by invite code, play one full turn each, confirm both boards match and a hash mismatch banner appears if state is deliberately corrupted. `GET /.config.json` is denied.

### Phase 6: Lobby, replay, polish
- Lobby (open games, my games, create, join), game resume, replay page (step through the action log with a slider), help page that explains the rules and the phase tracker, error toasts, loading states, keyboard shortcuts, accessibility pass, README with CC licence precis.
- Smoke: leave a PvP game mid-turn, return later from another browser and resume. Replay a finished game from start to end and reach the same result.

### Phase 7: Documentation and deployment notes
- README covering setup under Laragon, build and deploy to Hostinger or Dreamhost, rules summary, trust model, future work, licence.

---

## 17. Licence

Release the software and documentation under **Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International (CC BY-NC-SA 4.0)**.

Add this precis to `README.md` and `LICENSE.md`, with the links:

> You are free to **share** (copy and redistribute in any medium or format) and **adapt** (remix, transform and build on the material) under these terms. You must give **appropriate credit**, link to the licence and indicate whether changes were made. You may not use the material for **commercial purposes**. If you remix, transform or build on it, you must distribute your contributions under the **same licence**. You may not add legal terms or technical measures that restrict others from doing anything the licence allows.
>
> Human-readable summary: https://creativecommons.org/licenses/by-nc-sa/4.0/
> Full legal code: https://creativecommons.org/licenses/by-nc-sa/4.0/legalcode

Creative Commons recommends against using these licences for software in general, so add one line in the README noting that the owner has chosen this licence deliberately for this project.

---

## 18. Defaults the owner can overturn

These were assumed to keep the design moving. Raise them only if one blocks you.

- Project folder and API path use the slug `eagle-table`. The working title may change.
- Numeric rule values in sections 7 to 10 are starting points. Expect the owner to tune `rules.json` after playtesting.
- Order of battle statistics are generic and broadly period-flavoured, not drawn from any specific source.
- Units do not block line of sight (only terrain does). This keeps measurement predictable.
- Scale is 1 inch = 25 yards and the table is 6 ft x 4 ft.
