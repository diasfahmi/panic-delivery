# Supabase backend

Optional. It powers nicknames, the global leaderboard and player stats. The game must always work without it.

Project: `panic-delivery` (ref `urmxhcmicnpxeklnjayj`, region ap-southeast-1, free plan).

## What it stores

| Table | Rows | Who can read | Who can write |
| --- | --- | --- | --- |
| `players` | One per anonymous player: nickname plus lifetime stats | Everyone (leaderboard) | The owner may insert and update **only `nickname`**. Stats are written only by `submit_run` |
| `runs` | One per finished shift | Only the owner | Nobody directly; only `submit_run` |

No email, no real name, no IP and no device data. Identity is a Supabase **anonymous** user, kept in the browser's localStorage (`pd-session`).
Clearing browser data means a new identity.

## API used by the game

All calls go through [classic/js/backend.js](../classic/js/backend.js) (the classic game; the 3D game has no online features yet) with plain `fetch` and an 8 s timeout. They never throw.

| Call | Purpose |
| --- | --- |
| `POST /auth/v1/signup` | Create an anonymous user (only after the player saves a nickname) |
| `PATCH/POST /rest/v1/players` | Set the nickname |
| `rpc/submit_run` | Upload a finished shift (validated, rate-limited, idempotent) |
| `rpc/get_leaderboard` | Top players (no user ids exposed) |
| `rpc/get_my_profile` | Your stats and rank |

If an upload fails (offline, timeout, 5xx), the run waits in localStorage (`pd-pending-runs`, max 10). It is retried after the next shift, on the next page load, when a nickname is saved, and on the browser's `online` event.
Each run has a `client_run_id`, so a retry can never count twice.

### Score validation (`submit_run`)

Scores are computed in the browser, so a determined cheater can still fake a *plausible* score. The server rejects impossible ones:

- A win needs 8 or more deliveries. A loss needs the full shift (at least 145 s) and fewer than 8 deliveries.
- Stars must match the result.
- The run must last at least 3 s per delivery. Near misses can't exceed 3 per second.
- `score ≤ delivered × 2200 + near_misses × 300 + 2000`.
- One shift per 20 s per player (error `53400`).

Invalid runs get error `22023`, and the client drops them instead of retrying.
**If you change scoring in the game, re-check these limits** with a new migration.

## Security model

- **RLS** is on for both tables. Column-level grants mean a player can't write their own stats.
- The browser uses only the **publishable** key. Never put a `service_role` / `sb_secret_` key in the frontend; `scripts/build.mjs` refuses to build with one.
- `submit_run` is `SECURITY DEFINER`, so the Supabase security advisor shows one warning about it. That is intended: it is the single, validated write path.
- Nicknames are limited to 3 to 16 characters from `A-Z a-z 0-9 space _ . -`, enforced in the database too. They are rendered as text, never HTML.
- There is no profanity filter.

## Required dashboard setting

**Authentication → Sign In / Providers → Allow anonymous sign-ins: ON.** Without it, online features show "offline" and the game still works.

## Migrations

- Files live in `supabase/migrations/`, named `YYYYMMDDHHMMSS_description.sql`, and are applied in order.
- Never edit a migration that has been applied; add a new one.
- Write a matching undo script in `supabase/rollback/`.

To apply, use **one** of:

- Supabase dashboard → SQL Editor: paste and run the file.
- The Supabase CLI: `supabase link --project-ref urmxhcmicnpxeklnjayj` then `supabase db push`.
- Claude Code with the Supabase MCP (`apply_migration`). It will ask before running anything on the live project.

Then run the security and performance advisors (dashboard → Advisors) and `npm run test:live`.

### Rolling back

`supabase/rollback/*.down.sql` files **delete data**. Run them only on purpose, by hand, after a backup.
A Vercel rollback does not undo database changes. Keep migrations backward compatible, so that adding columns or functions doesn't break the previous game version.

## Setting up a fresh project (e.g. a staging copy)

1. Create a new Supabase project.
2. Run every file in `supabase/migrations/` in order.
3. Enable anonymous sign-ins.
4. Copy the project URL and **publishable** key (Settings → API Keys) into `.env` / Vercel env vars.
5. Run `npm run test:live`.

## Test data cleanup

`npm run test:live` creates two anonymous "TestBot" users and prints their ids.
To remove a test user, delete it under Authentication → Users. That cascades to its `players` and `runs` rows.
Or, in the SQL editor:

```sql
delete from auth.users where id in ('<id1>', '<id2>');
```
