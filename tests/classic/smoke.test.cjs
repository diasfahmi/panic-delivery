// Headless smoke test: npm test  (needs `npm install` + a local Chrome/Edge)
//   URL=http://localhost:5173 npm test   -> test a served build instead of file://
//   SHOTS=./screenshots npm test         -> also save screenshots
// Headless Chrome frame rates vary a lot, so checks wait for a condition (with a timeout)
// instead of sleeping a fixed time.
const { chromium } = require('playwright-core');
const path = require('path');
const fs = require('fs');

// Find a Chrome/Edge binary on Windows, macOS or Linux (override with CHROME=/path).
function findChrome() {
  const c = [process.env.CHROME,
    'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  return c.find((p) => p && fs.existsSync(p));
}

(async () => {
  const browser = await chromium.launch({
    executablePath: findChrome(),
    args: ['--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const url = process.env.URL || require('url').pathToFileURL(path.resolve(__dirname, '..', '..', 'classic', 'index.html')).href;
  await page.goto(url);
  await page.waitForFunction(() => window.PD && PD.game);
  const shots = process.env.SHOTS;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const shot = async (n) => { if (shots) await page.screenshot({ path: path.join(shots, n) }); };
  let failed = 0;
  const check = (cond, msg) => { if (!cond) { failed++; console.error('FAIL:', msg); process.exitCode = 1; } else console.log('ok -', msg); };
  // Wait until fn(arg) is truthy in the page; returns true/false instead of throwing.
  const until = (fn, arg, timeout = 3000) => page.waitForFunction(fn, arg, { timeout, polling: 'raf' }).then(() => true, () => false);
  const ev = (fn, arg) => page.evaluate(fn, arg);
  // Put the courier somewhere specific and stop them.
  const place = (x, y) => ev(([x, y]) => { const p = PD.game.player; p.x = x; p.y = y; p.vx = p.vy = 0; p.stun = p.spin = 0; }, [x, y]);

  check(await page.isVisible('#screen-start'), 'start screen visible');
  await page.click('#btn-start');
  check(await until(() => PD.game.state === 'playing'), 'game starts on click');

  // Movement.
  const s = await ev(() => ({ x: PD.game.player.x, y: PD.game.player.y }));
  await page.keyboard.down('KeyD');
  const moved = await until((x0) => PD.game.player.x > x0 + 40, s.x);
  await page.keyboard.up('KeyD');
  check(moved, `D moves right (${s.x.toFixed(0)} -> ${(await ev(() => PD.game.player.x)).toFixed(0)})`);
  const y0 = await ev(() => PD.game.player.y);
  await page.keyboard.down('ArrowUp');
  const up = await until((y) => PD.game.player.y < y - 20, y0);
  await page.keyboard.up('ArrowUp');
  check(up, 'Arrow up moves up');

  // Walk into the depot zone and pick up 3 packages.
  await ev(() => { const d = PD.game.map.depot, p = PD.game.player; p.x = d.x; p.y = d.y; p.vx = p.vy = 0; });
  check(await until(() => PD.game.player.packages.length === 3, null, 5000), `picks up 3 packages at depot (got ${await ev(() => PD.game.player.packages.length)})`);
  await shot('2-pickup.png');

  // Deliver one: teleport onto its door zone.
  const before = await ev(() => ({ score: PD.game.score, delivered: PD.game.delivered }));
  await ev(() => { const g = PD.game, p = g.player, z = p.packages[0].dest.zone; p.x = z.x; p.y = z.y; p.vx = p.vy = 0; g.cam.x = z.x - 480; g.cam.y = z.y - 300; });
  await until((d) => PD.game.delivered > d, before.delivered);
  const after = await ev(() => ({ score: PD.game.score, delivered: PD.game.delivered, hud: document.getElementById('hud-goal').textContent }));
  check(after.delivered === before.delivered + 1 && after.score > before.score, `delivery scores (+${after.score - before.score})`);
  check(await until(() => document.getElementById('hud-goal').textContent.startsWith('1')), `HUD shows delivered count (${after.hud})`);
  await shot('3-delivered.png');

  // Crash into a building wall at speed -> package damage.
  const dmg = await ev(() => {
    const g = PD.game, p = g.player, b = g.map.buildings.find((b) => !b.isDepot);
    const h0 = p.packages.map((k) => k.health);
    p.hitCd = 0; p.stun = 0; p.x = b.tx * 40 - 20; p.y = (b.ty + 0.5) * 40 + 8; p.vx = 420; p.vy = 0; p.dashT = 0.2;
    return { h0, c0: g.crashes };
  });
  await until((c0) => PD.game.crashes > c0, dmg.c0);
  const dmg2 = await ev(() => ({ h: PD.game.player.packages.map((k) => k.health), crashes: PD.game.crashes, loose: PD.game.loose.length, destroyed: PD.game.destroyed }));
  check(dmg2.crashes > dmg.c0, `wall crash registered (crashes=${dmg2.crashes})`);
  check(dmg2.h.length + dmg2.loose + dmg2.destroyed === dmg.h0.length && (dmg2.h.some((h, i) => h < dmg.h0[i]) || dmg2.loose > 0 || dmg2.destroyed > 0),
    `packages damaged ${JSON.stringify(dmg.h0.map(Math.round))} -> ${JSON.stringify(dmg2.h.map(Math.round))}`);

  // Pedestrian bump.
  const b0 = await ev(() => {
    const g = PD.game, p = g.player, n = g.peds[0];
    n.bumpCd = 0; n.state = 'walk';
    p.hitCd = 0; p.stun = 0; p.x = n.x - 30; p.y = n.y; p.vx = 300; p.vy = 0; p.spin = 0;
    return g.bumps;
  });
  check(await until((b) => PD.game.bumps > b, b0), `pedestrian gets bonked (state=${await ev(() => PD.game.peds[0].state)})`);
  await shot('4-chaos.png');

  // Car hit.
  await ev(() => { const g = PD.game, p = g.player, c = g.cars[0]; p.hitCd = 0; p.x = c.x; p.y = c.y; });
  check(await until(() => PD.game.carHits >= 1), 'car hit registered');

  // Banana slip.
  await ev(() => { const g = PD.game, p = g.player; p.hitCd = 0; p.stun = 0; g.obstacles.push(new PD.Obstacle('banana', p.x, p.y)); p.spin = 0; });
  check(await until(() => PD.game.player.spin > 0), 'banana spin-out works');

  // Obstacles exist and new ones spawn over time.
  const obs = await ev(() => { const g = PD.game; g.spawnT = 0; return g.obstacles.length; });
  check(obs > 5 && await until((n) => PD.game.obstacles.length >= n && PD.game.spawnT > 0, obs), `random obstacles present (${obs}) and spawning`);

  // Pause and resume.
  await page.keyboard.press('KeyP');
  check(await until(() => PD.game.state === 'paused') && (await page.isVisible('#screen-pause')), 'pause works');
  await page.keyboard.press('KeyP');
  check(await until(() => PD.game.state === 'playing'), 'resume works');

  // Time out -> results.
  await ev(() => { PD.game.time = 0.05; });
  check(await until(() => !document.getElementById('screen-results').classList.contains('hidden'), null, 6000), 'results screen after timer expires');
  const res = await ev(() => ({ title: document.getElementById('res-title').textContent, rank: document.getElementById('res-rank').textContent, score: document.getElementById('res-score').textContent }));
  console.log('   results:', res);
  await shot('5-results.png');

  // Restart.
  await page.keyboard.press('Enter');
  check(await until(() => PD.game.state === 'playing' && PD.game.score === 0 && PD.game.delivered === 0 && PD.game.time > 149), 'restart resets the level');

  // Win path: deliver 8 packages.
  for (let i = 0; i < 12 && (await ev(() => PD.game.delivered)) < 8; i++) {
    await ev(() => { const g = PD.game, d = g.map.depot, p = g.player; if (!p.packages.length) { p.x = d.x; p.y = d.y; p.vx = p.vy = 0; } });
    await until(() => PD.game.player.packages.length > 0);
    const n = await ev(() => PD.game.delivered);
    await ev(() => { const g = PD.game, p = g.player; if (p.packages.length) { const z = p.packages[0].dest.zone; p.x = z.x; p.y = z.y; p.vx = p.vy = 0; } });
    await until((n) => PD.game.delivered > n || PD.game.state !== 'playing', n);
  }
  await until(() => PD.game.state === 'results', null, 6000);
  const win = await ev(() => ({ state: PD.game.state, won: PD.game.won, d: PD.game.delivered, title: document.getElementById('res-title').textContent }));
  check(win.won && win.state === 'results' && win.title === 'SHIFT COMPLETE', `win after ${win.d} deliveries`);
  await shot('6-win.png');

  // Soak: play 10s with random input to catch runtime errors.
  await page.keyboard.press('Enter');
  const keys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'];
  for (let i = 0; i < 40; i++) {
    const k = keys[i % 5 === 4 ? 4 : Math.floor(Math.random() * 4)];
    await page.keyboard.down(k); await page.waitForTimeout(250); await page.keyboard.up(k);
  }
  check(errors.length === 0, `no console/page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  console.log(failed ? `\n${failed} check(s) FAILED` : '\nALL CHECKS PASSED');
  await browser.close();
})().catch((e) => { console.error('Test crashed:', e); process.exit(1); });
