# Eagle Table

A digital Napoleonic tabletop wargame. See [DESIGN.md](DESIGN.md) for the
full design brief and [CLAUDE.md](CLAUDE.md) for the project's coding
conventions. This README is updated at the end of every build phase.

## Status

**Phase 0: Scaffold — done.** Nothing playable yet. The React shell boots,
routing is wired, the Axios client exists, and the config files needed for
local development and deployment are in place.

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
- [ ] Phase 1: Geometry, terrain, renderer
- [ ] Phase 2: Units, formations, tools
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
