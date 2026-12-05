# Development

## Requirements

- Node.js 18+.
- Google Chrome or Microsoft Edge, for the automated tests. Set `CHROME=/path/to/browser` if it is not in a standard location.

## Setup

```bash
git clone https://github.com/diasfahmi/panic-delivery.git
cd panic-delivery
npm install
cp .env.example .env     # optional: fill in to enable the online features locally
npm run dev              # http://localhost:5173
```

Without a `.env` the game builds in **offline mode**: everything works except the nickname, leaderboard and online stats.

## Project layout

```
index.html            Page, HUD and screen markup (script load order matters)
css/style.css         HUD, menus, leaderboard styling
js/config.js          Backend config placeholder (empty = offline). Overwritten in dist/ by the build
js/util.js            Math helpers, colors, keyboard input
js/tuning.js          PD.TUNE: every gameplay number (dash, near miss, combo, chaos, package types, NPCs)
js/settings.js        Player settings (screen shake level), saved in localStorage
js/backend.js         Supabase client (plain fetch): anonymous login, nickname, score upload, offline queue
js/audio.js           Synthesized sound effects (WebAudio)
js/map.js             Town generation, pre-rendered map, tile collision
js/fx.js              Particles, floating text, screen shake
js/entities.js        Courier, packages, pedestrians, cars, obstacles
js/chaos.js           Chaos events (banana, angry customer, wind, traffic)
js/ui.js              DOM HUD, screens, leaderboard UI
js/game.js            Game rules, scoring, camera, rendering
js/main.js            Boot and main loop
scripts/build.mjs     Copies the game to dist/ and writes dist/js/config.js from env vars
scripts/serve.mjs     Tiny static server: node scripts/serve.mjs <dir> <port>
supabase/migrations/  Database schema (SQL), applied in filename order
supabase/rollback/    Manual, destructive undo scripts. Never run automatically
tests/                Headless browser tests (see below)
docs/                 This documentation
```

The game uses classic `<script>` tags and a global `PD` namespace, with no ES modules, so it still runs from `file://`.
A new JS file must be added to `index.html` in the right order.

### Tuning

Gameplay balance lives in [js/tuning.js](../js/tuning.js) (`PD.TUNE`); level size and time are in `LEVEL` at the top of `js/game.js`.
Change numbers there, not inline in the logic.

**If you change the score formula**, check the plausibility rules in `submit_run`, which live in the Supabase migration. Otherwise real scores may be rejected. See [SUPABASE.md](SUPABASE.md).

## Tests

```bash
npm test             # all tests/*.test.js, about 3 to 5 minutes
node tests/skill.test.js           # a single file
URL=http://localhost:5188/ node tests/smoke.test.js   # smoke test against a served build
SHOTS=./shots node tests/smoke.test.js                # also save screenshots
npm run test:live    # LIVE Supabase security test (creates 2 "TestBot" users, see SUPABASE.md)
```

| File | Covers |
| --- | --- |
| `smoke.test.js` | Movement, pickup, delivery, damage, NPCs, cars, pause, timeout, win, restart, no console errors |
| `skill.test.js` | Dash cooldown, input buffer, near misses, combos, clean-dash bonus |
| `chaos.test.js` | The four chaos events, NPC personalities and states, angry customers |
| `variety.test.js` | Package types, their handling and bonuses, screen-shake setting |
| `online.test.js` | Backend client against a **mock** Supabase: offline queue, retries, leaderboard states, XSS safety |
| `live/supabase.live.js` | The **real** database rules (RLS, validation, rate limit) through the public API. Run on purpose only |

Tests drive the real game in headless Chrome. They wait on conditions, not fixed sleeps, and freeze the game when they need exact state.
Every test fails on any console error.

## Git workflow

| Branch | Purpose | Deploys to |
| --- | --- | --- |
| `main` | Production. Only merged from `development` after review | https://panic-delivery-seven.vercel.app |
| `development` | Day-to-day work | A Vercel **preview** URL (per push) |
| `feature/<name>` (optional) | Bigger experiments | A Vercel preview URL |

The usual flow:

1. Work on `development`, or on a feature branch off it.
2. Run `npm test`. Everything must pass.
3. Commit with a clear message, then push `development`.
4. Vercel builds a preview. Check it in the browser.
5. When happy, merge `development` into `main` and push: this deploys production.

Rules: no force-push, no history rewrites, and no committing `.env` or any key other than the public publishable key, which lives in Vercel env vars anyway.

## Adding a feature (checklist)

1. Put new numbers in `js/tuning.js`.
2. Keep the game working offline: backend calls must never block or throw.
3. Add or extend a test in `tests/`.
4. If the feature touches the database, add a **new** migration file (never edit an applied one) plus a rollback file. See [SUPABASE.md](SUPABASE.md).
5. Run `npm test`, then commit and push to `development`.
