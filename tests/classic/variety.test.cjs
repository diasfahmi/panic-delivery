// Phase 4: package types (fragile / heavy / oversized), screen-shake setting, feedback polish.
const { openGame } = require('./helpers.cjs');

(async () => {
  const t = await openGame();
  const { page, check, until, ev, freeze, unfreeze, start } = t;
  await start();
  const T = await ev(() => PD.TUNE);

  // ---------- Type mix ----------
  const mix = await ev(() => {
    const d = PD.game.map.destinations[0], c = {};
    for (let i = 0; i < 1000; i++) { const k = PD.makePackage(d, 0, '#fff').type; c[k] = (c[k] || 0) + 1; }
    return c;
  });
  check(['standard', 'fragile', 'heavy', 'oversized'].every((k) => mix[k] > 100), `all package types appear (${JSON.stringify(mix)})`);

  // Simulations on an open map (no walls) with the real Player code.
  const sim = await ev(() => {
    const open = { collideCircle: () => null, get: () => PD.T.SIDEWALK };
    const d = PD.game.map.destinations[0];
    const mk = (type) => PD.makePackage(d, 0, '#fff', type);
    const loaded = (type) => { const p = new PD.Player(0, 0); p.packages = [mk(type), mk('standard'), mk('standard')]; return p; };
    const topSpeed = (type) => { const p = loaded(type); for (let i = 0; i < 120; i++) p.update(1 / 60, { x: 1, y: 0 }, false, open); return p.vx; };
    const dashDist = (type) => { const p = loaded(type); p.update(1 / 60, { x: 1, y: 0 }, true, open); for (let i = 0; i < 40; i++) p.update(1 / 60, { x: 1, y: 0 }, false, open); return p.x; };
    // Time to reverse from full speed right to moving left at 100px/s.
    const turn = (type) => { const p = loaded(type); for (let i = 0; i < 120; i++) p.update(1 / 60, { x: 1, y: 0 }, false, open); let n = 0; while (p.vx > -100 && n < 600) { p.update(1 / 60, { x: -1, y: 0 }, false, open); n++; } return n / 60; };
    const drift = (type) => { const p = loaded(type); for (let i = 0; i < 120; i++) p.update(1 / 60, { x: 0, y: 0 }, false, open, { wind: { x: 70, y: 0 } }); return p.x; };
    const radius = (type) => { const p = loaded(type); p.update(1 / 60, { x: 0, y: 0 }, false, open); return p.r; };
    const out = {};
    for (const k of ['standard', 'heavy', 'oversized']) out[k] = { top: topSpeed(k), dash: dashDist(k), turn: turn(k), drift: drift(k), r: radius(k) };
    return out;
  });
  const S = sim.standard, H = sim.heavy, O = sim.oversized;
  check(H.top < S.top - 20, `heavy: slower top speed (${H.top.toFixed(0)} vs ${S.top.toFixed(0)}px/s)`);
  check(H.dash < S.dash * 0.92, `heavy: shorter dash (${H.dash.toFixed(0)} vs ${S.dash.toFixed(0)}px)`);
  check(H.turn > S.turn * 1.2, `heavy: sluggish turning (${H.turn.toFixed(2)}s vs ${S.turn.toFixed(2)}s)`);
  check(O.r > S.r, `oversized: wider body (r ${O.r} vs ${S.r})`);
  check(O.turn > S.turn * 1.2, `oversized: wide turns (${O.turn.toFixed(2)}s vs ${S.turn.toFixed(2)}s)`);
  check(O.drift > S.drift * 1.5, `oversized: catches the wind (${O.drift.toFixed(0)} vs ${S.drift.toFixed(0)}px drift)`);

  // ---------- Damage ----------
  await freeze();
  const dmg = await ev(() => {
    const g = PD.game, p = g.player, d = g.map.destinations[0];
    const runs = { fragile: 0, standard: 0, heavy: 0 };
    for (let i = 0; i < 20; i++) {
      p.packages = ['fragile', 'standard', 'heavy'].map((k) => { const x = PD.makePackage(d, 0, '#fff', k); x.health = 1000; return x; });
      p.hitCd = 0; g.crash(240, 'wall');
      for (const x of p.packages) runs[x.type] += 1000 - x.health;
    }
    p.packages = []; g.loose.length = 0;
    return runs;
  });
  check(dmg.fragile > dmg.standard * 1.3 && dmg.standard > dmg.heavy * 1.5, `crash damage: fragile ${dmg.fragile.toFixed(0)} > standard ${dmg.standard.toFixed(0)} > heavy ${dmg.heavy.toFixed(0)}`);
  const chip = await ev(() => {
    const g = PD.game, p = g.player, d = g.map.destinations[0];
    p.packages = [PD.makePackage(d, 0, '#fff', 'fragile'), PD.makePackage(d, 0, '#fff', 'heavy')];
    g.combo = 3; const c0 = g.crashes; p.chipCd = 0;
    g.chip(90);
    const r = { fragile: p.packages[0].health, heavy: p.packages[1].health, crashes: g.crashes - c0, combo: g.combo };
    p.packages = [];
    return r;
  });
  check(chip.fragile < 100 && chip.heavy === 100, `small bump chips only fragile packages (fragile ${chip.fragile.toFixed(1)}%, heavy ${chip.heavy}%)`);
  check(chip.crashes === 0 && chip.combo === 3, 'a chip is not a crash and keeps the combo');

  // ---------- Delivery bonuses ----------
  const bonus = await ev(() => {
    const g = PD.game, p = g.player, d = g.map.destinations[0];
    const pay = (type, health) => {
      const k = PD.makePackage(d, g.t, '#fff', type); k.health = health; p.packages = [k];
      g.streak = 0; g.combo = 0; const s = g.score; g.deliver(k); return g.score - s;
    };
    const r = { std: pay('standard', 100), pristine: pay('fragile', 100), cracked: pay('fragile', 70), heavy: pay('heavy', 100), over: pay('oversized', 100), pristineCount: g.pristine };
    return r;
  });
  // Fresh package: full speed bonus (120). Each delivery first adds combo points, so x1.2 from zero combo.
  const cm = 1 + T.combo.deliveryGain * T.combo.step;
  const pay = (h, extra = 0) => Math.round((100 + h * 1.5 + 120 + extra) * cm);
  check(bonus.std === pay(100), `standard delivery pays base (${bonus.std})`);
  check(bonus.pristine === pay(100, T.packages.fragile.pristineBonus), `pristine fragile pays +${T.packages.fragile.pristineBonus} (${bonus.pristine})`);
  check(bonus.cracked === pay(70), `cracked fragile gets no bonus (${bonus.cracked})`);
  check(bonus.heavy === pay(100, T.packages.heavy.bonus) && bonus.over === pay(100, T.packages.oversized.bonus), `heavy/oversized pay a bonus (${bonus.heavy}, ${bonus.over})`);
  check(bonus.pristineCount === 1, 'pristine fragile deliveries are counted');

  // ---------- HUD: type badge + score pops ----------
  await ev(() => { const g = PD.game, p = g.player, d = g.map.destinations[0]; p.packages = [PD.makePackage(d, g.t, '#ff4d6d', 'fragile'), PD.makePackage(d, g.t, '#4cc9f0', 'heavy')]; });
  await unfreeze();
  check(await until(() => /FRAGILE/.test(document.getElementById('hud-packages').textContent) && /HEAVY/.test(document.getElementById('hud-packages').textContent)), 'HUD package cards show type badges');
  await ev(() => { const g = PD.game, p = g.player; const z = p.packages[0].dest.zone; p.x = z.x; p.y = z.y; p.vx = p.vy = 0; });
  check(await until(() => document.querySelectorAll('#hud-pops span').length > 0), 'delivery pops +points from the score card');
  // A dropped heavy box stays heavy.
  const loose = await ev(() => { const g = PD.game, p = g.player, d = g.map.destinations[1]; p.packages = [PD.makePackage(d, g.t, '#fff', 'heavy')]; p.hitCd = 0; g.crash(400, 'wall'); return g.loose.map((l) => l.pkg.type); });
  check(loose.includes('heavy'), 'knocked-off packages keep their type');
  await ev(() => { PD.game.loose.length = 0; PD.game.player.packages = []; });

  // ---------- Stars threshold ----------
  const stars = await ev(() => {
    const g = PD.game, out = [];
    for (const s of [PD.TUNE.scoring.threeStars - 1, PD.TUNE.scoring.threeStars]) {
      g.state = 'playing'; g.score = s; g.time = 0; g.finish(true); out.push(g.results.stars); g.state = 'playing';
    }
    return out;
  });
  check(stars[0] === 2 && stars[1] === 3, `3 stars from ${T.scoring.threeStars} points (got ${stars.join(' / ')})`);

  // ---------- Screen-shake setting ----------
  await ev(() => PD.game.start());
  await until(() => PD.game.state === 'playing');
  const levels = await ev(() => {
    const out = {};
    for (const lvl of ['off', 'low', 'normal', 'high']) { PD.Settings.shake = lvl; const f = new PD.FX(); f.shake(10); out[lvl] = f.shakeMag; }
    return out;
  });
  check(levels.off === 0 && levels.low < levels.normal && levels.normal < levels.high, `shake scales with setting (${JSON.stringify(levels)})`);
  await page.keyboard.press('KeyP'); await until(() => PD.game.state === 'paused');
  await ev(() => { PD.Settings.shake = 'normal'; });
  await page.click('#screen-pause .setting-shake');
  const label = await page.textContent('#screen-pause .setting-shake');
  check(label === 'Screen shake: HIGH', `pause menu button cycles the setting (${label})`);
  await page.click('#screen-pause .setting-shake');
  await page.reload();
  await page.waitForFunction(() => window.PD && PD.game);
  const persisted = await ev(() => ({ v: PD.Settings.shake, label: document.querySelector('#screen-start .setting-shake').textContent }));
  check(persisted.v === 'off' && persisted.label === 'Screen shake: OFF', 'setting is saved and restored after reload');
  await ev(() => { PD.Settings.shake = 'normal'; });

  // ---------- Soak with every package type ----------
  await start();
  await ev(() => { const g = PD.game, d = g.map.depot, p = g.player; p.x = d.x; p.y = d.y; });
  const keys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'];
  for (let i = 0; i < 30; i++) { const k = keys[Math.floor(Math.random() * 5)]; await page.keyboard.down(k); await page.waitForTimeout(150); await page.keyboard.up(k); }
  check(await ev(() => PD.game.state === 'playing' || PD.game.state === 'ending' || PD.game.state === 'results'), 'random play with mixed cargo runs without trouble');
  await t.done('variety.test');
})().catch((e) => { console.error('Test crashed:', e); process.exit(1); });
