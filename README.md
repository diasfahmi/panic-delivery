# PANIC DELIVERY

A chaotic top-down delivery arcade game. You are the worst courier in town. Deliver anyway.

**Play:** https://panic-delivery-seven.vercel.app/

Plain HTML5 Canvas + vanilla JavaScript + CSS. No framework, no bundler, no asset files (sound is synthesized).
An optional Supabase backend adds nicknames, a global leaderboard and player stats; without it the game runs fully offline.

## Quick start

```bash
npm install          # once: installs the test browser driver (playwright-core)
npm run dev          # builds dist/ and serves it at http://localhost:5173
npm test             # runs every automated test (needs Chrome or Edge installed)
```

You can also just open `index.html` from disk: the game runs from `file://` in offline mode.

## How to play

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

All of these numbers live in [js/tuning.js](js/tuning.js).

## Documentation

| Doc | What's in it |
| --- | --- |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | Project layout, local setup, tests, Git workflow, how to add a feature |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Vercel setup, preview vs production, environment variables, rollback |
| [docs/SUPABASE.md](docs/SUPABASE.md) | Backend design, security model, migrations, setting up a new project |
| [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) | Common problems and fixes |
| [CLAUDE.md](CLAUDE.md) | Working rules for Claude Code sessions on this repo |
