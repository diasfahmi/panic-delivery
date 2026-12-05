// Phase 3 end-to-end test: the living city in the built game (headless Chrome, software WebGL).
// Traffic, rival couriers, pedestrians, collisions and their reactions (bubbles, sounds, fines),
// customer twists through the real UI, phone calls, draw-call budget, mobile sanity.
// Screenshots go to SHOTS_DIR when set (for visual review), never into the repo.
const path = require('path');
const { serve, launch, openPage, checker, until } = require('./helpers.cjs');

const PORT = 5194, URL = `http://localhost:${PORT}/`;
const SHOTS = process.env.SHOTS_DIR || null;
const { check, summary } = checker('city.test (3D)');

(async () => {
  const server = await serve(PORT);
  const browser = await launch();
  const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };
  try {
    const { page, errors } = await openPage(browser, URL, { init: () => { if (!sessionStorage.getItem('kept')) { localStorage.clear(); sessionStorage.setItem('kept', '1'); } } });
    const ev = (fn, arg) => page.evaluate(fn, arg);
    const counts = () => ev(() => ({ ...PD3.game.counts }));
    const npcs = () => ev(() => PD3.debug.npcs());

    // ---------------------------------------------------------------- the city is alive
    let n = await npcs();
    const kinds = n.vehicles.reduce((m, v) => { m[v.kind] = (m[v.kind] || 0) + 1; return m; }, {});
    check(kinds.car >= 6 && kinds.moto >= 6, `cars and motorbikes on the road (${JSON.stringify(kinds)})`);
    check(new Set(n.vehicles.filter((v) => v.kind === 'rival').map((v) => v.company)).size === 3, 'rival couriers from three fictional companies');
    check(n.peds.length >= 40 && n.peds.some((p) => p.idle), `pedestrians walking + residents at their gates (${n.peds.length})`);
    check(Object.values(n.depots).every((d) => d && Number.isFinite(d.x)), 'every rival company has a roadside depot');
    const at0 = n.vehicles.map((v) => [v.x, v.z]);
    await page.waitForTimeout(1200);
    n = await npcs();
    check(n.vehicles.filter((v, i) => Math.hypot(v.x - at0[i][0], v.z - at0[i][1]) > 1).length > n.vehicles.length / 2, 'traffic moves behind the start screen (attract mode)');

    await page.click('#btn-start');
    check(await until(page, () => PD3.game.state === 'playing' && PD3.debug.audio().ready), 'game starts');
    const st = await ev(() => { PD3.game.gfx.renderer.render(PD3.game.gfx.scene, PD3.game.gfx.camera); return PD3.debug.stats(); });
    check(st.calls < 150, `draw calls with the city's NPCs stay in the mobile budget (${st.calls})`);
    check(errors.length === 0, `no errors so far${errors.length ? ': ' + errors.join(' | ') : ''}`);

    // ---------------------------------------------------------------- riding into a parked car
    const car = await ev(() => {
      const v = PD3.game.traffic.vehicles.find((o) => o.kind === 'car' && !o.onCurve && o.piece.len - o.s > 8 && o.s > 12);
      v.stop = 8; v.speed = 0;
      PD3.debug.teleport(v.x - v.dx * 9, v.z - v.dz * 9, v.heading);
      return { id: v.id };
    });
    const c0 = await counts();
    await ev(() => PD3.debug.step(1.6, { throttle: 1 }));
    const c1 = await counts();
    check((c1['npc:hit'] || 0) > (c0['npc:hit'] || 0) && (c1.crash || 0) > (c0.crash || 0), 'riding into a car is a crash');
    const hitLines = ['Woy! Liat-liat dong!', 'Mobil saya baru dicuci!', 'Astaga, Mas!', 'Punya mata nggak sih?!', 'Bayar body repair ya!'];
    check(await until(page, (L) => PD3.debug.npcs().bubbles.some((b) => L.includes(b)) && [...document.querySelectorAll('#bubbles .npc-say')].some((e) => !e.classList.contains('hidden')), hitLines),
      `the driver shouts in a speech bubble ("${(await npcs()).bubbles.join(' / ')}")`);
    const pos = await ev((id) => { const v = PD3.game.traffic.vehicles.find((o) => o.id === id), b = PD3.game.bike; return Math.min(...PD3.game.traffic.circles(v).map(([x, z]) => Math.hypot(b.x - x, b.z - z))); }, car.id);
    check(pos > 1.4, `the bike is pushed out of the car (${pos.toFixed(2)} m from its centre)`);
    await shot(page, 'c1-hit-car');

    // ---------------------------------------------------------------- blocking a car: it honks
    const c2 = await counts();
    await ev(() => {
      const v = PD3.game.traffic.vehicles.find((o) => o.kind === 'car' && !o.onCurve && o.piece.len - o.s > 30 && o.stop <= 0);
      v.speed = 5;
      PD3.debug.teleport(v.x + v.dx * 14, v.z + v.dz * 14, v.heading);
    });
    await ev(() => PD3.debug.step(4));
    const c3 = await counts();
    check((c3['npc:honk'] || 0) > (c2['npc:honk'] || 0) && (c3['sfx:carHorn'] || 0) > (c2['sfx:carHorn'] || 0), 'a car stuck behind the stopped courier honks (car horn sound)');

    // ---------------------------------------------------------------- a rival overtakes
    const over = await ev(() => {
      const G = PD3.game, tr = G.traffic, all = tr.vehicles.slice();
      const rival = all.find((v) => v.kind === 'rival');
      const e = tr.graph.edges.filter((x) => x.len > 55).sort((p, q) => q.len - p.len)[0];
      Object.assign(rival, { e, piece: tr.straight(e), onCurve: false, s: 0, speed: rival.max, shift: 0, wantShift: 0, goal: null, stop: 0, passing: null, overtook: false });
      rival.f = tr.chooseNext(rival);
      tr.vehicles.splice(0, tr.vehicles.length, rival); // just the two of us on this road
      const p = tr.graph.lanePoint(e, 16);
      PD3.debug.teleport(p.x, p.z, Math.atan2(e.dx, e.dz));
      let got = false;
      for (let i = 0; i < 60 * 8 && !got; i++) {
        G.bike.vx = e.dx * 3; G.bike.vz = e.dz * 3; // a slow, tired courier
        got = G.simStep(1 / 60, {}).includes('npc:overtake');
      }
      tr.vehicles.splice(0, tr.vehicles.length, ...all);
      return { got, bubbles: PD3.debug.npcs().bubbles };
    });
    check(over.got, 'a rival courier overtakes the slow player');
    check(over.bubbles.some((b) => /Bang|Bos|ngebut|Order|kurir/.test(b)), `and taunts them ("${over.bubbles.join(' / ')}")`);

    // ---------------------------------------------------------------- pedestrians
    await ev(() => { PD3.game.profile.money = 20000; });
    const ped = await ev(() => {
      const G = PD3.game, col = G.world.collision;
      const p = G.peds.peds.find((q) => !q.idle && !q.down && [1, 2, 3, 4, 5, 6, 7].every((k) => !col.overlaps(q.x - k, q.z, 0.8)));
      Object.assign(p, { state: 'dodge', timer: 5, vx: 0, vz: 0 }); // pinned: can't get away
      PD3.debug.teleport(p.x - 6, p.z, Math.PI / 2);
      return { id: p.id };
    });
    // Let a frame render so the audio listener (the camera) has followed the teleport.
    await until(page, () => { const L = PD3.game.audio.listener, b = PD3.game.bike; return Math.hypot(L.x - b.x, L.z - b.z) < 20; });
    await ev(() => PD3.debug.step(1.2, { throttle: 1 }));
    const pc = await counts();
    check(pc['ped:hit'] >= 1 && await ev((id) => PD3.game.peds.peds.find((p) => p.id === id).down, ped.id), 'hitting a pedestrian knocks them over');
    check(await ev(() => PD3.game.profile.money) === 15000, 'and costs Rp 5.000 ganti rugi');
    check(await until(page, () => /Ganti rugi/.test(document.getElementById('hud-toast').textContent)), 'with a toast saying so');
    check(pc['sfx:pedOof'] >= 1, 'an "aduh!" sound plays');
    await ev(() => PD3.debug.step(3.2));
    check(await ev((id) => !PD3.game.peds.peds.find((p) => p.id === id).down, ped.id) && ((await counts())['ped:getUp'] || 0) >= 1, 'they get up again, grumbling');
    // a fast bike makes people jump aside
    const dodged = await ev(() => {
      const G = PD3.game, col = G.world.collision;
      const p = G.peds.peds.find((q) => !q.idle && !q.down && q.state === 'walk' && [2, 4, 6, 8, 10, 12, 14].every((k) => !col.overlaps(q.x - k, q.z, 0.8)));
      const before = G.counts['ped:dodge'] || 0;
      p.lineCd = 0;
      PD3.debug.teleport(p.x - 14, p.z, Math.PI / 2);
      G.bike.vx = 14;
      for (let i = 0; i < 60; i++) { G.bike.vx = Math.max(G.bike.vx, 13); G.simStep(1 / 60, { throttle: 1 }); }
      return (G.counts['ped:dodge'] || 0) > before;
    });
    check(dodged, 'pedestrians jump out of the way of a speeding bike');

    // ---------------------------------------------------------------- customer twists through the UI
    const jobs = () => ev(() => PD3.debug.jobs());
    const takeJob = async (twist) => {
      await ev((t) => { PD3.debug.offers(['regular'], 5, t); PD3.game.jobs.accept(PD3.game.jobs.offers[0].id); PD3.game.pickUp(); }, twist);
      return (await jobs()).active[0];
    };
    const goStand = async () => { const j = (await jobs()).active[0]; await ev((s) => PD3.debug.teleport(s.x, s.z, 0), j.stand); return j; };

    // absent -> neighbour
    let j = await takeJob('absent');
    await goStand();
    check(await until(page, () => !PD3.game.markers.customer.visible), 'nobody waits at the door of an empty house');
    await page.keyboard.press('KeyE');
    check(await until(page, () => PD3.game.state === 'dialog'), 'E: knock on the door');
    let dlg = await ev(() => ({ name: document.getElementById('dlg-name').textContent, line: document.getElementById('dlg-line').textContent, choices: [...document.querySelectorAll('#dlg-choices .choice')].map((b) => b.textContent) }));
    check(/^Rumah /.test(dlg.name) && dlg.choices.length === 3 && /Telepon/.test(dlg.choices[0]) && /tetangga/.test(dlg.choices[1]), `nobody home: phone / neighbour / gate (${dlg.choices.join(' | ')})`);
    await shot(page, 'c2-absent');
    await page.keyboard.press('Digit2');
    check(await until(page, () => PD3.game.state === 'playing'), 'leave it with the neighbour: back on the bike');
    const j2 = (await jobs()).active[0];
    check(j2.title !== j.title && Math.hypot(j2.stand.x - j.stand.x, j2.stand.z - j.stand.z) < 46, `new address next door (${j2.title})`);
    check(await until(page, (t) => document.getElementById('hud-toast').textContent.includes(t), j2.title), 'a toast names the neighbour\'s address');
    await goStand();
    await page.keyboard.press('KeyE');
    check(await until(page, () => PD3.game.state === 'dialog' && document.getElementById('dlg-name').textContent === 'Tetangga sebelah'), 'the neighbour answers');
    await page.keyboard.press('Digit1');
    check(await until(page, () => PD3.game.state === 'result'), 'delivered to the neighbour');
    check(await ev(() => PD3.game.lastResult.ok && PD3.game.lastResult.rating <= 4 && [...document.querySelectorAll('#res-lines td')].some((td) => td.textContent === 'Dititip ke tetangga')), 'result notes "Dititip ke tetangga" (rating max 4)');
    await page.keyboard.press('Enter');
    await until(page, () => PD3.game.state === 'playing');

    // wait a moment -> handoff
    await takeJob('wait');
    await goStand();
    await page.keyboard.press('KeyE');
    await until(page, () => PD3.game.state === 'dialog');
    const r0 = (await jobs()).active[0].remaining;
    await page.keyboard.press('Digit1');
    check(await until(page, () => PD3.game.dialog.stage === 'final' && PD3.game.state === 'dialog'), '"Siap, saya tunggu": the customer comes back for the handoff');
    check((await jobs()).active[0].remaining <= r0 - 19, 'waiting cost time');
    await page.keyboard.press('Digit1');
    check(await until(page, () => PD3.game.state === 'result'), 'then the delivery completes');
    await page.keyboard.press('Enter');
    await until(page, () => PD3.game.state === 'playing');

    // moved: a phone call on the way
    const jm = await takeJob('moved');
    await ev(() => PD3.debug.teleport(PD3.game.plan.pickup.x, PD3.game.plan.pickup.z + 0.5, 0));
    await ev(() => { for (let i = 0; i < 80 && !PD3.game.counts['call:moved']; i++) PD3.debug.step(0.5); }); // ride until the phone rings
    const cm = await counts();
    check(cm['call:moved'] === 1 && cm['sfx:phoneRing'] >= 1, 'the customer phones with a new address (ringtone)');
    check(await until(page, () => /📞/.test(document.getElementById('hud-toast').textContent)), 'the call shows on screen');
    const jm2 = (await jobs()).active[0];
    check(jm2.title !== jm.title && (await jobs()).target.x === jm2.stand.x, `the target moves to the new address (${jm2.title})`);
    await shot(page, 'c3-call');

    check(errors.length === 0, `no console/page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);

    // ================================================================ mobile
    const m = await openPage(browser, URL, { viewport: { width: 844, height: 390 }, mobile: true });
    const mp = m.page;
    await mp.tap('#btn-start');
    check(await until(mp, () => PD3.game.state === 'playing'), 'mobile: game starts');
    await mp.evaluate(() => { const v = PD3.game.traffic.vehicles.find((o) => o.kind === 'car' && !o.onCurve && o.s > 12); PD3.debug.teleport(v.x - v.dx * 12, v.z - v.dz * 12, v.heading); PD3.game.bubbles.say(v, 'Tes bubble'); });
    const bub = await (async () => { await until(mp, () => [...document.querySelectorAll('#bubbles .npc-say')].some((e) => !e.classList.contains('hidden'))); return mp.evaluate(() => { const e = [...document.querySelectorAll('#bubbles .npc-say')].find((x) => !x.classList.contains('hidden')); if (!e) return null; const r = e.getBoundingClientRect(); return { w: r.width, top: r.top, left: r.left, right: r.right }; }); })();
    check(bub && bub.w > 40 && bub.left > 0 && bub.right < 844 && bub.top > 0 && bub.top < 390, `mobile: speech bubbles show over the NPC, on screen (${JSON.stringify(bub)})`);
    await shot(mp, 'c4-mobile');
    const ms = await mp.evaluate(() => PD3.debug.stats());
    check(ms.calls < 150, `mobile: draw calls in budget (${ms.calls})`);
    check(m.errors.length === 0, `no console/page errors on mobile${m.errors.length ? ': ' + m.errors.join(' | ') : ''}`);
    await m.ctx.close();
  } catch (e) {
    check(false, `test crashed: ${e.stack || e}`);
  } finally {
    await browser.close();
    server.kill();
    summary();
  }
})();
