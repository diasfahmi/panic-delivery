// Phase 2 end-to-end test: the delivery loop in the built game (headless Chrome, software WebGL).
// Board -> accept -> pickup at the counter -> drive -> customer dialogue -> result -> wallet saved.
// Also: package handling + damage + sounds, COD change, tracking, music context, touch flow, layout.
// Screenshots go to SHOTS_DIR when set (for visual review), never into the repo.
const path = require('path');
const { serve, launch, openPage, checker, until } = require('./helpers.cjs');

const PORT = 5193, URL = `http://localhost:${PORT}/`;
const SHOTS = process.env.SHOTS_DIR || null;
const { check, summary } = checker('delivery.test (3D)');

(async () => {
  const server = await serve(PORT);
  const browser = await launch();
  const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };
  try {
    const { page, errors } = await openPage(browser, URL, { init: () => { if (!sessionStorage.getItem('kept')) { localStorage.clear(); sessionStorage.setItem('kept', '1'); } } });
    const ev = (fn, arg) => page.evaluate(fn, arg);
    const jobs = () => ev(() => PD3.debug.jobs());
    const counts = () => ev(() => ({ ...PD3.game.counts }));
    const go = (x, z, h = 0) => ev(([x, z, h]) => PD3.debug.teleport(x, z, h), [x, z, h]);

    await page.click('#btn-start');
    check(await until(page, () => PD3.game.state === 'playing' && PD3.debug.audio().ready), 'game starts with audio');
    check(await until(page, () => /Papan Order/.test(document.getElementById('hud-objective').textContent)), 'first objective: go to the order board');
    check(await until(page, () => PD3.debug.audio().music === 'roam'), 'free-roam music with no jobs');
    const opaque = () => { const c = document.getElementById('hud-minimap'); const d = c.getContext('2d').getImageData(c.width / 2 - 20, c.height / 2 - 20, 40, 40).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; };
    check(await until(page, `(${opaque})() > 1000`), `minimap is drawn (${await ev(opaque)} opaque pixels)`);
    check(await until(page, () => PD3.game.markers.beacon.visible && PD3.game.markers.beacon.position.distanceTo({ x: PD3.game.plan.board.x, y: 0, z: PD3.game.plan.board.z }) < 0.1), 'beacon marks the order board');

    // ---------------------------------------------------------------- board + accept
    const board = await ev(() => PD3.game.plan.board);
    await go(board.x + 2.5, board.z, -Math.PI / 2);
    check(await until(page, () => /papan order/.test(document.getElementById('hud-prompt').textContent)), 'prompt: "E: buka papan order"');
    await page.keyboard.press('KeyE');
    check(await until(page, () => PD3.game.state === 'board') && await page.isVisible('#scr-board'), 'E opens the order board');
    check((await page.$$('#board-cards .card')).length === 4, 'the board shows 4 orders');
    const first = (await jobs()).offers[0];
    check(first.type === 'regular', 'first order of the day is a regular package');
    await shot(page, 'd1-board');
    const t0 = (await jobs()).offers[0].timeLimit;
    await page.keyboard.press('Digit1');
    check(await until(page, () => (PD3.game.counts['accept:regular'] || 0) === 1 && (PD3.game.counts['sfx:jobAccept'] || 0) === 1), 'key 1 accepts the first order (stamp sound)');
    check((await page.$$('#board-cards .card')).length === 4 && /1\/3/.test(await page.textContent('#board-sub')), 'board refills; cargo shows 1/3 slots');
    await page.keyboard.press('Escape');
    check(await until(page, () => PD3.game.state === 'playing'), 'Esc closes the board');
    check(await until(page, () => /Loket/.test(document.getElementById('hud-objective').textContent)), 'objective: pick the package up at the counter');
    check(await until(page, () => PD3.debug.audio().music === 'job'), 'delivery music once a job is accepted');
    const pickup = await ev(() => PD3.game.plan.pickup);
    check(await ev((p) => PD3.game.markers.beacon.position.distanceTo({ x: p.x, y: 0, z: p.z }) < 0.1, pickup), 'beacon moves to the counter');
    await page.waitForTimeout(600);
    check((await jobs()).active[0].remaining === t0, 'the timer does not run before pickup');

    // ---------------------------------------------------------------- pickup
    await go(pickup.x, pickup.z + 0.5, Math.PI);
    check(await until(page, () => /ambil paket/.test(document.getElementById('hud-prompt').textContent)), 'prompt: "E: ambil paket"');
    await page.keyboard.press('KeyE');
    check(await until(page, () => (PD3.game.counts['pickup:regular'] || 0) === 1), 'E picks the package up');
    check(await until(page, () => (PD3.game.counts['sfx:pkg_regular'] || 0) >= 1), 'cardboard pickup sound plays');
    check(await ev(() => PD3.game.model.cargo.geometry.attributes.position && PD3.game.model.cargo.geometry.attributes.position.count > 0), 'the package is visible on the bike');
    check(await until(page, () => document.querySelectorAll('#hud-tracker li').length === 1), 'tracker lists the job');
    let j = (await jobs()).active[0];
    check(j.state === 'carrying' && await until(page, () => /Antar ke/.test(document.getElementById('hud-objective').textContent)), 'objective: deliver to the address');
    check(await ev(() => PD3.game.markers.arrow.visible), 'the floating arrow points the way');
    const r0 = j.remaining;
    check(await until(page, (r) => PD3.debug.jobs().active[0].remaining < r - 0.5, r0, 6000), 'the timer runs while riding');
    await page.keyboard.press('Escape');
    await until(page, () => PD3.game.state === 'paused');
    const p0 = (await jobs()).active[0].remaining; await page.waitForTimeout(700); const p1 = (await jobs()).active[0].remaining;
    check(p0 === p1, 'the timer stops while paused');
    await page.keyboard.press('Escape');
    await until(page, () => PD3.game.state === 'playing');
    await shot(page, 'd2-carrying');

    // ---------------------------------------------------------------- deliver
    j = (await jobs()).active[0];
    await go(j.stand.x, j.stand.z, 0);
    check(await until(page, () => PD3.game.markers.customer.visible), 'the customer waits at the door');
    check(await until(page, () => /serahkan paket/.test(document.getElementById('hud-prompt').textContent)), 'prompt: "E: serahkan paket ke ..."');
    await ev(() => { PD3.game.bike.vx = 9; PD3.debug.step(1 / 60); PD3.game.interact(); }); // rolling past at ~30 km/h
    check(await ev(() => PD3.game.state === 'playing' && PD3.game.counts['interact:tooFast'] === 1), 'too fast: you have to stop first');
    await go(j.stand.x, j.stand.z, 0);
    await page.keyboard.press('KeyE');
    check(await until(page, () => PD3.game.state === 'dialog') && await page.isVisible('#scr-dialog'), 'E starts the conversation');
    const dlg = await ev(() => ({ name: document.getElementById('dlg-name').textContent, line: document.getElementById('dlg-line').textContent, n: document.querySelectorAll('#dlg-choices .choice').length }));
    check(dlg.name.length > 2 && dlg.line.length > 10 && !/[{}]/.test(dlg.line), `customer speaks Indonesian ("${dlg.line}")`);
    check(dlg.n === 3, 'three answers to choose from');
    await shot(page, 'd3-dialog');
    const money0 = (await jobs()).profile.money;
    await page.keyboard.press('Digit1');
    check(await until(page, () => PD3.game.state === 'result') && await page.isVisible('#scr-result'), 'answering shows the delivery result');
    const res = await ev(() => ({ title: document.getElementById('res-title').textContent, stars: document.getElementById('res-stars').textContent, rows: document.querySelectorAll('#res-lines tr').length, total: PD3.game.lastResult.total, ok: PD3.game.lastResult.ok }));
    check(res.ok && res.title === 'TERKIRIM!' && /★/.test(res.stars) && res.rows >= 2, `result: ${res.title} ${res.stars}, ${res.rows} lines`);
    check(await until(page, () => (PD3.game.counts['sfx:deliverOk'] || 0) + (PD3.game.counts['sfx:deliverBad'] || 0) >= 1, null, 3000), 'delivery jingle plays');
    const prof = (await jobs()).profile;
    check(prof.money === money0 + res.total && prof.money > 0 && prof.delivered === 1, `wallet +${res.total} (now ${prof.money})`);
    await shot(page, 'd4-result');
    await page.keyboard.press('Enter');
    check(await until(page, () => PD3.game.state === 'playing'), 'Enter continues');
    check(await until(page, () => /Rp/.test(document.getElementById('hud-money').textContent) && document.getElementById('hud-money').textContent !== 'Rp 0'), `HUD wallet shows the money (${await page.textContent('#hud-money')})`);
    check((await jobs()).target.kind === 'board', 'back to the board for the next order');

    // ---------------------------------------------------------------- heavy + fragile: handling, damage, sounds, cargo space
    await ev(() => PD3.debug.offers(['heavy', 'fragile', 'cod', 'special']));
    await go(board.x + 2.5, board.z, -Math.PI / 2);
    await page.keyboard.press('KeyE');
    await until(page, () => PD3.game.state === 'board');
    await page.click('#board-cards .card:nth-child(1) .accept');
    await page.click('#board-cards .card:nth-child(1) .accept'); // the fragile one is first now
    const full = await ev(() => [...document.querySelectorAll('#board-cards .accept')].every((b) => b.disabled));
    check(full, 'heavy (2 slots) + fragile (1) = full: every other order is disabled');
    await page.keyboard.press('Escape');
    await go(pickup.x, pickup.z + 0.5, Math.PI);
    await page.keyboard.press('KeyE');
    check(await until(page, () => PD3.game.counts['sfx:pkg_heavy'] >= 1 && PD3.game.counts['sfx:pkg_fragile'] >= 1, null, 3000), 'heavy thump and glass rattle on pickup');
    const tune = (await jobs()).tune;
    check(tune.maxSpeed < 16 * 0.85, `heavy load lowers top speed (${tune.maxSpeed.toFixed(1)} m/s)`);
    check(await until(page, () => /BERAT/.test(document.getElementById('hud-tracker').textContent) && /PECAH/.test(document.getElementById('hud-tracker').textContent)), 'tracker shows both packages with type badges');
    await page.keyboard.press('Tab');
    check(await until(page, () => (PD3.game.counts.track || 0) >= 1), 'Tab switches the target package');
    // Crash into the warehouse wall.
    await ev(() => PD3.debug.teleport(PD3.game.plan.spawn.x, PD3.game.plan.spawn.z, Math.PI));
    const crashEv = await ev(() => PD3.debug.step(3, { throttle: 1, boost: true }));
    check(crashEv.includes('crash') && crashEv.includes('damage'), 'crashing damages the cargo');
    const after = (await jobs()).active;
    const fr = after.find((x) => x.type === 'fragile'), hv = after.find((x) => x.type === 'heavy');
    check(fr.condition < hv.condition, `fragile took more damage than heavy (${fr.condition.toFixed(0)}% vs ${hv.condition.toFixed(0)}%)`);
    check(await until(page, () => PD3.game.counts['sfx:glassCrack'] >= 1, null, 2000), 'glass-crack sound on fragile damage');
    check(await until(page, () => [...document.querySelectorAll('#hud-tracker .cond i')].some((i) => parseFloat(i.style.width) < 100)), 'condition bar drops in the tracker');
    await ev(() => { for (const j of PD3.game.jobs.carrying()) j.remaining = 12; });
    check(await until(page, () => PD3.debug.audio().music === 'hurry'), '"time running low" music under 20 seconds');
    await shot(page, 'd5-damage');

    // ---------------------------------------------------------------- COD change
    await ev(() => { PD3.debug.offers(['cod']); PD3.game.updateCargo(); });
    await go(board.x + 2.5, board.z, -Math.PI / 2);
    await page.keyboard.press('KeyE'); await until(page, () => PD3.game.state === 'board');
    await page.keyboard.press('Digit1'); await page.keyboard.press('Escape');
    await go(pickup.x, pickup.z + 0.5, Math.PI); await page.keyboard.press('KeyE');
    check(await until(page, () => PD3.game.counts['pickup:cod'] === 1), 'COD package picked up');
    const cod = (await jobs()).active[0];
    await go(cod.stand.x, cod.stand.z, 0);
    await page.keyboard.press('KeyE');
    await until(page, () => PD3.game.state === 'dialog');
    const codTexts = await ev(() => [...document.querySelectorAll('#dlg-choices .choice')].map((b) => b.textContent));
    check(codTexts.length === 3 && codTexts.every((t) => /Kembaliannya Rp/.test(t)), 'COD: pick the right change from 3 amounts');
    check(/Rp/.test(await page.textContent('#dlg-line')), 'the customer says the price and what they pay with');
    await page.click('#dlg-choices .choice[data-key="cod:right"]');
    check(await until(page, () => PD3.game.state === 'result' && PD3.game.lastResult.ok), 'right change: delivered');
    check(await until(page, () => PD3.game.counts['sfx:pkg_cod'] >= 1, null, 2000), 'cash-register sound for COD');
    await page.click('#btn-res-continue');
    await until(page, () => PD3.game.state === 'playing');

    // ---------------------------------------------------------------- map pins, persistence
    await ev(() => { PD3.debug.offers(['regular', 'regular']); PD3.game.jobs.accept(PD3.game.jobs.offers[0].id); PD3.game.pickUp(); });
    await page.keyboard.press('KeyM');
    check(await until(page, () => PD3.game.state === 'map') && await ev(() => PD3.game.mapMarks().length === 1), 'city map pins the delivery address');
    await shot(page, 'd6-map');
    await page.keyboard.press('KeyM');
    const saved = (await jobs()).profile;
    await page.reload();
    await page.waitForFunction(() => window.PD3 && PD3.game.ready);
    const loaded = await ev(() => PD3.game.profile);
    check(loaded.money === saved.money && loaded.delivered === saved.delivered && loaded.money > 0, `wallet survives a reload (${loaded.money}, ${loaded.delivered} delivered)`);
    check(errors.length === 0, `no console/page errors on desktop${errors.length ? ': ' + errors.join(' | ') : ''}`);

    // ================================================================ touch (landscape phone)
    const m = await openPage(browser, URL, { viewport: { width: 844, height: 390 }, mobile: true, init: () => localStorage.clear() });
    const mp = m.page;
    const mev = (fn, arg) => mp.evaluate(fn, arg);
    await mp.tap('#btn-start');
    await until(mp, () => PD3.game.state === 'playing');
    // HUD must not sit under the touch controls.
    const overlap = await mev(() => {
      const r = (q) => document.querySelector(q).getBoundingClientRect();
      const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      const hud = ['#hud-jobs', '#hud-minimap', '#hud-wallet', '.hud-speed'].map((q) => [q, r(q)]);
      const ctl = [...document.querySelectorAll('#touch .t-btn, #touch .t-steer')].map((e) => e.getBoundingClientRect());
      const bad = [];
      for (const [q, a] of hud) if (ctl.some((b) => hit(a, b))) bad.push(q);
      for (let i = 0; i < hud.length; i++) for (let k = i + 1; k < hud.length; k++) if (hit(hud[i][1], hud[k][1])) bad.push(`${hud[i][0]}~${hud[k][0]}`);
      return bad;
    });
    check(overlap.length === 0, `touch HUD: nothing overlaps the controls or each other${overlap.length ? ': ' + overlap.join(', ') : ''}`);
    const mb = await mev(() => PD3.game.plan.board);
    await mev((b) => PD3.debug.teleport(b.x + 2.5, b.z, -Math.PI / 2), mb);
    check(await until(mp, () => /^AKSI: /.test(document.getElementById('hud-prompt').textContent)), 'touch prompt says AKSI');
    await mp.tap('#touch [data-act="interact"]');
    check(await until(mp, () => PD3.game.state === 'board'), 'AKSI opens the board');
    const btnH = await mp.$$eval('#board-cards .accept', (els) => Math.min(...els.map((e) => e.getBoundingClientRect().height)));
    check(btnH >= 44, `board buttons are finger-sized (${btnH.toFixed(0)}px)`);
    await shot(mp, 'm1-board');
    await mp.tap('#board-cards .card:nth-child(1) .accept');
    check(await until(mp, () => PD3.game.jobs.active.length === 1), 'tap accepts an order');
    await mp.tap('#btn-board-close');
    const mpk = await mev(() => PD3.game.plan.pickup);
    await mev((p) => PD3.debug.teleport(p.x, p.z + 0.5, Math.PI), mpk);
    await until(mp, () => /^AKSI/.test(document.getElementById('hud-prompt').textContent));
    await mp.tap('#touch [data-act="interact"]');
    check(await until(mp, () => PD3.game.jobs.carrying().length === 1), 'AKSI picks the package up');
    await shot(mp, 'm2-carrying');
    const ms = await mev(() => PD3.game.jobs.carrying()[0].address.stand);
    await mev((s) => PD3.debug.teleport(s.x, s.z, 0), ms);
    await until(mp, () => /^AKSI/.test(document.getElementById('hud-prompt').textContent));
    await mp.tap('#touch [data-act="interact"]');
    check(await until(mp, () => PD3.game.state === 'dialog'), 'AKSI talks to the customer');
    const ch = await mp.$$eval('#dlg-choices .choice', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return { h: r.height, bottom: r.bottom }; }));
    check(ch.length >= 2 && ch.every((c) => c.h >= 44 && c.bottom <= 390), 'answer buttons are finger-sized and on screen');
    await shot(mp, 'm3-dialog');
    await mp.tap('#dlg-choices .choice');
    check(await until(mp, () => PD3.game.state === 'result'), 'tap an answer: result');
    const cont = await mp.$eval('#btn-res-continue', (e) => { const r = e.getBoundingClientRect(); return r.bottom <= window.innerHeight + 1 || e.closest('.panel').scrollHeight > e.closest('.panel').clientHeight; });
    check(cont, 'continue button reachable on a phone (visible or scrollable)');
    await shot(mp, 'm4-result');
    await mp.$eval('#btn-res-continue', (e) => e.scrollIntoView());
    await mp.tap('#btn-res-continue');
    check(await until(mp, () => PD3.game.state === 'playing'), 'tap continue: back to riding');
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
