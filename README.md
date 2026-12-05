# PANIC DELIVERY

A chaotic top-down delivery arcade game. You are the worst courier in town. Deliver anyway.

Plain HTML5 Canvas + vanilla JavaScript + CSS. No frameworks, no build step, no asset files.

## Run it

Open `index.html` in a modern browser (Chrome, Edge, Firefox, Safari). That's it. It works straight from the file system (`file://`).

If your browser is fussy about local files, serve the folder instead:

```bash
python3 -m http.server 8000   # then open http://localhost:8000
```

## How to play

| Key | Action |
| --- | --- |
| `W A S D` / arrow keys | Move |
| `Space` | Dash: very fast, very crashy |
| `P` / `Esc` | Pause (press `R` while paused to restart) |
| `M` | Mute |
| `Enter` | Start / restart |

1. Run into the glowing **PICKUP** circle at the purple **DEPOT**. You can carry up to 3 packages.
2. Each package has a colored ribbon. Follow the matching arrow (edge of the screen), the minimap dot, or the bouncing marker to the customer's door.
3. Step on the door marker to deliver.
4. **Goal:** deliver 8 packages before the 2:30 shift ends.

### Chaos

- Hitting walls, crates, trash cans, pedestrians or cars damages every package you carry. Fragile items (eggs, glass swans, cakes) break faster than bowling balls.
- Hard hits knock the top package off your stack. Walk over it to pick it back up.
- A package at 0% explodes into confetti (-50 points).
- Puddles make you slide. Bananas make you spin out. New obstacles appear while you play.
- Cars brake and honk if you stand in front of them, but they hit hard if you run into them.

### Scoring

Each delivery: `(100 + condition × 1.5 + speed bonus) × streak multiplier`

- **Condition:** package health (0 to 100%).
- **Speed bonus:** up to +120, less the longer the package was carried.
- **Streak:** each delivery without a damaging crash adds ×0.25 (max ×2.0). Any damaging crash resets it.
- **Time bonus:** finishing early gives +10 per second left.

You get a performance review and 0 to 3 stars at the end. Your best score is saved in the browser.

## Project structure

```
index.html        Page, HUD and screen markup
css/style.css     HUD and menu styling
js/util.js        Math helpers, colors, keyboard input
js/audio.js       Synthesized sound effects (WebAudio, no files)
js/map.js         Town generation, pre-rendered low-poly map, tile collision
js/fx.js          Particles, floating text, speech bubbles, screen shake
js/entities.js    Courier, pedestrians, cars, obstacles, loose packages
js/ui.js          DOM HUD and start / pause / results screens
js/game.js        Game rules, interactions, camera, rendering
js/main.js        Boot and main loop
tests/smoke.test.js  Headless browser test (optional)
```

The game uses classic `<script>` tags (no ES modules) on purpose, so it runs from `file://` without a server.

Tuning values (time limit, delivery goal, number of pedestrians, cars and obstacles) are in `LEVEL` at the top of `js/game.js`.

## Tests (optional)

The smoke test drives the real game in headless Chrome. It checks movement, pickup, delivery, scoring, package damage, pedestrians, cars, bananas, obstacle spawning, pause, time-out, the win path and restart, and fails on any console error.

```bash
npm install playwright        # once
node tests/smoke.test.js      # set CHROME=/path/to/chrome if needed
SHOTS=/tmp node tests/smoke.test.js   # also saves screenshots
```
