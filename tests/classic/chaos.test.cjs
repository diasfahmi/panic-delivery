// Phase 3: chaos events and living NPCs.
const { openGame } = require('./helpers.cjs');

(async () => {
  const t = await openGame();
  const { page, check, until, ev, freeze, unfreeze, start } = t;
  await start();
  const T = await ev(() => PD.TUNE);
  const home = () => ev(() => { const g = PD.game, p = g.player, d = g.map.depot; p.x = d.x; p.y = d.y + 140; p.vx = p.vy = 0; p.stun = p.spin = 0; p.hitCd = 0; });

  // ---------- Scheduler: simulate a whole shift deterministically ----------
  await freeze();
  const sched = await ev(() => {
    const g = PD.game, c = new PD.Chaos(g), C = PD.TUNE.chaos;
    g.chaos.stop(); g.chaos = c;
    const log = []; let maxConcurrent = 0, prevPhase = null;
    g.time = PD.LEVEL.time;
    for (let s = 0; s < PD.LEVEL.time; s += 0.05) {
      g.time -= 0.05; c.update(0.05);
      const cur = c.current;
      maxConcurrent = Math.max(maxConcurrent, cur ? 1 : 0);
      const ph = cur ? `${cur.name}:${cur.phase}` : 'idle';
      if (ph !== prevPhase) { log.push({ at: +(PD.LEVEL.time - g.time).toFixed(2), left: +g.time.toFixed(2), ph }); prevPhase = ph; }
    }
    c.stop();
    return { log, count: c.count, history: c.history, maxConcurrent, C };
  });
  const firstWarn = sched.log.find((l) => l.ph.endsWith(':warning'));
  check(firstWarn && firstWarn.at >= sched.C.firstDelay - 0.06, `first event not before ${sched.C.firstDelay}s (warned at ${firstWarn && firstWarn.at}s)`);
  check(sched.count >= 3, `a full shift gets several events (${sched.count}: ${sched.history.join(', ')})`);
  check(sched.maxConcurrent <= 1, 'never more than one event at a time');
  let warnOk = true, gapOk = true, noRepeat = true, lateOk = true, lastEnd = null;
  for (let i = 0; i < sched.log.length; i++) {
    const l = sched.log[i];
    if (l.ph.endsWith(':active')) {
      const w = sched.log[i - 1];
      if (!w || !w.ph.endsWith(':warning') || w.ph.split(':')[0] !== l.ph.split(':')[0] || Math.abs(l.at - w.at - sched.C.warn) > 0.11) warnOk = false;
    }
    if (l.ph.endsWith(':warning')) {
      if (lastEnd !== null && l.at - lastEnd < sched.C.gap[0] - 0.06) gapOk = false;
      if (l.left < sched.C.minTimeLeft) lateOk = false;
    }
    if (l.ph === 'idle' && i > 0) lastEnd = l.at;
  }
  for (let i = 1; i < sched.history.length; i++) if (sched.history[i] === sched.history[i - 1]) noRepeat = false;
  check(warnOk, `every event is announced ${sched.C.warn}s before it starts`);
  check(gapOk, `quiet gap of at least ${sched.C.gap[0]}s between events`);
  check(noRepeat, 'the same event never happens twice in a row');
  check(lateOk, `no new event in the last ${sched.C.minTimeLeft}s`);
  await ev(() => { PD.game.chaos = new PD.Chaos(PD.game); PD.game.time = 140; });
  await unfreeze();

  // ---------- HUD banner: warning -> active -> hidden ----------
  await home();
  await ev(() => { PD.game.chaos.trigger('wind'); });
  const banner = () => ev(() => ({ hidden: document.getElementById('hud-event').classList.contains('hidden'), tag: document.getElementById('hud-event-tag').textContent, title: document.getElementById('hud-event-title').textContent }));
  let b = await banner();
  check(!b.hidden && b.tag === 'INCOMING!' && b.title === 'WINDY DAY', `warning banner shows (${b.tag} ${b.title})`);
  check(await until(() => PD.game.chaos.active, null, 4000), 'event becomes active after the warning');
  b = await banner();
  check(b.tag === 'CHAOS EVENT', 'banner switches to active state');

  // ---------- Windy Day ----------
  await home();
  const w0 = await ev(() => ({ x: PD.game.player.x, y: PD.game.player.y }));
  await until(() => Math.hypot(PD.game.wind.x, PD.game.wind.y) > PD.TUNE.chaos.events.wind.strength * 0.9, null, 3000);
  await page.waitForTimeout(1200);
  const w1 = await ev(() => ({ x: PD.game.player.x, y: PD.game.player.y, wx: PD.game.wind.x, wy: PD.game.wind.y }));
  const drift = ((w1.x - w0.x) * w1.wx + (w1.y - w0.y) * w1.wy) / Math.hypot(w1.wx, w1.wy);
  check(drift > 15, `wind pushes an idle courier downwind (${drift.toFixed(0)}px)`);
  // Physics claim, tested on an open map (no walls): walking straight into a full-strength wind
  // still moves you forward, and the wind never pushes you faster than walking speed.
  const phys = await ev(() => {
    const open = { collideCircle: () => null, get: () => PD.T.SIDEWALK };
    const S = PD.TUNE.chaos.events.wind.strength, wind = { x: S, y: 0 };
    const p = new PD.Player(0, 0); p.packages = [{}, {}, {}]; // fully loaded = slowest
    for (let i = 0; i < 120; i++) p.update(1 / 60, { x: -1, y: 0 }, false, open, { wind });
    const against = -p.x;
    const q = new PD.Player(0, 0);
    for (let i = 0; i < 120; i++) q.update(1 / 60, { x: 0, y: 0 }, false, open, { wind });
    return { against, drift: q.x, driftSpeed: q.vx };
  });
  check(phys.against > 150, `walking into the wind still makes progress (${phys.against.toFixed(0)}px in 2s, fully loaded)`);
  check(phys.drift > 30 && phys.driftSpeed <= T.chaos.events.wind.strength + 0.01, `idle drift is gentle (${phys.driftSpeed.toFixed(0)}px/s max)`);
  await ev(() => { PD.game.chaos.current.t = 0.01; });
  check(await until(() => !PD.game.chaos.current && PD.game.wind.x === 0 && PD.game.wind.y === 0), 'wind stops when the event ends');
  check(await until(() => document.getElementById('hud-event').classList.contains('hidden')), 'banner hides after the event');

  // ---------- Banana Disaster ----------
  await home();
  const ban = await ev(() => {
    const g = PD.game; g.chaos.trigger('banana', true);
    const ev = g.chaos.current, map = g.map;
    const tooClose = ev.spawned.filter((o) => PD.dist(o.x, o.y, map.depot.x, map.depot.y) < 150 || map.destinations.some((b) => PD.dist(o.x, o.y, b.zone.x, b.zone.y) < 55));
    return { n: ev.spawned.length, slicks: ev.spawned.filter((o) => o.kind === 'slick').length, bananas: ev.spawned.filter((o) => o.kind === 'banana').length, falling: ev.spawned.filter((o) => o.z > 0).length, tooClose: tooClose.length };
  });
  check(ban.slicks >= 1 && ban.bananas >= 4, `banana disaster spawns slick patches (${ban.slicks}) and bananas (${ban.bananas})`);
  check(ban.falling === ban.bananas, 'bananas rain down from the sky');
  check(ban.tooClose === 0, 'nothing lands on the depot or delivery doors');
  check(await until(() => PD.game.chaos.current.spawned.every((o) => o.z === 0), null, 3000), 'bananas land');
  await ev(() => { const g = PD.game, s = g.chaos.current.spawned.find((o) => o.kind === 'slick'), p = g.player; p.x = s.x; p.y = s.y; p.vx = 120; p.vy = 0; p.stun = p.spin = 0; });
  check(await until(() => PD.game.player.grip <= PD.TUNE.chaos.events.banana.slickGrip + 1e-9), 'standing on banana goo makes you slide (low grip)');
  await ev(() => { PD.game.chaos.current.t = 0.01; });
  check(await until(() => !PD.game.chaos.current && !PD.game.obstacles.some((o) => o.event === 'banana')), 'banana mess is cleaned up when the event ends');

  // ---------- Angry Customer ----------
  await home();
  const ang = await ev(() => {
    const g = PD.game; g.peds.forEach((n) => { if (n.angry) n.calmDown(); });
    g.chaos.trigger('angry', true);
    const n = g.chaos.current && g.chaos.current.npc;
    return n ? { ok: true, d: PD.dist(n.x, n.y, g.player.x, g.player.y), state: n.state } : { ok: false };
  });
  check(ang.ok && ang.state === 'angry', 'angry customer event picks a pedestrian and makes them angry');
  // Hold the courier still and let them approach.
  await ev(() => { const g = PD.game, n = g.chaos.current.npc, p = g.player; n.x = p.x + 150; n.y = p.y; });
  await page.waitForTimeout(500);
  const chase = await ev(() => { const g = PD.game, n = g.chaos.current && g.chaos.current.npc; return n ? PD.dist(n.x, n.y, g.player.x, g.player.y) : -1; });
  check(chase >= 0 && chase < 150, `angry customer chases the courier (150 -> ${chase.toFixed(0)}px)`);
  check(T.npc.angrySpeed < 190, `chaser (${T.npc.angrySpeed}px/s) is slower than a loaded courier (195px/s)`);
  const s0 = await ev(() => ({ slaps: PD.game.slaps, crashes: PD.game.crashes }));
  await ev(() => { const g = PD.game, n = g.chaos.current.npc, p = g.player; p.hitCd = 0; n.x = p.x + 18; n.y = p.y; });
  check(await until((s) => PD.game.slaps > s, s0.slaps), 'getting caught = SLAP (counts as a crash)');
  check(await until(() => !PD.game.chaos.current && !PD.game.peds.some((n) => n.angry && n.angryReason === 'event')), 'customer calms down after the slap and the event ends');

  // ---------- Traffic Chaos ----------
  await home();
  const tr = await ev(() => {
    const g = PD.game, n0 = g.cars.length, cam = g.cam;
    g.chaos.trigger('traffic', true);
    const extra = g.chaos.current.cars;
    const onScreen = extra.filter((c) => c.x > cam.x - 40 && c.x < cam.x + PD.VW + 40 && c.y > cam.y - 40 && c.y < cam.y + PD.VH + 40).length;
    return { n0, n1: g.cars.length, extra: extra.length, onScreen, fast: extra.every((c) => c.cruise >= 160 && c.rush) };
  });
  check(tr.n1 === tr.n0 + tr.extra && tr.extra === T.chaos.events.traffic.cars, `traffic chaos adds ${tr.extra} rush-hour cars`);
  check(tr.onScreen === 0, 'extra cars spawn off-screen (no pop-in on the courier)');
  check(tr.fast, 'rush-hour cars are faster');
  await ev(() => { PD.game.chaos.current.t = 0.01; });
  await until(() => !PD.game.chaos.current);
  const notLeaving = await ev(() => PD.game.cars.filter((c) => c.rush && !c.leaving).length);
  check(notLeaving === 0, 'every rush-hour car is told to leave when the event ends');
  // Nudge them to the map edge (spread out so they don't queue behind each other).
  await ev(() => { const g = PD.game; g.cars.filter((c) => c.rush).forEach((c, i) => { if (c.dx) c.x = c.dx > 0 ? g.map.pw + 65 - i : -65 + i; if (c.dy) c.y = c.dy > 0 ? g.map.ph + 65 - i : -65 + i; }); });
  check(await until(() => !PD.game.cars.some((c) => c.rush), null, 5000), 'rush-hour cars drive off the map afterwards');

  // ---------- Pause freezes events ----------
  await ev(() => PD.game.chaos.trigger('wind', true));
  const tBefore = await ev(() => PD.game.chaos.current.t);
  await page.keyboard.press('KeyP'); await until(() => PD.game.state === 'paused');
  await page.waitForTimeout(600);
  const tPaused = await ev(() => PD.game.chaos.current.t);
  check(Math.abs(tPaused - tBefore) < 0.2, 'pausing freezes the event timer');
  await page.keyboard.press('KeyP'); await until(() => PD.game.state === 'playing');
  await ev(() => { PD.game.chaos.current.t = 0.01; });
  await until(() => !PD.game.chaos.current);

  // ---------- Living NPCs ----------
  const kinds = await ev(() => [...new Set(PD.game.peds.map((n) => n.kind))]);
  const allKinds = await ev(() => { const m = PD.game.map, s = m.randomTileOfType([PD.T.SIDEWALK]); return [...new Set(Array.from({ length: 300 }, () => new PD.Pedestrian(m, s.tx, s.ty).kind))]; });
  check(allKinds.length === 6, `six personalities exist (${allKinds.join(', ')})`);
  check(kinds.length >= 3, `a town has a mix of personalities (${kinds.join(', ')})`);
  const speeds = await ev(() => { const m = PD.game.map, s = m.randomTileOfType([PD.T.SIDEWALK]); const sp = (k) => new PD.Pedestrian(m, s.tx, s.ty, k).speed; return { jog: sp('jogger'), phone: sp('phone') }; });
  check(speeds.jog > speeds.phone * 1.8, `joggers run, phone-zombies shuffle (${speeds.jog.toFixed(0)} vs ${speeds.phone.toFixed(0)}px/s)`);
  // Surprise: zoom past a stroller.
  const sur = await ev(() => {
    const g = PD.game, m = g.map, s = m.randomTileOfType([PD.T.SIDEWALK], [{ x: g.player.x, y: g.player.y, r: 300 }]);
    const n = new PD.Pedestrian(m, s.tx, s.ty, 'stroller'); g.peds.push(n);
    const p = g.player; p.x = n.x - 50; p.y = n.y + 25; p.vx = 300; p.vy = 0; p.dashT = 0.3; p.stun = 0;
    g._test = n; return true;
  });
  check(sur && await until(() => PD.game._test.surpriseT > 0), 'pedestrians jump with surprise when the courier zooms by');
  // Nervous pedestrians dodge out of the way (open map, real Pedestrian code, fixed timestep).
  const dodge = await ev(() => {
    const open = { collideCircle: () => null, get: () => PD.T.SIDEWALK };
    const n = new PD.Pedestrian(open, 5, 5, 'nervous');
    const p = { x: n.x - 95, y: n.y + 12, vx: 300, vy: 0, r: 13, get speed() { return 300; } };
    const fake = { state: 'playing', player: p };
    let minD = Infinity;
    for (let i = 0; i < 60; i++) { p.x += p.vx / 60; n.update(1 / 60, fake); minD = Math.min(minD, PD.dist(p.x, p.y, n.x, n.y)); }
    return { dodges: n.dodges || 0, minD, contact: p.r + n.r };
  });
  check(dodge.dodges === 1, 'nervous pedestrians leap out of the way');
  check(dodge.minD > dodge.contact, `and the dodge avoids the collision (closest ${dodge.minD.toFixed(0)}px > ${dodge.contact}px)`);
  // Grumpy pedestrians may turn angry after being bumped.
  await ev(() => { PD.TUNE.npc.grumpyAngerChance = 1; PD.game.peds.forEach((n) => { if (n.angry) n.calmDown(); }); });
  await ev(() => {
    const g = PD.game, m = g.map, s = m.randomTileOfType([PD.T.SIDEWALK], [{ x: g.player.x, y: g.player.y, r: 300 }]);
    const n = new PD.Pedestrian(m, s.tx, s.ty, 'grumpy'); g.peds.push(n);
    n.knock(100, 0); n.timer = 0.05; g._test = n;
  });
  check(await until(() => PD.game._test.state === 'angry' && PD.game._test.angryReason === 'bump'), 'bumped grumpy pedestrian gets angry and gives chase');
  const maxA = await ev(() => { const g = PD.game; g.peds.slice(0, 5).forEach((n) => { if (g.canAnger()) n.becomeAngry(3, 'test'); }); return g.peds.filter((n) => n.angry).length; });
  check(maxA <= T.npc.maxAngry, `at most ${T.npc.maxAngry} angry pedestrians at once (got ${maxA})`);
  await ev(() => { PD.TUNE.npc.grumpyAngerChance = 0.6; PD.game.peds.forEach((n) => { if (n.angry) n.calmDown(); }); });
  // Bump reactions differ by personality.
  const lines = await ev(() => ['phone', 'jogger', 'tourist', 'grumpy'].map((k) => PD.PERSONALITIES[k].bump[0]));
  check(new Set(lines).size === 4, `bump lines vary by personality (${lines.join(' / ')})`);

  // ---------- Soak: every event back-to-back with random input ----------
  await home();
  const keys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'];
  for (const name of ['banana', 'angry', 'wind', 'traffic']) {
    await ev((n) => { const c = PD.game.chaos; if (c.current) c.finish(); c.trigger(n, true); PD.game.time = 120; }, name);
    for (let i = 0; i < 8; i++) { const k = keys[Math.floor(Math.random() * 5)]; await page.keyboard.down(k); await page.waitForTimeout(150); await page.keyboard.up(k); }
  }
  check(await ev(() => PD.game.state === 'playing'), 'game survives all events back-to-back');
  // Ending the shift mid-event cleans up.
  await ev(() => { PD.game.chaos.finish(); PD.game.chaos.trigger('wind', true); PD.game.time = 0.05; });
  await until(() => PD.game.state === 'results', null, 6000);
  check(await ev(() => !PD.game.chaos.current && PD.game.wind.x === 0), 'shift ending mid-event stops the event');
  const res = await ev(() => document.getElementById('res-stats').textContent);
  check(/Chaos events survived/.test(res) && /Slapped/.test(res), 'results show chaos stats');
  await t.done('chaos.test');
})().catch((e) => { console.error('Test crashed:', e); process.exit(1); });
