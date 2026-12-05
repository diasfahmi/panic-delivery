// Phase 1 end-to-end test: the built 3D game in headless Chrome (software WebGL).
// Desktop: boot, render, keyboard driving, crash/bump/drift/boost events, camera, pause, map,
// settings persistence, audio. Mobile: real multi-touch on the on-screen controls, portrait hint.
const { serve, launch, openPage, checker, until } = require('./helpers.cjs');

const PORT = 5192, URL = `http://localhost:${PORT}/`;
const { check, summary } = checker('drive.test (3D)');

(async () => {
  const server = await serve(PORT);
  const browser = await launch();
  try {
    // ================================================================ desktop
    const { page, errors } = await openPage(browser, URL);
    const ev = (fn, arg) => page.evaluate(fn, arg);
    const bike = () => ev(() => PD3.debug.bike());
    const counts = () => ev(() => ({ ...PD3.game.counts }));

    check(await page.isVisible('#scr-start'), 'start screen shows');
    await page.waitForTimeout(500);
    const st = await ev(() => PD3.debug.stats());
    check(st.calls > 3 && st.calls < 150, `draw calls within the mobile budget (${st.calls})`);
    check(st.cityTriangles < 150000, `city triangle count is modest (${st.cityTriangles})`);
    const px = await ev(() => PD3.debug.pixels());
    check(px.variance > 30 && px.mean > 20, `the 3D view actually renders (mean ${px.mean.toFixed(0)}, variance ${px.variance.toFixed(0)})`);

    await page.click('#btn-start');
    check(await until(page, () => PD3.game.state === 'playing'), 'MULAI starts the game');
    check(await until(page, () => PD3.debug.audio().ready && PD3.debug.audio().engine && PD3.debug.audio().music === 'roam'), 'audio unlocked on click: engine + free-roam music running');
    check(await page.isVisible('#hud') && !(await page.isVisible('#touch')), 'HUD visible, touch controls hidden on desktop');

    // ---- real keyboard driving (frame-rate independent checks)
    const b0 = await bike();
    await page.keyboard.down('KeyW');
    check(await until(page, () => PD3.debug.bike().speed > 6, null, 8000), 'W accelerates');
    await page.keyboard.up('KeyW');
    const b1 = await bike();
    check(b1.x < b0.x - 1, `drives forward (west, out of the hub) (x ${b0.x.toFixed(1)} -> ${b1.x.toFixed(1)})`);
    check(await until(page, () => +document.getElementById('hud-kmh').textContent > 0), 'speedometer shows km/h');
    await page.keyboard.down('KeyW'); await page.keyboard.down('KeyD');
    const h0 = (await bike()).heading;
    check(await until(page, (h) => PD3.debug.bike().heading < h - 0.4, h0, 8000), 'D steers right');
    await page.keyboard.down('Space');
    check(await until(page, () => (PD3.game.counts.driftStart || 0) > 0, null, 8000), 'Space while turning at speed = drift');
    await page.keyboard.up('Space'); await page.keyboard.up('KeyD');
    await page.keyboard.down('ShiftLeft');
    check(await until(page, () => (PD3.game.counts.boostStart || 0) > 0, null, 8000), 'Shift boosts');
    await page.keyboard.up('ShiftLeft'); await page.keyboard.up('KeyW');
    await page.keyboard.press('KeyH');
    check(await until(page, () => (PD3.game.counts.horn || 0) > 0), 'H honks');
    await page.keyboard.down('KeyS');
    check(await until(page, () => PD3.debug.bike().forward < -0.5, null, 10000), 'S brakes, then reverses');
    await page.keyboard.up('KeyS');

    // ---- deterministic checks with the synchronous simulation
    await ev(() => PD3.debug.teleport(PD3.game.plan.spawn.x, PD3.game.plan.spawn.z, Math.PI)); // facing north: the hub warehouse
    const crashEv = await ev(() => PD3.debug.step(3, { throttle: 1, boost: true }));
    check(crashEv.includes('crash'), 'driving into the warehouse = crash event');
    const inside = await ev(() => { const b = PD3.game.bike; return PD3.game.world.collision.overlaps(b.x, b.z, 0.45); });
    check(!inside, 'the bike never ends up inside a building');
    check(await ev(() => PD3.game.counts.crash > 0), 'crash handled (sound + shake + count)');

    const bump = await ev(() => PD3.game.plan.bumps.find((q) => q.axis === 'x'));
    await ev((q) => PD3.debug.teleport(q.minX - 20, (q.minZ + q.maxZ) / 2, Math.PI / 2), bump);
    const bumpEv = await ev(() => PD3.debug.step(3, { throttle: 1 }));
    check(bumpEv.includes('bump'), 'riding over a speed bump at speed = bump event');

    // ---- camera stays out of buildings in tight places
    const spots = [[30, 186, 0], [cxT(7), cxT(40), Math.PI], [cxT(15) + 2, cxT(12), Math.PI], [cxT(17), cxT(52), 0]];
    for (const [x, z, h] of spots) {
      await ev(([x, z, h]) => { PD3.debug.teleport(x, z, h); }, [x, z, h]);
      await page.waitForTimeout(400);
      const camIn = await ev(() => {
        const c = PD3.game.gfx.camera.position; let hit = null;
        PD3.game.world.collision.each(c.x, c.z, c.x, c.z, (b) => { if (b.h > c.y && c.x > b.minX && c.x < b.maxX && c.z > b.minZ && c.z < b.maxZ) hit = b.tag; });
        return hit;
      });
      check(!camIn, `camera not inside a building at (${x.toFixed(0)}, ${z.toFixed(0)})${camIn ? ': ' + camIn : ''}`);
    }

    // ---- area banners
    await ev(() => PD3.debug.teleport(66, 50, Math.PI));
    check(await until(page, () => (PD3.game.counts['area:market'] || 0) > 0, null, 6000), 'entering the market shows the "Pasar Santara" banner');
    check(/Pasar Santara/.test(await page.textContent('#hud-area')), 'banner text is Indonesian area name');

    // ---- interact with the order board
    await ev(() => { const b = PD3.game.plan.props.find((p) => p.kind === 'board'); PD3.debug.teleport(b.x + 2.5, b.z, -Math.PI / 2); });
    check(await until(page, () => !document.getElementById('hud-prompt').classList.contains('hidden')), 'prompt appears near the order board');
    await page.keyboard.press('KeyE');
    check(await until(page, () => PD3.game.state === 'board' && (PD3.game.counts['board:open'] || 0) > 0), 'E opens the order board');
    await page.keyboard.press('Escape');
    check(await until(page, () => PD3.game.state === 'playing'), 'Esc closes the board');

    // ---- pause freezes the simulation
    await ev(() => PD3.debug.drive({ throttle: 1 }));
    await page.waitForTimeout(300);
    await page.keyboard.press('Escape');
    check(await until(page, () => PD3.game.state === 'paused') && await page.isVisible('#scr-pause'), 'Esc pauses');
    const p0 = await bike(); await page.waitForTimeout(600); const p1 = await bike();
    check(p0.x === p1.x && p0.z === p1.z, 'nothing moves while paused');
    await ev(() => PD3.debug.release());
    await page.keyboard.press('Escape');
    check(await until(page, () => PD3.game.state === 'playing'), 'Esc resumes');

    // ---- map
    await page.keyboard.press('KeyM');
    check(await until(page, () => PD3.game.state === 'map') && await page.isVisible('#map-canvas'), 'M opens the city map');
    await page.keyboard.press('KeyM');
    check(await until(page, () => PD3.game.state === 'playing'), 'M closes the map');

    // ---- settings persist
    await page.keyboard.press('Escape');
    await page.click('#scr-pause .btn-settings');
    check(await page.isVisible('#scr-settings'), 'settings open from the pause menu');
    await page.$eval('input[data-vol="music"]', (el) => { el.value = '20'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.selectOption('select[data-key="quality"]', 'low');
    check(await ev(() => PD3.game.audio.volumes.music === 0.2), 'music volume applies immediately');
    check(await ev(() => PD3.game.gfx.quality === 'low' && !PD3.game.gfx.renderer.shadowMap.enabled), 'quality "Rendah" applies (no shadows)');
    await page.click('#btn-settings-back');
    await page.click('#btn-hub');
    check(await until(page, () => PD3.game.state === 'playing' && Math.hypot(PD3.game.bike.x - PD3.game.plan.spawn.x, PD3.game.bike.z - PD3.game.plan.spawn.z) < 0.1), '"Balik ke Hub" respawns at the hub');
    await page.reload();
    await page.waitForFunction(() => window.PD3 && PD3.game.ready);
    const saved = await ev(() => ({ music: PD3.game.settings.music, q: PD3.game.gfx.quality, slider: document.querySelector('input[data-vol="music"]').value }));
    check(saved.music === 0.2 && saved.q === 'low' && saved.slider === '20', `settings survive a reload (${JSON.stringify(saved)})`);

    // ---- audio voice limiting
    await page.click('#btn-start');
    await until(page, () => PD3.debug.audio().ready);
    const played = await ev(() => { let n = 0; for (let i = 0; i < 12; i++) if (PD3.game.audio.play('scrape')) n++; return n; });
    check(played >= 1 && played <= 3, `identical sounds don't pile up (${played}/12 played)`);
    await page.keyboard.press('Escape');
    await page.click('#btn-menu');
    check(await until(page, () => PD3.game.state === 'menu' && PD3.debug.audio().music === 'menu'), 'main menu switches to menu music');

    // ---- the 2D classic game is still there
    const classic = await browser.newPage();
    const cErr = [];
    classic.on('pageerror', (e) => cErr.push(e.message));
    await classic.goto(URL + 'classic/');
    check(await classic.waitForFunction(() => window.PD && PD.game, null, { timeout: 10000 }).then(() => true, () => false), '/classic/ still serves the 2D game');
    check(cErr.length === 0, '2D game boots without errors');
    await classic.close();

    check(errors.length === 0, `no console/page errors on desktop${errors.length ? ': ' + errors.join(' | ') : ''}`);

    // ================================================================ mobile (landscape phone)
    const m = await openPage(browser, URL, { viewport: { width: 844, height: 390 }, mobile: true, init: () => localStorage.clear() });
    const mp = m.page;
    const cdp = await m.ctx.newCDPSession(mp);
    const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    await mp.tap('#btn-start');
    check(await until(mp, () => PD3.game.state === 'playing'), 'tap starts the game on a phone');
    check(await mp.isVisible('#touch .t-gas') && await mp.isVisible('#touch .t-steer'), 'touch controls visible while playing');
    const sizes = await mp.$$eval('#touch .t-btn', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return Math.min(r.width, r.height); }));
    check(Math.min(...sizes) >= 44, `all touch buttons are at least 44px (finger-sized) (${Math.min(...sizes).toFixed(0)}px)`);
    const gas = await mp.$eval('#touch .t-gas', (e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    const pad = await mp.$eval('#touch .t-steer', (e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    const mb0 = await mp.evaluate(() => PD3.debug.bike());
    await touch('touchStart', [{ x: gas.x, y: gas.y, id: 1 }]);
    check(await until(mp, () => PD3.debug.bike().speed > 4, null, 8000), 'holding GAS drives');
    // Second finger: steer right on the pad while still holding gas.
    await touch('touchStart', [{ x: gas.x, y: gas.y, id: 1 }, { x: pad.x, y: pad.y, id: 2 }]);
    await touch('touchMove', [{ x: gas.x, y: gas.y, id: 1 }, { x: pad.x + 90, y: pad.y, id: 2 }]);
    check(await mp.evaluate(() => PD3.game.input.touch.steer > 0.6 && PD3.game.input.touch.throttle === 1), 'multi-touch: gas + steering at the same time');
    check(await until(mp, (h) => PD3.debug.bike().heading < h - 0.3, mb0.heading, 8000), 'dragging right on the pad steers right');
    await touch('touchEnd', []);
    check(await until(mp, () => PD3.game.input.touch.steer === 0 && PD3.game.input.touch.throttle === 0), 'releasing fingers releases the controls');
    await mp.tap('#touch [data-act="pause"]');
    check(await until(mp, () => PD3.game.state === 'paused'), 'pause button works on touch');
    check(m.errors.length === 0, `no console/page errors on mobile${m.errors.length ? ': ' + m.errors.join(' | ') : ''}`);
    await m.ctx.close();

    // Portrait phone: ask to rotate.
    const pt = await openPage(browser, URL, { viewport: { width: 390, height: 844 }, mobile: true });
    check(await pt.page.isVisible('#rotate-hint'), 'portrait phone shows the "putar HP" hint');
    await pt.ctx.close();
  } catch (e) {
    check(false, `test crashed: ${e.stack || e}`);
  } finally {
    await browser.close();
    server.kill();
    summary();
  }
})();

function cxT(c) { return (c + 0.5) * 4; }
