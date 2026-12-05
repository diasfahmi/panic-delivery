# CLAUDE.md: working rules for this repo

PANIC DELIVERY is a vanilla-JS canvas game: no framework, no bundler, classic `<script>` tags, global `PD` namespace. It has to keep working from `file://` and with no backend.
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

- Gameplay numbers: `js/tuning.js` (`PD.TUNE`). Level time and goal: `LEVEL` in `js/game.js`.
- If scoring changes, re-check the `submit_run` limits in the migration (see docs/SUPABASE.md), or real scores get rejected.
- Backend client: `js/backend.js`. It must never throw or block gameplay.
- Tests: `tests/*.test.js` (headless Chrome via `playwright-core`, harness in `tests/helpers.js`).
  - Use `until()` condition waits, not sleeps.
  - Use `freeze()` for exact state.
  - `online.test.js` mocks Supabase.
  - `tests/live/supabase.live.js` hits the real API and creates TestBot users; run it only when needed, and report the ids.
- Line endings are LF (`.gitattributes`). When writing files from scripts, write `\n`.
- Commit messages: short imperative summary plus a body explaining why.
