// Chaos Director: schedules random events, one at a time, each announced before it starts.
//   idle --(timer)--> warning (2s banner) --> active (effect) --> idle (cool-down gap)
(function (PD) {
  const TAU = Math.PI * 2;

  const EVENTS = {
    banana: {
      title: 'BANANA DISASTER', desc: 'A fruit truck exploded. Watch your step!', color: '#ffd60a',
      start(game, ev) {
        const C = PD.TUNE.chaos.events.banana, p = game.player, map = game.map;
        const avoid = [{ x: map.depot.x, y: map.depot.y, r: 160 }, { x: p.x, y: p.y, r: 90 }];
        for (const b of map.destinations) avoid.push({ x: b.zone.x, y: b.zone.y, r: 60 });
        const near = (n, kind, r0) => {
          for (let i = 0; i < n; i++) {
            let spot = null;
            for (let tries = 0; tries < 30 && !spot; tries++) {
              const s = map.randomTileOfType([PD.T.SIDEWALK, PD.T.ROAD], avoid);
              if (s && PD.dist(s.x, s.y, p.x, p.y) < C.radius) spot = s;
            }
            if (!spot) continue;
            const o = new PD.Obstacle(kind, spot.x + PD.rand(-8, 8), spot.y + PD.rand(-8, 8));
            o.event = 'banana';
            if (kind === 'banana') o.dropFrom(PD.rand(250, 450));
            game.obstacles.push(o); ev.spawned.push(o);
            avoid.push({ x: o.x, y: o.y, r: r0 });
          }
        };
        ev.spawned = [];
        near(C.slicks, 'slick', 80);
        near(C.bananas, 'banana', 40);
        PD.Sfx.splash();
      },
      end(game, ev) {
        for (const o of ev.spawned) if (!o.dead) { o.dead = true; game.fx.burst(o.x, o.y, 5, ['#ffd60a', '#fff3b0'], 90, { size: 4, life: 0.4 }); }
      },
    },

    angry: {
      title: 'ANGRY CUSTOMER', desc: 'Someone wants their package NOW. Run!', color: '#ff4d6d',
      start(game, ev) {
        const p = game.player;
        // Pick a calm pedestrian close enough to matter but not right on top of you.
        const cands = game.peds.filter((n) => !['knocked', 'angry'].includes(n.state))
          .map((n) => ({ n, d: PD.dist(n.x, n.y, p.x, p.y) })).filter((c) => c.d > 120)
          .sort((a, b) => a.d - b.d);
        const pick = cands[0];
        if (!pick) { ev.cancel = true; return; }
        ev.npc = pick.n;
        pick.n.becomeAngry(PD.TUNE.chaos.events.angry.duration + 1, 'event');
        PD.Sfx.angry();
      },
      update(game, ev) { if (ev.npc && !ev.npc.angry) ev.t = Math.min(ev.t, 0); }, // caught you or got knocked: done
      end(game, ev) { if (ev.npc && ev.npc.angry) ev.npc.calmDown(); },
    },

    wind: {
      title: 'WINDY DAY', desc: 'Strong gusts! Lean into it.', color: '#9bf6ff',
      start(game, ev) {
        ev.angle = Math.random() * TAU; ev.drift = PD.pick([-1, 1]) * 0.15;
        ev.lines = Array.from({ length: 34 }, () => ({ x: Math.random() * PD.VW, y: Math.random() * PD.VH, l: PD.rand(20, 60), s: PD.rand(0.7, 1.3) }));
        PD.Sfx.wind();
      },
      update(game, ev, dt) {
        const S = PD.TUNE.chaos.events.wind.strength;
        ev.angle += ev.drift * dt;
        // Ramp in/out so gusts never snap the courier around.
        const ramp = Math.min(1, ev.age / 1.5, Math.max(0, ev.t) / 1.5);
        game.wind.x = Math.cos(ev.angle) * S * ramp; game.wind.y = Math.sin(ev.angle) * S * ramp;
        const w = game.wind;
        for (const o of game.obstacles) if (o.push) { o.vx += w.x * 1.2 * dt; o.vy += w.y * 1.2 * dt; }
        for (const l of game.loose) if (l.z === 0) { l.vx += w.x * 1.5 * dt; l.vy += w.y * 1.5 * dt; }
        for (const ln of ev.lines) {
          ln.x += w.x * 9 * ln.s * dt; ln.y += w.y * 9 * ln.s * dt;
          if (ln.x < -80) ln.x += PD.VW + 160; if (ln.x > PD.VW + 80) ln.x -= PD.VW + 160;
          if (ln.y < -80) ln.y += PD.VH + 160; if (ln.y > PD.VH + 80) ln.y -= PD.VH + 160;
        }
        if (Math.random() < dt * 6) { // leaves blowing through the view
          const c = game.cam;
          game.fx.parts.push({ x: c.x + Math.random() * PD.VW, y: c.y + Math.random() * PD.VH, vx: w.x * 4, vy: w.y * 4, life: 1.2, max: 1.2, size: 5, color: PD.pick(['#7cb518', '#a7c957', '#f4a261']), rot: 0, vr: 8, shape: 'tri', drag: 0.2 });
        }
      },
      end(game) { game.wind.x = game.wind.y = 0; },
      drawScreen(g, game, ev) {
        const w = game.wind, m = Math.hypot(w.x, w.y);
        if (m < 1) return;
        const ux = w.x / m, uy = w.y / m;
        g.save(); g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 2; g.lineCap = 'round';
        for (const ln of ev.lines) { g.beginPath(); g.moveTo(ln.x, ln.y); g.lineTo(ln.x - ux * ln.l, ln.y - uy * ln.l); g.stroke(); }
        g.restore();
      },
    },

    traffic: {
      title: 'TRAFFIC CHAOS', desc: 'Rush hour! Extra cars on every road.', color: '#fb5607',
      start(game, ev) {
        const C = PD.TUNE.chaos.events.traffic, map = game.map, cam = game.cam;
        ev.cars = [];
        const lanes = PD.shuffle(game.lanes.slice());
        for (let i = 0; i < C.cars; i++) {
          const lane = lanes[i % lanes.length];
          const len = lane.horiz ? map.pw : map.ph;
          // Spawn off-screen so cars never pop in on top of the courier.
          let pos = 0;
          for (let tries = 0; tries < 20; tries++) {
            pos = PD.rand(0, len);
            const x = lane.horiz ? pos : lane.coord, y = lane.horiz ? lane.coord : pos;
            if (x < cam.x - 80 || x > cam.x + PD.VW + 80 || y < cam.y - 80 || y > cam.y + PD.VH + 80) break;
          }
          const c = new PD.Car(lane, pos, { rush: true, speed: PD.rand(...C.speed) });
          game.cars.push(c); ev.cars.push(c);
        }
        PD.Sfx.honk(); setTimeout(() => PD.Sfx.honk(), 180);
      },
      end(game, ev) { for (const c of ev.cars) c.leaving = true; },
    },
  };
  PD.CHAOS_EVENTS = EVENTS;

  class Chaos {
    constructor(game) {
      this.game = game; this.current = null; this.history = []; this.count = 0;
      this.timer = PD.TUNE.chaos.firstDelay; this.last = null;
    }
    get active() { return this.current && this.current.phase === 'active' ? this.current : null; }

    choose() {
      const E = PD.TUNE.chaos.events;
      const opts = Object.keys(EVENTS).filter((k) => k !== this.last && E[k].weight > 0);
      let r = Math.random() * opts.reduce((a, k) => a + E[k].weight, 0);
      for (const k of opts) { r -= E[k].weight; if (r <= 0) return k; }
      return opts[0];
    }

    // Announce an event: banner + siren, effect starts after the warning.
    trigger(name, skipWarning) {
      if (this.current) return false;
      const def = EVENTS[name];
      this.current = { name, def, phase: 'warning', t: skipWarning ? 0 : PD.TUNE.chaos.warn, age: 0 };
      this.game.ui.eventBanner(this.current);
      this.game.ui.ticker(`INCOMING: ${def.title}!`);
      PD.Sfx.alarm();
      if (skipWarning) this.activate();
      return true;
    }

    activate() {
      const ev = this.current, C = PD.TUNE.chaos.events[ev.name];
      ev.phase = 'active'; ev.t = C.duration; ev.duration = C.duration; ev.age = 0;
      ev.def.start(this.game, ev);
      if (ev.cancel) { this.finish(true); return; }
      this.count++; this.history.push(ev.name);
      this.game.fx.text(this.game.player.x, this.game.player.y - 90, ev.def.title, ev.def.color, 28, 1.6);
      this.game.ui.ticker(ev.def.desc);
      this.game.ui.eventBanner(ev);
    }

    finish(cancelled) {
      const ev = this.current;
      if (ev && ev.phase === 'active' && !cancelled) {
        ev.def.end(this.game, ev);
        this.game.ui.ticker(`${ev.def.title} is over. Phew.`);
      }
      this.last = ev ? ev.name : this.last;
      this.current = null;
      const G = PD.TUNE.chaos.gap;
      this.timer = PD.rand(G[0], G[1]);
      this.game.ui.eventBanner(null);
    }

    // Force-end whatever is happening (restart / shift over).
    stop() {
      if (this.current && this.current.phase === 'active') this.current.def.end(this.game, this.current);
      this.current = null; this.game.ui.eventBanner(null);
    }

    update(dt) {
      const T = PD.TUNE.chaos, g = this.game;
      const ev = this.current;
      if (ev) {
        ev.t -= dt; ev.age += dt;
        if (ev.phase === 'warning') { if (ev.t <= 0) this.activate(); }
        else {
          if (ev.def.update) ev.def.update(g, ev, dt);
          if (ev.t <= 0) this.finish();
        }
        return;
      }
      if (!T.enabled) return;
      this.timer -= dt;
      if (this.timer <= 0) {
        if (g.time > T.minTimeLeft + T.warn) this.trigger(this.choose());
        else this.timer = 9999; // too close to the end of the shift
      }
    }

    drawScreen(g) {
      const ev = this.active;
      if (ev && ev.def.drawScreen) ev.def.drawScreen(g, this.game, ev);
    }
  }

  PD.Chaos = Chaos;
})(window.PD);
