// Phase 2: dash cooldown, near misses, clean dashes and combos.
const { openGame } = require('./helpers.cjs');

(async () => {
  const t = await openGame();
  const { page, check, until, ev, freeze, unfreeze, start } = t;
  await start();
  const T = await ev(() => PD.TUNE);

  // ---------- Dash cooldown ----------
  await ev(() => { const p = PD.game.player, d = PD.game.map.depot; p.x = d.x; p.y = d.y + 140; p.vx = p.vy = 0; p.dashCd = 0; });
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(150);
  const n0 = await ev(() => PD.game.player.dashCount || 0);
  await page.keyboard.press('Space');
  check(await until((n) => (PD.game.player.dashCount || 0) === n + 1, n0), 'SPACE dashes when ready');
  const cd = await ev(() => PD.game.player.dashCd);
  check(cd > T.dash.cooldown - 0.3 && cd <= T.dash.cooldown, `cooldown starts at ~${T.dash.cooldown}s (got ${cd.toFixed(2)})`);
  check(await until(() => document.getElementById('hud-dash-label').textContent === 'RECHARGING'), 'HUD dash meter shows RECHARGING');
  // Spam: every press during cooldown is refused.
  for (let i = 0; i < 5; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(60); }
  check((await ev(() => PD.game.player.dashCount)) === n0 + 1, 'spamming SPACE during cooldown does not dash again');
  // Held SPACE never auto-repeats, even after the cooldown ends.
  await page.keyboard.down('Space');
  await page.waitForTimeout(400);
  await ev(() => { PD.game.player.dashCd = 0.01; });
  await page.waitForTimeout(500);
  check((await ev(() => PD.game.player.dashCount)) === n0 + 1, 'holding SPACE does not re-trigger a dash');
  await page.keyboard.up('Space');
  check(await until(() => document.getElementById('hud-dash-label').textContent === 'DASH READY'), 'HUD dash meter shows DASH READY after cooldown');
  // Input buffer: a press just before ready fires as soon as the cooldown ends.
  await ev((b) => { PD.game.player.dashCd = b * 0.5; }, T.dash.buffer);
  await page.keyboard.press('Space');
  check(await until((n) => PD.game.player.dashCount === n + 2, n0, 1500), 'press within buffer window dashes when cooldown ends');
  await page.keyboard.up('KeyD');

  // ---------- Near misses (driven deterministically) ----------
  await freeze();
  const nm = await ev(() => {
    const g = PD.game, out = {};
    g.combo = 0; g.comboT = 0; g.score = 0; g.nearMisses = 0; g.player.dashT = 0; g.dash.misses = 0;
    const e = {};
    // Clean pass: enter zone, leave zone.
    g.nearMissCheck(e, 10, 26, 'car', true, 0.016);
    out.pendingAfterEnter = e.nmPending;
    g.nearMissCheck(e, 40, 26, 'car', true, 0.016);
    out.clean = { n: g.nearMisses, combo: g.combo, score: g.score };
    // Same target again immediately: per-target cooldown blocks it.
    g.nearMissCheck(e, 10, 26, 'car', true, 0.016); g.nearMissCheck(e, 40, 26, 'car', true, 0.016);
    out.afterCooldownBlock = g.nearMisses;
    // Contact: entering then touching cancels.
    const f = {};
    g.nearMissCheck(f, 10, 26, 'car', true, 0.016); g.nearMissCheck(f, -2, 26, 'car', true, 0.016); g.nearMissCheck(f, 40, 26, 'car', true, 0.016);
    out.afterContact = g.nearMisses;
    // A crash while inside the zone cancels.
    const h = {};
    g.nearMissCheck(h, 10, 26, 'car', true, 0.016); g.crashes++; g.nearMissCheck(h, 40, 26, 'car', true, 0.016);
    out.afterCrash = g.nearMisses;
    // Not eligible (too slow / not dashing past a ped): nothing.
    const k = {};
    g.nearMissCheck(k, 10, 16, 'ped', false, 0.016); g.nearMissCheck(k, 40, 16, 'ped', false, 0.016);
    out.afterIneligible = g.nearMisses;
    // Dash near miss is worth double.
    const before = g.score; g.combo = 0;
    const m = {}; g.player.dashT = 0.1;
    g.nearMissCheck(m, 5, 16, 'ped', true, 0.016); g.player.dashT = 0; g.nearMissCheck(m, 40, 16, 'ped', true, 0.016);
    out.dashPts = g.score - before; out.dashMisses = g.dash.misses;
    return out;
  });
  check(nm.pendingAfterEnter === true, 'entering the danger zone arms a near miss');
  check(nm.clean.n === 1 && nm.clean.combo === 1 && nm.clean.score === Math.round(T.nearMiss.points.car * 1.1), `clean pass past a car awards near miss (+${nm.clean.score}, combo ${nm.clean.combo})`);
  check(nm.afterCooldownBlock === 1, 'same car cannot be farmed during its cooldown');
  check(nm.afterContact === 1, 'touching the car cancels the near miss');
  check(nm.afterCrash === 1, 'crashing while in the zone cancels the near miss');
  check(nm.afterIneligible === 1, 'walking slowly past a pedestrian gives nothing');
  check(nm.dashPts === Math.round(T.nearMiss.points.ped * T.nearMiss.dashMult * 1.1) && nm.dashMisses >= 1, `dash near miss is worth double (+${nm.dashPts})`);

  // Real geometry: Car.gap matches the oriented-box distance.
  const gap = await ev(() => {
    const c = PD.game.cars[0];
    const side = { x: c.x - c.dy * (c.hw + 13 + 10), y: c.y + c.dx * (c.hw + 13 + 10), r: 13 };
    const nose = { x: c.x + c.dx * (c.hl + 13 + 5), y: c.y + c.dy * (c.hl + 13 + 5), r: 13 };
    return { side: c.gap(side), nose: c.gap(nose), inside: c.gap({ x: c.x, y: c.y, r: 13 }) };
  });
  check(Math.abs(gap.side - 10) < 0.01 && Math.abs(gap.nose - 5) < 0.01 && gap.inside < 0, `car clearance geometry (side ${gap.side.toFixed(1)}, nose ${gap.nose.toFixed(1)})`);

  // ---------- Clean dash bonus ----------
  const cd2 = await ev(() => {
    const g = PD.game, p = g.player;
    const n = g.cleanDashes, s = g.score;
    g.dash = { misses: 2, crashes: g.crashes, evalT: 0.01 };
    p.events = { dashed: false, denied: false, ready: false, dashEnded: false };
    g.dashEvents(0.05);
    const ok = { n: g.cleanDashes - n, pts: g.score - s };
    // A dash that crashed gets nothing.
    g.dash = { misses: 2, crashes: g.crashes - 1, evalT: 0.01 };
    g.dashEvents(0.05);
    ok.afterCrashN = g.cleanDashes - n;
    return ok;
  });
  check(cd2.n === 1 && cd2.pts > 0, `clean dash with near misses earns a bonus (+${cd2.pts})`);
  check(cd2.afterCrashN === 1, 'a dash that crashed earns no clean-dash bonus');

  // ---------- Combo multiplier, crash break, HUD ----------
  const cm = await ev(() => {
    const g = PD.game; g.combo = 0; g.addCombo(5);
    return { mult: g.comboMult, capped: (g.addCombo(50), g.comboMult) };
  });
  check(Math.abs(cm.mult - 1.5) < 1e-9 && cm.capped === T.combo.maxMult, `combo multiplier x${cm.mult} at 5, capped at x${cm.capped}`);
  await unfreeze();
  check(await until(() => !document.getElementById('hud-combo').classList.contains('hidden') && /x2\.0/.test(document.getElementById('hud-combo-mult').textContent)), 'HUD shows combo meter');
  await ev(() => { const p = PD.game.player; p.hitCd = 0; PD.game.crash(300, 'wall'); });
  check(await until(() => PD.game.combo === 0), 'crash breaks the combo');
  check(await until(() => document.getElementById('hud-combo').classList.contains('hidden')), 'HUD hides combo meter after break');
  await ev(() => { PD.game.addCombo(2); PD.game.comboT = 0.2; });
  check(await until(() => PD.game.combo === 0, null, 2000), 'combo drains away after the window');

  // ---------- Delivery uses combo multiplier ----------
  await ev(() => { const g = PD.game, d = g.map.depot, p = g.player; p.packages.length = 0; g.loose.length = 0; p.x = d.x; p.y = d.y; p.vx = p.vy = 0; p.stun = 0; });
  await until(() => PD.game.player.packages.length >= 2, null, 4000);
  const del = await ev(() => {
    const g = PD.game, p = g.player;
    g.update = () => {}; // freeze while measuring
    const a = p.packages[0], b = p.packages[1];
    a.health = b.health = 100; a.pickedAt = b.pickedAt = g.t; a.type = b.type = 'standard'; g.streak = 0; g.combo = 0;
    let s = g.score; g.deliver(a); const plain = g.score - s;
    g.streak = 0; g.combo = 8; s = g.score; g.deliver(b); const boosted = g.score - s;
    delete g.update;
    return { plain, boosted };
  });
  check(del.boosted > del.plain * 1.6, `delivery with combo pays more (${del.plain} -> ${del.boosted})`);

  // Results show the new stats.
  await ev(() => { PD.game.time = 0.05; });
  await until(() => !document.getElementById('screen-results').classList.contains('hidden'), null, 6000);
  const stats = await ev(() => document.getElementById('res-stats').textContent);
  check(/Near misses/.test(stats) && /Best combo/.test(stats) && /Clean dashes/.test(stats), 'results screen lists near misses, clean dashes and best combo');
  await t.done('skill.test');
})().catch((e) => { console.error('Test crashed:', e); process.exit(1); });
