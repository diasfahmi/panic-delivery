# PANIC DELIVERY

**PANIC DELIVERY 3D** (in development) is a third-person delivery game about the chaotic life of an Indonesian courier.
You ride a scooter through **Kota Santara**, a fictional city with five areas: the courier hub, a traditional market, downtown, a kampung of narrow alleys, and a residential district.

**PANIC DELIVERY Classic** is the original 2D top-down arcade game. It is still playable at `/classic/`.

**Play:** https://panic-delivery-seven.vercel.app/

The 3D game is built with Three.js and Vite. All sound is synthesized in the browser, and there are no external assets.
An optional Supabase backend gives the classic game nicknames, a global leaderboard and player stats. Without it, everything runs offline.

## Quick start

```bash
npm install          # once
npm run dev          # 3D game with hot reload at http://localhost:5173
npm run preview      # production build (3D + /classic) at http://localhost:4173
npm test             # every automated test (needs Chrome or Edge installed)
```

## 3D controls (Phase 1: free roam)

| Key | Action |
| --- | --- |
| `W` / `↑` | Gas |
| `S` / `↓` | Brake, then reverse |
| `A D` / `← →` | Steer |
| `Space` | Handbrake / drift |
| `Shift` | Boost ("NGEBUT"), drains the bar |
| `H` | Horn |
| `E` | Interact (order board at the hub) |
| `M` | City map |
| `Esc` / `P` | Pause |
| `F3` | Performance stats |

On phones and tablets, touch controls appear automatically: a steering pad on the left, and GAS / REM / NGEBUT / DRIFT buttons on the right. Landscape is recommended.
Deliveries, packages, rivals and chaos events arrive in later phases.

## How to play Classic (2D, `/classic/`)

| Key | Action |
| --- | --- |
| `W A S D` / arrow keys | Move |
| `Space` | Dash (2 s cooldown). Skim past cars and people for near-miss points |
| `P` / `Esc` | Pause (`R` while paused restarts) |
| `M` | Mute |
| `Enter` | Start / restart |

Keyboard only. There are no touch controls, so phones are not supported.

1. Grab up to 3 packages at the purple **DEPOT**.
2. Follow the colored arrows, the minimap or the bouncing marker to each customer's door.
3. Deliver **8 packages before the 2:30 shift ends**.

### What makes it chaotic

- **Crashes** damage everything you carry. Hard hits knock packages off your stack. A package at 0% explodes (-50).
- **Package types:**
  - **Fragile:** breaks easily, with a bonus if delivered at 85% or better.
  - **Heavy:** you walk slower and dash shorter, with a delivery bonus.
  - **Oversized:** you get wider and catch the wind, with a delivery bonus.
- **Chaos events**, one at a time, about every 14 to 22 s:
  - **Banana Disaster:** a truck spills bananas and slick spots.
  - **Angry Customer:** someone chases you.
  - **Windy Day:** a gust pushes you around.
  - **Traffic Chaos:** rush-hour cars.
- **Living town:** pedestrians have personalities (joggers, phone zombies, nervous dodgers, grumpy people who get angry if you bump them).

### Scoring

Delivery: `(100 + condition × 1.5 + speed bonus + type bonus) × streak × combo`

- **Speed bonus:** up to +120, shrinking the longer you carried the package.
- **Streak:** +×0.25 per delivery without a damaging crash (max ×2). A crash resets it.
- **Combo:**
  - Near misses, clean dashes and deliveries build the combo: +×0.1 each, max ×2.
  - It drops if you go 4 s without one, or crash.
- **Near misses:**
  - Car 60, person 30, obstacle 20.
  - Doubled while dashing; multiplied by combo.
- **Time bonus:** +10 per second left when you win.
- **Stars:**
  - ★★★ win with 4500+.
  - ★★ win.
  - ★ 4+ deliveries.

All of these numbers live in [classic/js/tuning.js](classic/js/tuning.js).

## Documentation

| Doc | What's in it |
| --- | --- |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | Project layout, local setup, tests, Git workflow, how to add a feature |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Vercel setup, preview vs production, environment variables, rollback |
| [docs/SUPABASE.md](docs/SUPABASE.md) | Backend design, security model, migrations, setting up a new project |
| [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) | Common problems and fixes |
| [CLAUDE.md](CLAUDE.md) | Working rules for Claude Code sessions on this repo |
