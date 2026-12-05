# Troubleshooting

## The game

**The start screen shows no nickname box / the leaderboard says "offline in this version".**
The build had no `SUPABASE_URL` / `SUPABASE_ANON_KEY`.

- Locally: check `.env`, then `npm run build`.
- On Vercel: check the env vars for that environment, then redeploy.
- To confirm, open `/classic/js/config.js` on the site; it should show the URL.

**"Offline right now, your score is saved on this device".**
The upload failed (network, timeout, or Supabase down or paused). The run is queued and uploads automatically later. Nothing to do.

**"The server didn't accept this run".**
`submit_run` rejected the score as impossible (error `22023`). If this happens in normal play, the game's scoring changed and the server limits need a new migration. See [SUPABASE.md](SUPABASE.md#score-validation-submit_run).

**Nickname won't save online / leaderboard error after a long break.**
- Free-plan Supabase projects **pause after a week of no activity**: dashboard → project → Restore.
- Also check that anonymous sign-ins are still enabled.

**Keys do nothing.** Click the game first; keyboard focus may be in the nickname field.

**No sound.** Browsers only start audio after a key press or click. Also check `M` (mute).

**Phones (classic).** The 2D classic game is keyboard-only. The 3D game has touch controls.

## The 3D game

**"Browser kamu belum mendukung WebGL…"** The browser or GPU has WebGL disabled. Enable hardware acceleration, or play `/classic/`.

**Low frame rate.** Open Settings → Kualitas grafis and pick *Rendah*. With *Otomatis*, the game drops quality by itself when it stays under 40 FPS. `F3` shows FPS and draw calls.

**No touch controls on a touchscreen laptop.** By default they appear only on coarse-pointer devices. Set Settings → Tombol layar sentuh to *Selalu*.

**Page is blank when opened from disk.** The 3D game needs a web server. Run `npm run dev` or `npm run preview`.

### Reset the 3D wallet and rating

They are saved in this browser only. To start over, open the browser console on the game page and run `localStorage.removeItem('pd3-profile')`, then reload. Settings are under a separate key (`pd3-settings`).

### "Berhenti dulu, Mas!" when pressing E

You have to (nearly) stop to pick up or hand over a package. Brake first, then press `E` (or AKSI).

## Build and deploy

**`build: SUPABASE_ANON_KEY is a SECRET/service_role key`.**
You pasted the wrong key. Use the **publishable** key (`sb_publishable_...`), from Supabase → Settings → API Keys.

**`build: SUPABASE_URL does not look like https://<ref>.supabase.co`.**
Remove any path or quotes. It must be exactly `https://<ref>.supabase.co`.

**Vercel preview asks me to log in.**
Preview deployments are protected by Vercel Authentication. Log in with the Vercel account that owns the project. Production is public.

**I changed an env var but the site didn't change.** Env vars apply at build time: redeploy.

## Tests

**`Chrome/Edge not found`.** Install Chrome or Edge, or set `CHROME=/full/path/to/chrome`.

**Tests time out on a slow machine.** Close other heavy apps. The tests use condition waits, but very slow machines can still hit the limits. Re-run the single failing file to confirm.

**`npm run test:live` says anonymous sign-ins are disabled.** Enable them (see [SUPABASE.md](SUPABASE.md#required-dashboard-setting)).

**`npm run test:live` fails with `53400`.** You ran it twice within 20 s per user. Each run makes new users, so this should not happen; if it does, wait and re-run.
