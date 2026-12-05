// Game state, rules, interactions, camera, rendering and HUD.
(function (PD) {
  const VW = 960, VH = 600;
  const LEVEL = { time: 150, goal: 8, peds: 16, cars: 7, obstacles: 18, maxObstacles: 30 };
  PD.LEVEL = LEVEL;

  const CRASH_WORDS = ['BONK!', 'OOF!', 'WHAM!', 'SPLAT!', 'KRUNCH!', 'YIKES!', 'BOING!', 'THWACK!'];
  const SELF_LINES = ['My spine!', 'I meant to do that.', 'Still on time!', 'Ow ow ow', 'Who put that there?!', 'Insurance covers this, right?', 'Nailed it.', 'Five stars, surely'];
  const CAR_LINES = ['I SAW THE LIGHT', 'Not the face!', 'Am I in heaven?', 'Mom, come pick me up'];
  const SPAWN_LINES = ['A wild banana appeared!', 'The city installed a cone. Somewhere.', 'Someone dropped a trash can. Classic.', 'It rained. Just there. Weird.'];

  class Game {
    constructor(canvas) {
      this.canvas = canvas; this.g = canvas.getContext('2d');
      this.state = 'start'; this.t = 0;
      this.best = Number(localStorage.getItem('pd-best') || 0);
      this.ui = PD.UI.init(this);
      this.resize();
      window.addEventListener('resize', () => this.resize());
      this.newLevel(); // build a town for the start-screen backdrop
    }

    resize() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      this.dpr = dpr;
      this.canvas.width = VW * dpr; this.canvas.height = VH * dpr;
    }

    newLevel() {
      const map = (this.map = new PD.TownMap());
      const d = map.depot;
      this.player = new PD.Player(d.x, d.y + 20);
      this.fx = new PD.FX();
      this.peds = []; this.cars = []; this.obstacles = []; this.loose = [];
      this.time = LEVEL.time; this.score = 0; this.delivered = 0; this.destroyed = 0;
      this.crashes = 0; this.bumps = 0; this.carHits = 0; this.streak = 0; this.maxStreak = 0;
      this.pickupCd = 0; this.spawnT = 9; this.chatT = 3; this.lastTick = Math.ceil(LEVEL.time);
      this.thanks = []; this.endT = 0; this.won = false; this.firstPickup = false;
      // V2 skill systems.
      this.combo = 0; this.comboT = 0; this.maxCombo = 0;
      this.nearMisses = 0; this.cleanDashes = 0; this.stuntPts = 0;
      this.dash = { misses: 0, crashes: 0, evalT: 0 }; this.deniedT = 0;
      // V2 chaos + living NPCs.
      this.wind = { x: 0, y: 0 }; this.slaps = 0;
      this.pristine = 0; this.seenTypes = new Set();
      if (this.chaos) this.chaos.stop();
      const avoid = [{ x: d.x, y: d.y, r: 260 }];
      for (let i = 0; i < LEVEL.peds; i++) {
        const s = map.randomTileOfType([PD.T.SIDEWALK], avoid);
        if (s) this.peds.push(new PD.Pedestrian(map, s.tx, s.ty));
      }
      // Car lanes: right-hand traffic on every road.
      this.lanes = [];
      for (let r = 0; r < map.h; r++) if (r % PD.MAP_BLOCK < 2) this.lanes.push({ horiz: true, coord: (r + 0.5) * PD.TILE, dir: r % PD.MAP_BLOCK === 0 ? -1 : 1 });
      for (let c = 0; c < map.w; c++) if (c % PD.MAP_BLOCK < 2) this.lanes.push({ horiz: false, coord: (c + 0.5) * PD.TILE, dir: c % PD.MAP_BLOCK === 0 ? 1 : -1 });
      PD.shuffle(this.lanes);
      for (let i = 0; i < LEVEL.cars; i++) {
        const lane = this.lanes[i % this.lanes.length];
        const len = lane.horiz ? map.pw : map.ph;
        this.cars.push(new PD.Car(lane, PD.rand(0, len)));
      }
      for (let i = 0; i < LEVEL.obstacles; i++) this.spawnObstacle(true);
      this.cam = { x: PD.clamp(this.player.x - VW / 2, 0, map.pw - VW), y: PD.clamp(this.player.y - VH / 2, 0, map.ph - VH) };
      this.minimap = this.buildMinimap();
      this.chaos = new PD.Chaos(this);
      this.ui.reset();
    }

    buildMinimap() {
      const s = 0.09, c = document.createElement('canvas');
      c.width = Math.round(this.map.pw * s); c.height = Math.round(this.map.ph * s);
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(this.map.canvas, 0, 0, c.width, c.height);
      return { canvas: c, s };
    }

    spawnObstacle(initial) {
      const map = this.map, d = map.depot, p = this.player;
      const avoid = [{ x: d.x, y: d.y, r: 150 }, { x: p.x, y: p.y, r: initial ? 200 : 260 }];
      for (const b of map.destinations) avoid.push({ x: b.zone.x, y: b.zone.y, r: 45 });
      for (const o of this.obstacles) avoid.push({ x: o.x, y: o.y, r: 50 });
      const kind = PD.pick(['cone', 'cone', 'trash', 'crate', 'puddle', 'puddle', 'banana', 'banana']);
      // Crates only on sidewalks (roadworks!), everything else anywhere walkable.
      const types = kind === 'crate' ? [PD.T.SIDEWALK] : [PD.T.SIDEWALK, PD.T.ROAD];
      const s = map.randomTileOfType(types, avoid);
      if (!s) return null;
      const o = new PD.Obstacle(kind, s.x + PD.rand(-8, 8), s.y + PD.rand(-8, 8));
      this.obstacles.push(o);
      return o;
    }

    start() {
      PD.Sfx.unlock();
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); // so SPACE never re-clicks a button
      this.newLevel();
      this.state = 'playing';
      this.ui.show('playing');
      this.ui.ticker('Shift started! Grab packages at the purple DEPOT.');
      this.player.speak("Let's gooo!", 1.5);
    }

    // Leaderboard screen, reachable from the start and results screens.
    openBoard() {
      if (this.state !== 'start' && this.state !== 'results') return;
      this.boardReturn = this.state; this.state = 'board';
      this.ui.show('board'); this.ui.loadBoard();
    }
    closeBoard() {
      if (this.state !== 'board') return;
      this.state = this.boardReturn || 'start'; this.ui.show(this.state);
    }

    togglePause() {
      if (this.state === 'playing') { this.state = 'paused'; this.ui.show('paused'); }
      else if (this.state === 'paused') { this.state = 'playing'; this.ui.show('playing'); }
    }

    // ------------------------------------------------------------ update
    update(dt) {
      this.t += dt;
      const I = PD.Input;
      if (I.hit('KeyM')) this.ui.setMuted(PD.Sfx.toggleMute());
      if (this.state === 'start') {
        if (I.hit('Enter', 'Space')) this.start();
        this.attract(dt);
      } else if (this.state === 'playing') {
        if (I.hit('Escape', 'KeyP')) this.togglePause();
        else this.play(dt);
      } else if (this.state === 'paused') {
        if (I.hit('Escape', 'KeyP', 'Enter')) this.togglePause();
        else if (I.hit('KeyR')) this.start();
      } else if (this.state === 'ending') {
        this.endT -= dt;
        this.fx.update(dt);
        for (const p of this.peds) p.update(dt, this);
        if (this.endT <= 0) { this.state = 'results'; this.ui.showResults(this.results); }
      } else if (this.state === 'results') {
        if (I.hit('Enter', 'KeyR', 'Space')) this.start();
        this.attract(dt);
      } else if (this.state === 'board') {
        if (I.hit('Escape')) this.closeBoard();
        this.attract(dt);
      }
    }

    // Background life behind the start / results screens.
    attract(dt) {
      for (const p of this.peds) p.update(dt, this);
      for (const c of this.cars) c.update(dt, this);
      this.cars = this.cars.filter((c) => !c.gone);
      this.fx.update(dt);
      this.cam.x = (Math.sin(this.t * 0.05) * 0.5 + 0.5) * (this.map.pw - VW);
      this.cam.y = (Math.cos(this.t * 0.04) * 0.5 + 0.5) * (this.map.ph - VH);
    }

    play(dt) {
      const p = this.player, map = this.map, fx = this.fx;
      this.time -= dt;
      this.pickupCd = Math.max(0, this.pickupCd - dt);

      // Surface effects: puddles kill grip, bananas cause a spin-out.
      p.grip = 1;
      for (const o of this.obstacles) {
        if (!o.area) continue;
        if (o.z > 0) { o.update(dt, map); if (o.z === 0) { fx.dust(o.x, o.y); if (PD.dist(o.x, o.y, p.x, p.y) < 500) PD.Sfx.splat(); } continue; }
        const d = PD.dist(p.x, p.y, o.x, o.y);
        if (o.kind === 'slick' && d < o.r) {
          p.grip = Math.min(p.grip, PD.TUNE.chaos.events.banana.slickGrip);
          if (!o.slid && p.speed > 60) { o.slid = true; PD.Sfx.slip(); fx.text(p.x, p.y - 30, PD.pick(['SLIPPY!', 'WOAH-OH-OH', 'GOOEY!']), '#ffd60a', 18, 0.8); }
        } else if (o.kind === 'slick') o.slid = false;
        if (o.kind === 'puddle' && d < o.r) {
          p.grip = 0.12;
          if (p.speed > 80 && Math.random() < dt * 8) fx.burst(p.x, p.y, 3, ['#9bd4ff', '#ffffff'], 120, { size: 4, life: 0.4 });
          if (!o.splashed && p.speed > 60) { o.splashed = true; PD.Sfx.splash(); fx.text(p.x, p.y - 30, 'SPLOOSH', '#9bd4ff', 18, 0.8); }
        } else if (o.kind === 'puddle') o.splashed = false;
        if (o.kind === 'banana' && d < o.r + 6 && p.spin <= 0) {
          o.dead = true; p.spin = 1.0;
          const sp = Math.max(p.speed, 150), a = Math.atan2(p.vy, p.vx);
          p.vx = Math.cos(a) * sp * 1.3; p.vy = Math.sin(a) * sp * 1.3;
          PD.Sfx.slip(); fx.text(p.x, p.y - 30, 'WHEEEEE!', '#ffd60a', 24);
          p.speak(PD.pick(['Banana?!', 'Not again!', 'I can fly!']));
          this.ui.ticker('Slipped on a banana. Very professional.');
        }
      }

      const hit = p.update(dt, PD.Input.axis(), PD.Input.hit('Space'), map, { wind: this.wind });
      if (hit && hit.impact > 110) { this.fx.sparks(p.x - hit.nx * p.r, p.y - hit.ny * p.r, hit.nx, hit.ny); this.crash(hit.impact, 'wall'); }
      else if (hit && hit.impact > PD.TUNE.packages.fragile.chipImpact) this.chip(hit.impact);
      // Footstep dust when sprinting.
      if (p.speed > 200 && Math.random() < dt * 10) fx.burst(p.x - p.vx * 0.04, p.y - p.vy * 0.04 + 6, 1, ['#d9cbb5', '#ffffff'], 30, { size: 4, life: 0.35, shape: 'sq' });
      this.dashEvents(dt);

      // Solid obstacles.
      const NM = PD.TUNE.nearMiss, dashing = p.dashT > 0;
      for (const o of this.obstacles) {
        if (o.area) continue;
        o.update(dt, map);
        this.nearMissCheck(o, PD.dist(p.x, p.y, o.x, o.y) - p.r - o.r, NM.obstaclePad, 'obstacle', dashing, dt);
        const dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy), min = p.r + o.r;
        if (d >= min || d === 0) continue;
        const nx = dx / d, ny = dy / d, overlap = min - d;
        const impact = -(p.vx * nx + p.vy * ny);
        if (o.push) {
          o.x -= nx * overlap; o.y -= ny * overlap;
          if (impact > 0) {
            const k = 1.6 / (o.mass + 0.4);
            o.vx -= nx * impact * k; o.vy -= ny * impact * k; o.vr = PD.rand(-15, 15);
            p.vx += nx * impact * o.mass * 0.8; p.vy += ny * impact * o.mass * 0.8;
            if (impact > 90) {
              if (o.kind === 'trash' && !o.spilled) {
                o.spilled = true; fx.burst(o.x, o.y, 14, ['#8d99ae', '#adb5bd', '#e9c46a', '#a7c957'], 180, { size: 5 });
                fx.text(o.x, o.y - 20, 'TRASH PARTY', '#a7c957', 16, 0.9);
              }
              if (o.kind === 'cone') { fx.text(o.x, o.y - 18, PD.pick(['yoink', 'boop', 'sorry cone']), '#ff8800', 15, 0.8); PD.Sfx.boing(); }
              if (o.kind === 'trash' && impact > 140) this.crash(impact * 0.8, 'trash');
            }
          }
        } else {
          p.x += nx * overlap; p.y += ny * overlap;
          if (impact > 0) {
            p.vx += nx * impact * 1.6; p.vy += ny * impact * 1.6;
            if (impact > 100) { fx.sparks(p.x - nx * p.r, p.y - ny * p.r, nx, ny); this.crash(impact, 'crate'); }
            else if (impact > PD.TUNE.packages.fragile.chipImpact) this.chip(impact);
          }
        }
      }
      this.obstacles = this.obstacles.filter((o) => !o.dead);

      // Pedestrians.
      for (const n of this.peds) {
        n.update(dt, this);
        this.nearMissCheck(n, PD.dist(p.x, p.y, n.x, n.y) - p.r - n.r, NM.pedPad, 'ped', dashing && n.state !== 'knocked', dt);
        const dx = n.x - p.x, dy = n.y - p.y, d = Math.hypot(dx, dy), min = p.r + n.r;
        if (d >= min || d === 0) continue;
        const nx = dx / d, ny = dy / d;
        const impact = p.vx * nx + p.vy * ny;
        // An angry customer who reaches you slaps first (unless you plough into them at dash speed).
        if (n.angry && impact < 300) { this.slap(n, nx, ny); continue; }
        if (impact > 70 && n.bumpCd <= 0 && n.state !== 'knocked') {
          n.knock(p.vx * 1.2 + nx * 120, p.vy * 1.2 + ny * 120);
          p.vx = -nx * impact * 0.5; p.vy = -ny * impact * 0.5;
          this.bumps++;
          PD.Sfx.yelp();
          this.bumpReaction(n);
          this.crash(impact * 0.85, 'ped');
        } else { // gentle shove
          p.x -= nx * (min - d) * 0.5; p.y -= ny * (min - d) * 0.5;
          n.x += nx * (min - d) * 0.5; n.y += ny * (min - d) * 0.5;
          if (n.sayT <= 0 && Math.random() < 0.02) n.speak(PD.pick(['Excuse me!', 'Personal space!', 'Hmph.']));
        }
      }

      // Cars.
      this.cars = this.cars.filter((c) => !c.gone);
      for (const c of this.cars) {
        c.update(dt, this);
        this.nearMissCheck(c, c.gap(p), NM.carPad, 'car', p.speed >= NM.carMinSpeed || dashing, dt);
        const h = c.hitCircle(p);
        if (h) {
          p.x += h.nx * h.depth; p.y += h.ny * h.depth;
          if (p.hitCd <= 0) {
            p.vx = h.nx * 420 + c.dx * c.speed; p.vy = h.ny * 420 + c.dy * c.speed;
            this.carHits++;
            PD.Sfx.honk();
            this.crash(320 + c.speed * 0.6, 'car');
            p.stun = 0.9; p.speak(PD.pick(CAR_LINES), 1.6);
          }
        }
        for (const o of this.obstacles) {
          if (!o.push) continue;
          const oh = c.hitCircle(o);
          if (oh) { o.vx = oh.nx * 300 + c.dx * c.speed * 1.5; o.vy = oh.ny * 300 + c.dy * c.speed * 1.5; o.vr = 20; o.x += oh.nx * oh.depth; o.y += oh.ny * oh.depth; }
        }
      }

      // Loose packages: walk over them to grab them back.
      for (const l of this.loose) {
        l.update(dt, map);
        if (l.t > 0.6 && l.z === 0 && p.packages.length < p.capacity && PD.dist(p.x, p.y, l.x, l.y) < p.r + 14) {
          l.taken = true; p.packages.push(l.pkg); PD.Sfx.pickup();
          fx.text(l.x, l.y - 20, 'Got it back!', '#ffffff', 16, 0.9);
        }
      }
      this.loose = this.loose.filter((l) => !l.taken);

      // Depot pickup.
      const dep = map.depot;
      if (PD.dist(p.x, p.y, dep.x, dep.y) < dep.r && p.packages.length < p.capacity && this.pickupCd <= 0) this.pickup();

      // Deliveries.
      for (const pkg of p.packages.slice()) {
        const z = pkg.dest.zone;
        if (PD.dist(p.x, p.y, z.x, z.y) < 30) this.deliver(pkg);
      }

      // Chaos over time: new obstacles keep appearing.
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        this.spawnT = PD.rand(6, 10);
        if (this.obstacles.length < LEVEL.maxObstacles) {
          const o = this.spawnObstacle(false);
          if (o && Math.random() < 0.5) this.ui.ticker(SPAWN_LINES[['banana', 'cone', 'trash', 'puddle'].indexOf(o.kind)] || 'Roadworks! Of course.');
        }
      }
      this.chaos.update(dt);
      // Ambient chatter from nearby pedestrians.
      this.chatT -= dt;
      if (this.chatT <= 0) {
        this.chatT = PD.rand(3, 6);
        const near = this.peds.filter((n) => n.state === 'walk' && PD.dist(n.x, n.y, p.x, p.y) < 180);
        if (near.length) { const n = PD.pick(near); n.speak(PD.pick(n.P.idle)); }
      }
      // Combo drains if you stop doing cool things.
      if (this.combo > 0) {
        this.comboT -= dt;
        if (this.comboT <= 0) {
          if (this.combo >= 3) fx.text(p.x, p.y - 60, `COMBO x${this.comboMult.toFixed(1)} ENDED`, '#c77dff', 16, 1.0);
          this.combo = 0;
        }
      }
      for (const th of this.thanks) th.t -= dt;
      this.thanks = this.thanks.filter((th) => th.t > 0);

      // Timer.
      const sec = Math.ceil(this.time);
      if (sec < this.lastTick) { this.lastTick = sec; if (sec <= 10 && sec > 0) PD.Sfx.tick(); }
      if (this.delivered >= LEVEL.goal) this.finish(true);
      else if (this.time <= 0) { this.time = 0; this.finish(false); }

      this.updateCamera(dt);
      fx.update(dt);
      this.ui.update();
    }

    get comboMult() { const C = PD.TUNE.combo; return Math.min(C.maxMult, 1 + this.combo * C.step); }
    get streakMult() { const S = PD.TUNE.streak; return 1 + Math.min(this.streak, S.max) * S.step; }

    addCombo(n) {
      this.combo += n; this.comboT = PD.TUNE.combo.window;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
    }

    breakCombo() {
      if (this.combo >= 2) {
        this.fx.text(this.player.x, this.player.y - 74, 'COMBO BROKEN', '#ff4d6d', 17, 1.0);
        PD.Sfx.comboBreak();
      }
      this.combo = 0; this.comboT = 0;
    }

    canAnger() { return this.peds.filter((n) => n.angry).length < PD.TUNE.npc.maxAngry; }

    // Personality-specific bump comedy.
    bumpReaction(n) {
      const fx = this.fx;
      if (n.kind === 'phone') { fx.burst(n.x, n.y, 6, ['#2b2d42', '#9bf6ff'], 200, { size: 4, shape: 'sq', life: 0.8 }); fx.text(n.x, n.y - 24, 'PHONE YEET', '#9bf6ff', 15, 0.9); }
      else if (n.kind === 'tourist') { n.flash = 0.3; fx.text(n.x, n.y - 24, '*CLICK*', '#ffffff', 15, 0.8); }
      else if (n.kind === 'jogger') fx.burst(n.x, n.y, 6, ['#7fd3ff'], 140, { size: 3, life: 0.5 });
      else if (n.kind === 'nervous') fx.text(n.x, n.y - 24, 'faints', '#ff8fa3', 14, 0.9);
    }

    slap(n, nx, ny) {
      const p = this.player;
      if (p.hitCd > 0) return;
      this.slaps++;
      p.vx = -nx * 320; p.vy = -ny * 320;
      this.fx.text(p.x, p.y - 50, PD.pick(['SLAP!', 'WHAP!', 'BONK!']), '#ff4d6d', 28, 1.0);
      PD.Sfx.slap();
      this.crash(PD.TUNE.npc.slapPower, 'slap');
      n.calmDown(PD.pick(['And STAY late!', 'Hmph. Better.', 'Next time, be ON TIME!', 'That felt good.']));
      this.ui.ticker('The angry customer got you. They feel much better now.');
    }

    // Dash start / denied / recharged / clean-dash bonus.
    dashEvents(dt) {
      const p = this.player, ev = p.events, fx = this.fx;
      this.deniedT = Math.max(0, this.deniedT - dt);
      if (ev.dashed) {
        PD.Sfx.dash(); fx.dust(p.x, p.y);
        this.dash.misses = 0; this.dash.crashes = this.crashes; this.dash.evalT = 0;
      }
      if (ev.denied && this.deniedT <= 0) {
        this.deniedT = 0.6; PD.Sfx.denied();
        fx.text(p.x, p.y - 44, `DASH ${p.dashCd.toFixed(1)}s`, '#9aa0b5', 14, 0.6);
      }
      if (ev.ready) PD.Sfx.dashReady();
      // Judge the dash shortly after it ends so near misses on the way out still count.
      if (ev.dashEnded) this.dash.evalT = 0.35;
      if (this.dash.evalT > 0) {
        this.dash.evalT -= dt;
        if (this.dash.evalT <= 0 && this.dash.misses > 0 && this.crashes === this.dash.crashes) {
          this.addCombo(1);
          const pts = Math.round(PD.TUNE.cleanDash.pointsPerMiss * this.dash.misses * this.comboMult);
          this.score += pts; this.stuntPts += pts; this.cleanDashes++; this.ui.scorePop(pts, '#4cc9f0');
          fx.text(p.x, p.y - 64, `CLEAN DASH +${pts}`, '#4cc9f0', 18, 1.1);
          PD.Sfx.cleanDash();
        }
      }
    }

    // A near miss is a CLEAN PASS: you enter the danger zone around something while moving
    // fast enough, then leave it without crashing into anything. Touching it cancels the reward.
    nearMissCheck(e, gap, pad, kind, eligible, dt) {
      const NM = PD.TUNE.nearMiss;
      e.nmCd = Math.max(0, (e.nmCd || 0) - dt);
      if (gap < 0) { e.nmPending = false; return; } // contact: no reward
      if (gap < pad) {
        if (!e.nmPending && eligible && e.nmCd <= 0) {
          e.nmPending = true; e.nmCrash = this.crashes; e.nmDash = this.player.dashT > 0;
        }
        return;
      }
      if (!e.nmPending) return;
      e.nmPending = false; e.nmCd = NM.perTargetCooldown;
      if (this.crashes !== e.nmCrash || this.state !== 'playing') return;
      this.awardNearMiss(e, kind, e.nmDash);
    }

    awardNearMiss(e, kind, dashed) {
      const p = this.player, fx = this.fx, NM = PD.TUNE.nearMiss;
      this.addCombo(1);
      const pts = Math.round(NM.points[kind] * (dashed ? NM.dashMult : 1) * this.comboMult);
      this.score += pts; this.stuntPts += pts; this.nearMisses++; this.ui.scorePop(pts, '#9bf6ff');
      if (dashed) this.dash.misses++;
      const label = kind === 'car' ? PD.pick(['NEAR MISS!', 'TOO CLOSE!', 'HOLY HONK!']) : dashed ? PD.pick(['THREADED IT!', 'WHOOSH!', 'SLICK!']) : 'CLOSE CALL!';
      fx.text(p.x, p.y - 46, `${label} +${pts}`, kind === 'car' ? '#ffbe0b' : '#9bf6ff', 17 + Math.min(this.combo, 8), 1.0);
      fx.burst(p.x, p.y, 6, ['#ffffff', '#9bf6ff'], 160, { size: 4, life: 0.4 });
      PD.Sfx.nearMiss(this.combo);
      if (kind === 'ped' && e.speak && e.sayT <= 0 && Math.random() < 0.6) e.speak(PD.pick(['Whoa!', 'Eek!', 'Was that a person?!', 'My hair!']), 1.1);
    }

    updateCamera(dt) {
      const p = this.player, map = this.map;
      const tx = PD.clamp(p.x + p.vx * 0.35 - VW / 2, 0, map.pw - VW);
      const ty = PD.clamp(p.y + p.vy * 0.35 - VH / 2, 0, map.ph - VH);
      const k = 1 - Math.exp(-6 * dt);
      this.cam.x += (tx - this.cam.x) * k; this.cam.y += (ty - this.cam.y) * k;
    }

    // Pick a destination that nobody is already waiting for, if possible.
    pickDestination() {
      const taken = new Set([...this.player.packages, ...this.loose.map((l) => l.pkg)].map((k) => k.dest));
      let options = this.map.destinations.filter((b) => !taken.has(b));
      if (!options.length) options = this.map.destinations;
      // Favour addresses that are not right next to the depot, but keep some short hops.
      const dep = this.map.depot;
      const far = options.filter((b) => PD.dist(b.zone.x, b.zone.y, dep.x, dep.y) > 300);
      return PD.pick(far.length && Math.random() < 0.8 ? far : options);
    }

    pickup() {
      const p = this.player;
      // Every package in play gets its own ribbon colour so markers never get confused.
      const used = new Set([...p.packages, ...this.loose.map((l) => l.pkg)].map((k) => k.color));
      const color = PD.PKG_COLORS.find((c) => !used.has(c)) || PD.pick(PD.PKG_COLORS);
      const pkg = PD.makePackage(this.pickDestination(), this.t, color);
      const T = PD.PKG_TYPES[pkg.type];
      p.packages.push(pkg);
      this.pickupCd = 0.35; this.firstPickup = true;
      PD.Sfx.pickup();
      this.fx.text(p.x, p.y - 40 - p.packages.length * 8, `+ ${pkg.item}`, pkg.color, 16, 1.1);
      if (T.label) this.fx.text(p.x, p.y - 62 - p.packages.length * 8, T.label, T.color, 14, 1.1);
      if (pkg.type === 'heavy') PD.Sfx.heavyPickup();
      // First time each type shows up, explain what it does.
      const TIPS = { fragile: 'FRAGILE: even small bumps crack it. Deliver it pristine for a big bonus!', heavy: 'HEAVY: you walk slower and dash shorter. Big bonus on delivery.', oversized: 'OVERSIZED: you are wider, turn wide and the wind loves you. Bonus on delivery.' };
      if (TIPS[pkg.type] && !this.seenTypes.has(pkg.type)) { this.seenTypes.add(pkg.type); this.ui.ticker(TIPS[pkg.type]); }
      else this.ui.ticker(`Picked up: ${pkg.item}${T.label ? ` (${T.label.toLowerCase()})` : ''} for ${pkg.dest.name}.`);
    }

    deliver(pkg) {
      const p = this.player, fx = this.fx;
      p.packages.splice(p.packages.indexOf(pkg), 1);
      const h = Math.max(0, pkg.health);
      const age = this.t - pkg.pickedAt;
      const speedBonus = Math.max(0, Math.round(120 - age * 2.5));
      const mult = this.streakMult;
      this.addCombo(PD.TUNE.combo.deliveryGain);
      const cmult = this.comboMult;
      const P = PD.TUNE.packages[pkg.type || 'standard'];
      let typeBonus = P.bonus || 0, typeLabel = '';
      if (pkg.type === 'heavy') typeLabel = 'HEAVY LIFTING';
      else if (pkg.type === 'oversized') typeLabel = 'BIG ONE';
      else if (pkg.type === 'fragile' && h >= P.pristineAt) { typeBonus += P.pristineBonus; typeLabel = 'FRAGILE & PRISTINE'; this.pristine++; }
      const pts = Math.round((100 + h * 1.5 + speedBonus + typeBonus) * mult * cmult);
      this.score += pts; this.delivered++; this.streak++;
      this.maxStreak = Math.max(this.maxStreak, this.streak);
      const z = pkg.dest.zone;
      const verdict = h > 85 ? 'PRISTINE!' : h > 60 ? 'Mostly intact' : h > 30 ? 'Is it... ticking?' : "It's basically soup";
      const quotes = h > 85 ? ['Wow, thanks!', 'Perfect!', 'Marry me!'] : h > 60 ? ['Eh, close enough.', 'Thanks... I guess'] : h > 30 ? ['Why is it wet?', 'It was a VASE.'] : ['...', 'I want a refund.', 'Is that... blood?'];
      fx.confetti(z.x, z.y);
      fx.text(z.x, z.y - 40, `+${pts}`, '#ffe066', 32, 1.5);
      fx.text(z.x, z.y - 14, verdict, h > 60 ? '#06d6a0' : '#ff8fa3', 18, 1.5);
      if (typeLabel) fx.text(z.x, z.y + 12, `${typeLabel} +${typeBonus}`, PD.PKG_TYPES[pkg.type].color === '#6c757d' ? '#dee2e6' : PD.PKG_TYPES[pkg.type].color, 15, 1.5);
      if (mult > 1) fx.text(z.x, z.y - 66, `x${mult.toFixed(2)} STREAK`, '#4cc9f0', 16, 1.4);
      if (cmult > 1) fx.text(z.x, z.y - 86, `x${cmult.toFixed(1)} COMBO`, '#c77dff', 16, 1.4);
      fx.shake(4);
      this.thanks.push({ x: z.x, y: z.y - 20, str: PD.pick(quotes), t: 2.2 });
      PD.Sfx.deliver();
      p.speak(PD.pick(['Delivered!', 'Signed, sealed!', 'Nailed it!', 'You\'re welcome!']), 1.2);
      this.ui.ticker(`${pkg.dest.name} got their ${pkg.item} (${Math.round(h)}% intact). +${pts}`);
      this.ui.flashScore(); this.ui.scorePop(pts);
    }

    crash(power, kind) {
      const p = this.player, fx = this.fx;
      if (p.hitCd > 0) return;
      p.hitCd = 0.35; p.squash = 0.4;
      this.crashes++;
      this.breakCombo();
      const dmg = PD.clamp((power - 90) * 0.17, 3, 48);
      const mag = PD.clamp(power / 28, 3, 16);
      fx.shake(mag); fx.stars(p.x, p.y - 10); fx.dust(p.x, p.y);
      if (p.packages.some((k) => k.type === 'fragile')) PD.Sfx.glassTink();
      fx.text(p.x + PD.rand(-10, 10), p.y - 34, PD.pick(CRASH_WORDS), PD.pick(['#ffffff', '#ffe066', '#ff8fa3']), 20 + mag);
      PD.Sfx.bonk(Math.min(1.5, power / 250));
      if (kind !== 'car' && kind !== 'ped' && Math.random() < 0.6) p.speak(PD.pick(SELF_LINES));
      if (power > 250) p.stun = Math.max(p.stun, 0.35);
      if (!p.packages.length) return;
      this.streak = 0;
      let total = 0;
      for (const pkg of p.packages) {
        const d = dmg * pkg.fragility * PD.rand(0.7, 1.3);
        pkg.health -= d; total += d;
      }
      fx.text(p.x + 24, p.y - 52, `-${Math.round(total / p.packages.length)}% pkg`, '#ff4d6d', 15, 1.0);
      // Big hits knock the top package off the stack.
      if (power > 280 && p.packages.length) {
        const pkg = p.packages.pop();
        if (pkg.health > 0) {
          const a = Math.random() * Math.PI * 2;
          this.loose.push(new PD.LoosePackage(pkg, p.x, p.y, Math.cos(a) * 200 + p.vx * 0.4, Math.sin(a) * 200 + p.vy * 0.4));
          this.ui.ticker(`The ${pkg.item} went flying! Go pick it up.`);
        } else p.packages.push(pkg);
      }
      for (const pkg of p.packages.slice()) if (pkg.health <= 0) this.destroyPackage(pkg);
    }

    // Small knock that is not a crash: only fragile packages notice (no combo break, no crash count).
    chip(impact) {
      const p = this.player, F = PD.TUNE.packages.fragile;
      if (p.chipCd > 0) return;
      const frag = p.packages.filter((k) => k.type === 'fragile');
      if (!frag.length) return;
      p.chipCd = 0.4;
      for (const k of frag) k.health -= F.chipDamage * (impact / 100) * PD.rand(0.8, 1.2);
      this.fx.text(p.x + 18, p.y - 40, PD.pick(['crack', 'tink!', '*clink*']), '#ff8fa3', 13, 0.7);
      PD.Sfx.glassTink();
      for (const k of frag.slice()) if (k.health <= 0) this.destroyPackage(k);
    }

    destroyPackage(pkg) {
      const p = this.player, fx = this.fx;
      p.packages.splice(p.packages.indexOf(pkg), 1);
      this.destroyed++;
      this.score = Math.max(0, this.score - 50);
      fx.burst(p.x, p.y - 20, 40, ['#d39a5b', '#a86f3c', pkg.color, '#ffffff', '#ffe066'], 330, { life: 1.2 });
      fx.text(p.x, p.y - 70, 'KABOOM!', '#ff4d6d', 30, 1.4);
      fx.text(p.x, p.y - 46, `RIP ${pkg.item}`, '#ffffff', 15, 1.6);
      fx.shake(14);
      PD.Sfx.explode();
      p.speak(PD.pick(['It was like that already.', 'They will never know.', 'Oops.']), 1.6);
      this.ui.ticker(`The ${pkg.item} for ${pkg.dest.name} is destroyed. -50`);
    }

    finish(won) {
      if (this.state !== 'playing') return;
      this.won = won;
      this.chaos.stop();
      this.wind.x = this.wind.y = 0;
      const timeBonus = won ? Math.round(this.time) * 10 : 0;
      this.score += timeBonus;
      const s = this.score;
      let stars = 0, rank;
      if (won && s >= PD.TUNE.scoring.threeStars) { stars = 3; rank = 'Employee of the Month'; }
      else if (won) { stars = 2; rank = 'Surprisingly Competent'; }
      else if (this.delivered >= 4) { stars = 1; rank = 'Adequate Human'; }
      else if (this.delivered >= 1) { rank = 'Walking Insurance Claim'; }
      else { rank = 'Fired (Spiritually)'; }
      const newBest = s > this.best;
      if (newBest) { this.best = s; try { localStorage.setItem('pd-best', String(s)); } catch (e) { /* private mode */ } }
      this.results = {
        won, score: s, timeBonus, stars, rank, newBest, best: this.best,
        delivered: this.delivered, goal: LEVEL.goal, destroyed: this.destroyed, crashes: this.crashes, pristine: this.pristine,
        bumps: this.bumps, carHits: this.carHits, maxStreak: this.maxStreak,
        events: this.chaos.count, slaps: this.slaps, duration: LEVEL.time - Math.max(0, this.time),
        nearMisses: this.nearMisses, cleanDashes: this.cleanDashes, maxCombo: this.maxCombo, stuntPts: this.stuntPts,
      };
      this.state = 'ending'; this.endT = 1.6;
      // Upload to the global leaderboard in the background; gameplay never waits for it.
      if (PD.Backend.enabled) {
        this.ui.online('', 'Uploading score...');
        const run = this.results;
        PD.Backend.submitRun(run).then((r) => {
          if (this.results !== run) return; // a newer shift already finished
          this.ui.onSubmit(r);
          if (r && r.code === '53400') setTimeout(() => PD.Backend.flush().then((f) => { const x = f.results[0]; if (x && this.results === run) this.ui.onSubmit(x); }), 22000);
        });
      } else this.ui.online('', '');
      if (won) { PD.Sfx.win(); for (let i = 0; i < 4; i++) this.fx.confetti(this.player.x + PD.rand(-120, 120), this.player.y + PD.rand(-80, 80)); }
      else PD.Sfx.lose();
      this.ui.show('ending');
    }

    // ------------------------------------------------------------ render
    render() {
      const g = this.g, p = this.player, map = this.map, fx = this.fx;
      g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      g.imageSmoothingEnabled = true;
      const cx = Math.round(this.cam.x + fx.shakeX), cy = Math.round(this.cam.y + fx.shakeY);
      g.fillStyle = '#2b2140'; g.fillRect(0, 0, VW, VH);
      // Blit only the visible part of the pre-rendered town.
      const sx = PD.clamp(cx, 0, map.pw - VW), sy = PD.clamp(cy, 0, map.ph - VH);
      g.drawImage(map.canvas, sx, sy, VW, VH, sx - cx, sy - cy, VW, VH);
      g.save(); g.translate(-cx, -cy);

      const playing = this.state !== 'start' && this.state !== 'results';
      if (playing) {
        this.drawDepotZone(g);
        this.drawDestinations(g);
      }
      for (const o of this.obstacles) if (o.area) o.draw(g);
      for (const l of this.loose) l.draw(g);
      for (const o of this.obstacles) if (!o.area) o.draw(g);
      for (const n of this.peds) n.draw(g);
      for (const c of this.cars) c.draw(g);
      if (playing) p.draw(g, this.time < 20);
      fx.draw(g);
      for (const n of this.peds) if (n.sayT > 0) PD.drawBubble(g, n.x, n.y - 10, n.say);
      for (const th of this.thanks) PD.drawBubble(g, th.x, th.y - 20, th.str);
      if (playing && p.sayT > 0) PD.drawBubble(g, p.x, p.y - 22 - p.packages.length * 9, p.say);
      g.restore();

      if (playing) {
        this.chaos.drawScreen(g);
        this.drawArrows(g);
        this.drawMinimap(g);
        if (this.time < 20) { // red panic vignette
          const a = 0.18 + Math.sin(this.t * 8) * 0.08;
          const grd = g.createRadialGradient(VW / 2, VH / 2, VH * 0.35, VW / 2, VH / 2, VH * 0.85);
          grd.addColorStop(0, 'rgba(255,0,60,0)'); grd.addColorStop(1, `rgba(255,0,60,${a})`);
          g.fillStyle = grd; g.fillRect(0, 0, VW, VH);
        }
      }
    }

    drawDepotZone(g) {
      const d = this.map.depot, p = this.player;
      const room = p.packages.length < p.capacity;
      const pulse = 1 + Math.sin(this.t * 4) * 0.06;
      g.save();
      g.globalAlpha = room ? 1 : 0.45;
      g.strokeStyle = '#ffbe0b'; g.lineWidth = 5; g.setLineDash([14, 10]); g.lineDashOffset = -this.t * 30;
      g.beginPath(); g.arc(d.x, d.y, d.r * pulse, 0, Math.PI * 2); g.stroke();
      g.setLineDash([]);
      g.fillStyle = 'rgba(255,190,11,0.18)'; g.fill();
      // Stack of waiting packages.
      for (let i = 0; i < 3; i++) PD.drawBox(g, d.x - 22 + i * 22, d.y - 46, 18, PD.PKG_COLORS[i], 0, 100);
      g.font = '900 16px "Trebuchet MS", sans-serif'; g.textAlign = 'center';
      g.lineWidth = 4; g.strokeStyle = '#2b2140'; g.fillStyle = '#ffbe0b';
      const label = room ? 'PICKUP' : 'HANDS FULL';
      g.strokeText(label, d.x, d.y + d.r - 10); g.fillText(label, d.x, d.y + d.r - 10);
      g.restore();
    }

    // Everything the courier should head to: carried packages (active) and dropped ones.
    targets() {
      const list = this.player.packages.map((k) => ({ dest: k.dest, color: k.color, active: true }));
      for (const l of this.loose) list.push({ dest: l.pkg.dest, color: l.pkg.color, active: false });
      return list;
    }

    drawDestinations(g) {
      for (const { dest: b, color: col, active } of this.targets()) {
        const z = b.zone;
        const pulse = 1 + Math.sin(this.t * 5 + b.destIndex) * 0.12;
        g.save();
        g.globalAlpha = active ? 1 : 0.5;
        g.fillStyle = col + '44'; g.strokeStyle = col; g.lineWidth = 4;
        g.beginPath(); g.arc(z.x, z.y, 24 * pulse, 0, Math.PI * 2); g.fill(); g.stroke();
        g.lineWidth = 2; g.beginPath(); g.arc(z.x, z.y, 34 * pulse, 0, Math.PI * 2); g.stroke();
        // Bouncing arrow + name tag.
        const by = z.y - 44 + Math.sin(this.t * 6 + b.destIndex) * 5;
        g.fillStyle = col; g.strokeStyle = '#2b2140'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(z.x - 10, by - 10); g.lineTo(z.x + 10, by - 10); g.lineTo(z.x, by + 4); g.closePath(); g.stroke(); g.fill();
        g.font = '800 13px "Trebuchet MS", sans-serif'; g.textAlign = 'center';
        g.lineWidth = 4; g.strokeText(b.name, z.x, by - 16); g.fillStyle = '#fff'; g.fillText(b.name, z.x, by - 16);
        g.restore();
      }
    }

    // Edge-of-screen arrows pointing at off-screen targets (or the depot when empty-handed).
    drawArrows(g) {
      const p = this.player;
      const items = this.targets().filter((t) => t.active).map((t) => ({ x: t.dest.zone.x, y: t.dest.zone.y, col: t.color, label: t.dest.name }));
      if (p.packages.length < p.capacity && (!p.packages.length || this.delivered === 0)) items.push({ x: this.map.depot.x, y: this.map.depot.y, col: '#ffbe0b', label: 'DEPOT' });
      for (const it of items) {
        const sx = it.x - this.cam.x, sy = it.y - this.cam.y;
        if (sx > 20 && sx < VW - 20 && sy > 20 && sy < VH - 20) continue;
        const cx = VW / 2, cy = VH / 2, dx = sx - cx, dy = sy - cy;
        const m = 38, k = Math.min((VW / 2 - m) / Math.abs(dx || 1e-6), (VH / 2 - m) / Math.abs(dy || 1e-6));
        // Keep arrows clear of the HUD cards at the top.
        const ax0 = PD.clamp(cx + dx * k, 34, VW - 34);
        // Keep left-edge arrows below the combo card when it is showing.
        const top = this.combo > 0 && ax0 < 170 ? 165 : 110;
        const ax = ax0, ay = PD.clamp(cy + dy * k, top, VH - 34), ang = Math.atan2(dy, dx);
        g.save(); g.translate(ax, ay);
        g.save(); g.rotate(ang);
        g.fillStyle = it.col; g.strokeStyle = '#2b2140'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(18, 0); g.lineTo(-10, -13); g.lineTo(-4, 0); g.lineTo(-10, 13); g.closePath(); g.stroke(); g.fill();
        g.restore();
        const dist = Math.round(Math.hypot(it.x - p.x, it.y - p.y) / 10);
        g.font = '800 12px "Trebuchet MS", sans-serif'; g.textAlign = 'center';
        g.lineWidth = 4; g.strokeStyle = '#2b2140'; g.fillStyle = '#fff';
        const ly = ay > VH / 2 ? -22 : 30;
        g.strokeText(`${it.label} · ${dist}m`, 0, ly); g.fillText(`${it.label} · ${dist}m`, 0, ly);
        g.restore();
      }
    }

    drawMinimap(g) {
      const mm = this.minimap, s = mm.s, w = mm.canvas.width, h = mm.canvas.height;
      const x = VW - w - 14, y = VH - h - 14;
      g.save();
      g.fillStyle = 'rgba(43,33,64,0.85)'; g.beginPath(); g.roundRect(x - 6, y - 6, w + 12, h + 12, 10); g.fill();
      g.globalAlpha = 0.9; g.drawImage(mm.canvas, x, y); g.globalAlpha = 1;
      g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 1;
      g.strokeRect(x + this.cam.x * s, y + this.cam.y * s, VW * s, VH * s);
      const dot = (px, py, col, r) => { g.fillStyle = col; g.beginPath(); g.arc(x + px * s, y + py * s, r, 0, Math.PI * 2); g.fill(); };
      for (const c of this.cars) dot(c.x, c.y, '#ffffff', 2);
      dot(this.map.depot.x, this.map.depot.y, '#ffbe0b', 4);
      for (const t of this.targets()) if (t.active) dot(t.dest.zone.x, t.dest.zone.y, t.color, 4 + Math.sin(this.t * 6));
      for (const l of this.loose) dot(l.x, l.y, '#d39a5b', 3);
      g.strokeStyle = '#2b2140'; g.lineWidth = 2;
      dot(this.player.x, this.player.y, '#ff8c42', 4.5);
      g.beginPath(); g.arc(x + this.player.x * s, y + this.player.y * s, 4.5, 0, Math.PI * 2); g.stroke();
      g.restore();
    }
  }

  PD.Game = Game;
  PD.VW = VW; PD.VH = VH;
})(window.PD);
