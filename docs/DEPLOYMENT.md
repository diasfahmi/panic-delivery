# Deployment

Hosting is **Vercel**, connected to the GitHub repo `diasfahmi/panic-delivery`.

| Git branch | Vercel environment | URL |
| --- | --- | --- |
| `main` | Production | https://panic-delivery-seven.vercel.app |
| anything else (e.g. `development`) | Preview | `panic-delivery-<hash>-diasfahmis-projects.vercel.app` (needs a Vercel login) |

A push triggers the deploy automatically; there is nothing to run by hand.

## How the build works

[vercel.json](../vercel.json):

- **Install:** nothing (the game has no runtime dependencies).
- **Build:** `node scripts/build.mjs`. It copies `index.html`, `css/` and `js/` to `dist/`, then writes `dist/js/config.js` from the env vars.
- **Output:** `dist/`.
- `js/config.js` is served with `max-age=0` so a config change takes effect immediately.

The build **refuses** a Supabase secret or service_role key, so a mistake can't ship it to browsers.

## Environment variables

Set in Vercel → Project → Settings → Environment Variables, for Production, Preview and Development.
For local builds, put them in `.env`, which is git-ignored; see `.env.example`.

| Name | Value | Secret? |
| --- | --- | --- |
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` | No (public) |
| `SUPABASE_ANON_KEY` | The **publishable** key (`sb_publishable_...`) or the legacy anon key | No (public by design; RLS protects data) |

Never set a `service_role` / `sb_secret_...` key here. The game does not need one.

If both variables are empty, the build succeeds in **offline mode**, with no leaderboard.
Changing a variable only affects the **next** deployment: redeploy, or push a commit.

## Releasing to production

1. `development` is pushed, its preview deploy is **Ready**, and you have played it.
2. `npm test` passes.
3. Merge and push:
   ```bash
   git checkout main
   git merge --no-ff development
   git push origin main
   git checkout development
   ```
4. Watch the deployment in Vercel. When it is Ready, open the production URL and play one shift.

## Rollback

- **Fastest:** Vercel → Deployments → pick the previous production deployment → **Instant Rollback** (or "Promote to Production"). Nothing changes in Git.
- **Through Git:** `git revert <merge-commit> -m 1` on `main`, then push. This creates a new commit, with no history rewrite.

Database changes are **not** rolled back by a Vercel rollback. See [SUPABASE.md](SUPABASE.md#rolling-back).
