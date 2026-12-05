# CLAUDE.md: working rules for this repo

PANIC DELIVERY has two games in one repo, and both must keep working with no backend.

- **3D** (`/`): Three.js + Vite, ES modules in `src/`, built by `scripts/build.mjs`. It is being built phase by phase from the "PANIC DELIVERY 3D" plan; report and wait for approval after each phase.
- **Classic 2D** (`/classic/`): vanilla JS in `classic/`, with classic `<script>` tags and a global `PD` namespace. It must keep working from `file://`. Do not change it unless asked.

Read [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for the layout.

## Workflow the owner expects

The owner describes a feature, then:

1. Implement it on `development` (or a `feature/*` branch).
2. Add or extend tests. Run `npm test`; all must pass.
3. Commit, then push `development`, which gives a Vercel preview.
4. Report what changed, which files, which tests ran, open issues, and anything the owner must do.
5. **Ask before** merging into `main`. A merge to `main` deploys production.

## Hard rules

- Never push to `main`, force-push, delete branches or rewrite history without explicit approval.
- Never commit `.env` or any secret. The browser may only ever get the Supabase **publishable** key.
- Supabase project for this game: ref `urmxhcmicnpxeklnjayj` **only**. The account has other, unrelated projects: never read from or write to them.
- Ask before:
  - applying migrations to the live database;
  - deleting or modifying production data (including test users);
  - changing Vercel project settings, domains or env vars.
- Database changes: add a new file in `supabase/migrations/` plus a rollback in `supabase/rollback/`. Never edit an applied migration. Run `get_advisors` afterwards.
- Do not claim something works without running it. UI changes: screenshot it or drive it with Playwright.

## Where things are

- 3D:
  - Simulation is pure JS in `src/world`, `src/delivery`, `src/npc` and `src/vehicle/motorbike.js` (no Three.js, no DOM), and has unit tests.
  - Driving numbers are in `BIKE_TUNE`. Delivery balance is in `JOB_TUNE` (jobs.js, including twist odds), `PACKAGE_TYPES` and `DAMAGE_TUNE` (packages.js); customer lines are in `dialogue.js`.
  - City life: `TRAFFIC_TUNE` (traffic.js), `PED_TUNE` (pedestrians.js), NPC lines and the fictional rival companies in `npcLines.js`. The road graph (`ROAD_LINES` in roads.js) must match the streets in cityPlan.js.
  - The courier's wallet is local only (`localStorage` key `pd3-profile`) until Phase 5.
  - UI strings are Indonesian, in `src/core/i18n.js`.
  - All sound goes through `AudioManager.play()`.
- 3D tests:
  - `tests/unit/*.test.mjs` (`node --test`).
  - `tests/e2e/drive.test.cjs`, `delivery.test.cjs` and `city.test.cjs` (headless Chrome, driven through `window.PD3.debug`). Set `SHOTS_DIR` to a folder outside the repo to get screenshots.
- Classic gameplay numbers: `classic/js/tuning.js` (`PD.TUNE`). Level time and goal: `LEVEL` in `classic/js/game.js`.
- If classic scoring changes, re-check the `submit_run` limits in the migration (see docs/SUPABASE.md), or real scores get rejected.
- Backend client: `classic/js/backend.js`. It must never throw or block gameplay.
- Classic tests: `tests/classic/*.test.cjs` (harness in `tests/classic/helpers.cjs`).
  - Use `until()` condition waits, not sleeps.
  - Use `freeze()` for exact state.
  - `online.test.cjs` mocks Supabase.
  - `tests/live/supabase.live.cjs` hits the real API and creates TestBot users; run it only when needed, and report the ids.
- `package.json` is `"type": "module"`: Node scripts that use `require` must be `.cjs`.
- Line endings are LF (`.gitattributes`). When writing files from scripts, write `\n`.
- Commit messages: short imperative summary plus a body explaining why.
