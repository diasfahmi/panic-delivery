# Development

The repo holds two games:

- **PANIC DELIVERY 3D** (v3, in progress): Three.js + Vite. It is served at `/`.
- **PANIC DELIVERY Classic** (v2, the 2D canvas game): unchanged, served at `/classic/`. It is also kept frozen on the `legacy-2d` branch and the `v2.0` tag.

## Requirements

- Node.js 20.19+ (Vite 8 needs it).
- Google Chrome or Microsoft Edge, for the automated tests. Set `CHROME=/path/to/browser` if it is not in a standard location.
- A browser with WebGL. Without WebGL, the 3D page shows a message that links to `/classic/`.

## Setup

```bash
git clone https://github.com/diasfahmi/panic-delivery.git
cd panic-delivery
npm install
cp .env.example .env     # optional: enables the classic game's online features locally
npm run dev              # 3D game with hot reload: http://localhost:5173
npm run preview          # full production build (3D + /classic) at http://localhost:4173
```

`npm run dev` serves only the 3D game. To see `/classic/` too, use `npm run preview`.
The 3D game must be served over HTTP; `file://` no longer works for it.

## Project layout

```
index.html              3D page: canvas, HUD, menus, touch controls markup
src/main.js             Boot: WebGL check, creates the Game, exposes window.PD3 (debug hooks for tests)
src/game.js             Orchestrator: fixed 60 Hz simulation step, events → sound/shake/toasts, render, UI state,
                        delivery flow (board → pickup → dialogue → result)
src/style.css           3D UI styles
src/core/               math (rng, damp, angles), input (keyboard + touch → one state), settings + profile (localStorage),
                        i18n (Indonesian strings)
src/world/              PURE simulation, no Three.js:
  cityPlan.js           Kota Santara generator: 64×64 tile grid (4 m tiles), 5 areas, roads, buildings, bumps, potholes
  collision.js          Box colliders in a spatial grid: circle push-out, line-of-sight checks
  world.js              Builds the world queries (ground, surface, area) from the plan
  addresses.js          Delivery addresses in 4 areas: stand point, door, title ("Gang Mawar No. 3"), hint
src/delivery/           PURE simulation, no Three.js:
  packages.js           The 6 package types (slots, pay, time, damage, handling) + cargoTune() + DAMAGE_TUNE
  jobs.js               JobSystem: board offers, accept, pickup, timers, damage, handoff, pay + rating (JOB_TUNE)
  dialogue.js           Customers, personalities, Indonesian lines, replies, COD change, twists, phone calls
src/npc/                PURE simulation, no Three.js:
  roads.js              Road graph from the street centrelines; left-hand lanes, junction curves, routing
  traffic.js            Cars, motorbikes, rival couriers: lane following, braking, junctions, honking,
                        overtaking, depots and drops, collisions with the player (TRAFFIC_TUNE)
  pedestrians.js        Walkers on pavements/plaza/alleys, road crossings, residents at gates, dodge/hit (PED_TUNE)
  npcLines.js           Fictional courier companies + NPC speech lines
src/vehicle/            motorbike.js (arcade physics + BIKE_TUNE), bikeModel.js (Three.js scooter + rider)
src/render/             scene + quality presets, chunked merged city meshes, sign texture atlas, chase camera,
                        markers (target beacon, guide arrow, customer at the door),
                        npcRender.js (instanced NPCs + rival depots, ~13 draw calls)
src/audio/              AudioManager (buses master/music/sfx/env, spatial, voice limiting), synthesized SFX,
                        engine sound, area ambience, music sequencer
src/ui/                 Menus/HUD/board/dialogue/result (ui.js), touch controls, city map + minimap,
                        bubbles.js (NPC speech bubbles projected over their heads)
classic/                The 2D game, unchanged (classic <script> tags, global PD namespace, runs from file://)
scripts/build.mjs       vite build → dist/, then copies classic/ to dist/classic/ and writes its config.js
scripts/env.mjs         Reads .env / env vars; refuses secret or service_role keys
scripts/serve.mjs       Tiny static server: node scripts/serve.mjs <dir> <port>
supabase/migrations/    Database schema (SQL), applied in filename order
supabase/rollback/      Manual, destructive undo scripts. Never run automatically
tests/                  See below
```

### Rules of thumb (3D)

- `src/world`, `src/delivery`, `src/npc` and `src/vehicle/motorbike.js` must stay free of Three.js and the DOM. That keeps them unit-testable in Node.
- Coordinates: X = east, Z = south, Y = up, in metres. Heading `h`: forward = `(sin h, cos h)`.
- Driving numbers live in `BIKE_TUNE` in [src/vehicle/motorbike.js](../src/vehicle/motorbike.js). City layout lives in [src/world/cityPlan.js](../src/world/cityPlan.js).
- Delivery balance: timers and pay in `JOB_TUNE` ([src/delivery/jobs.js](../src/delivery/jobs.js)); package behaviour in `PACKAGE_TYPES` and `DAMAGE_TUNE` ([src/delivery/packages.js](../src/delivery/packages.js)). A unit test checks that every address can still be reached on time, so run `npm run test:unit` after changing them.
- Customer lines live in [src/delivery/dialogue.js](../src/delivery/dialogue.js). Keep them casual Indonesian; tests check that every personality has lines for every situation.
- Twist odds and costs (absent, wait, wrong house, moved) are in `JOB_TUNE.twistChance` and the `*Cost` fields next to it.
- City life: `TRAFFIC_TUNE` (counts, speeds, gaps, overtaking) in [src/npc/traffic.js](../src/npc/traffic.js), `PED_TUNE` (counts, dodge, fine) in [src/npc/pedestrians.js](../src/npc/pedestrians.js). NPC lines and the rival companies are in [src/npc/npcLines.js](../src/npc/npcLines.js). Companies must stay fictional: no real courier names, logos or colours.
- If you change the streets in `cityPlan.js`, update `ROAD_LINES` in [src/npc/roads.js](../src/npc/roads.js). A unit test checks that every lane lies on the road.
- Player-facing text goes in [src/core/i18n.js](../src/core/i18n.js), not inline.
- Sounds are played only through `AudioManager.play(name, opts)`. Recipes are in `src/audio/sfx.js`. The voice limiter prevents sound spam.
- Rendering budget: the city is merged into 64 m chunks, about 30 draw calls. Avoid adding per-object meshes; add geometry to the builders instead.

### Classic (2D) tuning

Balance lives in [classic/js/tuning.js](../classic/js/tuning.js) (`PD.TUNE`). **If you change the classic score formula**, check the plausibility rules in `submit_run` (Supabase migration), or real scores may be rejected. See [SUPABASE.md](SUPABASE.md).

## Tests

```bash
npm test               # everything: unit, build, 3D e2e, classic suites (about 5 to 8 minutes)
npm run test:unit      # Node unit tests (city plan, physics, collision, audio voice limiting): seconds
npm run test:e2e       # build + 3D end-to-end in headless Chrome (desktop + mobile viewport)
npm run test:classic   # only the 2D suites
npm run test:live      # LIVE Supabase security test (creates 2 "TestBot" users, see SUPABASE.md)
```

| File | Covers |
| --- | --- |
| `unit/city.test.mjs` | Deterministic city, all 5 areas have buildings, free spawn in the hub, every road/area/address reachable, bumps and potholes placed legally |
| `unit/physics.test.mjs` | Top speed, boost drain/refill, braking/reverse, coasting, steering direction, drift, hard vs gentle wall hits, bumps, potholes, grass, no NaN under random input |
| `unit/collision.test.mjs` | Push-out, overlaps, line-of-sight |
| `unit/audio.test.mjs` | Voice limiter (retrigger interval, per-sound cap, global cap) |
| `unit/delivery.test.mjs` | Addresses in every area and reachable (also with an oversized load), every trip achievable on time, the 6 package types (handling, damage), board/accept/slots, timers, pay and rating rules, COD change, personalities, dialogue text, profile |
| `unit/npc.test.mjs` | Road graph on the road with no dead ends, left-hand lanes, 3 minutes of traffic (on road, no gridlock, no NaN), determinism, rival depots and drops, honking, overtaking, bike-vs-car collisions, braking for pedestrians, pedestrians (no wall clipping, crossings, dodge, fall and get up), all customer twists and phone calls |
| `e2e/drive.test.cjs` | 3D page renders, keyboard driving, drift, boost, horn, crash, bump, camera stays out of walls, area banners, order board opens, pause, map, settings persist, touch controls (real multi-touch), 44 px buttons, portrait hint, `/classic/` works, no console errors |
| `e2e/delivery.test.cjs` | The whole delivery loop with keys and with touch: board, accept, pickup, markers, timers (frozen while paused), dialogue, result, wallet saved across reloads; heavy handling, fragile damage, package sounds, COD change, Tab tracking, music context, touch HUD layout. `SHOTS_DIR=<folder>` saves screenshots |
| `e2e/city.test.cjs` | NPCs present and moving (also behind the menu), draw-call budget, crash into a car (bubble, push-out), honking, a rival overtaking, pedestrian hit (fine, sound, toast, gets up) and dodge, absent/neighbour, wait and moved twists through the real UI, phone call toast, mobile bubbles |
| `classic/*.test.cjs` | The 2D game suites (smoke, skill, chaos, variety, online with a mocked Supabase) |
| `live/supabase.live.cjs` | The **real** database rules (RLS, validation, rate limit). Run on purpose only |

The e2e tests drive the game through `window.PD3.debug` (`step`, `teleport`, `drive`, `stats`, `pixels`, `jobs`, `offers`, `npcs`). They wait on conditions, not fixed sleeps, and fail on any console error.
Headless Chrome renders with SwiftShader (software), so frame rates in tests are not representative of real devices.

## Git workflow

| Branch | Purpose | Deploys to |
| --- | --- | --- |
| `main` | Production. Only merged from `development` after review | https://panic-delivery-seven.vercel.app |
| `development` | Day-to-day work | A Vercel **preview** URL (per push) |
| `feature/<name>` (optional) | Bigger experiments | A Vercel preview URL |
| `legacy-2d` | Frozen copy of the v2 2D game | Not deployed |

The usual flow:

1. Work on `development`, or on a feature branch off it.
2. Run `npm test`. Everything must pass.
3. Commit with a clear message, then push `development`.
4. Vercel builds a preview. Check it in the browser.
5. When happy, merge `development` into `main` and push: this deploys production.

Rules: no force-push, no history rewrites, and no committing `.env` or any key other than the public publishable key, which lives in Vercel env vars anyway.

## Adding a feature (checklist)

1. Keep simulation logic in `src/world` / `src/vehicle` (pure JS) and cover it with a unit test.
2. Put tunable numbers in the tune objects, and strings in `i18n.js`.
3. Add or extend an e2e check for anything visible or interactive.
4. If the feature touches the database, add a **new** migration file (never edit an applied one) plus a rollback file. See [SUPABASE.md](SUPABASE.md).
5. Run `npm test`, then commit and push to `development`.
