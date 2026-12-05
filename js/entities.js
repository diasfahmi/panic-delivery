// Courier, pedestrians, cars, obstacles and loose packages.
(function (PD) {
  const TAU = Math.PI * 2;

  // Package types change how the courier handles (see PD.TUNE.packages).
  const ITEMS = {
    standard: [
      { name: 'Live Lobster', f: 0.8 }, { name: 'Mystery Goo', f: 1.0 }, { name: 'Spicy Salsa', f: 1.1 }, { name: 'Angry Bees', f: 0.9 },
      { name: 'Tax Documents', f: 0.5 }, { name: 'Emotional Support Cactus', f: 0.9 }, { name: 'Haunted Doll', f: 0.7 },
    ],
    fragile: [
      { name: 'Fragile Vase', f: 1.0 }, { name: 'Wedding Cake', f: 1.05 }, { name: 'Glass Swan', f: 1.15 }, { name: 'A Single Egg', f: 1.25 },
      { name: 'Ice Sculpture', f: 0.95 }, { name: 'Jello Tower', f: 1.1 }, { name: "Grandma's Dentures", f: 0.9 }, { name: 'Antique Clock', f: 0.9 },
    ],
    heavy: [
      { name: 'Bowling Ball', f: 0.5 }, { name: 'Anvil (Decorative)', f: 0.4 }, { name: 'Box of Bricks', f: 0.5 }, { name: 'Cast-Iron Bathtub', f: 0.45 },
      { name: 'Accordion', f: 0.8 },
    ],
    oversized: [
      { name: '100 Rubber Ducks', f: 0.7 }, { name: 'Inflatable Flamingo', f: 0.8 }, { name: 'Mattress', f: 0.6 }, { name: 'Giant Teddy Bear', f: 0.6 },
      { name: 'Surfboard', f: 0.9 },
    ],
  };
  PD.ITEMS = ITEMS;
  PD.PKG_TYPES = { standard: { label: '', color: '' }, fragile: { label: 'FRAGILE', color: '#ff4d6d' }, heavy: { label: 'HEAVY', color: '#6c757d' }, oversized: { label: 'OVERSIZED', color: '#8338ec' } };
  PD.pickPackageType = () => {
    const W = PD.TUNE.packages.weights;
    let r = Math.random() * Object.values(W).reduce((a, b) => a + b, 0);
    for (const [k, w] of Object.entries(W)) { r -= w; if (r <= 0) return k; }
    return 'standard';
  };
  PD.makePackage = (dest, now, color, type) => {
    type = type || PD.pickPackageType();
    const it = PD.pick(ITEMS[type]);
    // Fragility = item quirk x type multiplier (fragile 1.7x, heavy 0.35x...).
    const fragility = it.f * PD.TUNE.packages[type].fragility;
    return { item: it.name, type, fragility, health: 100, dest, color, pickedAt: now, wob: Math.random() * TAU };
  };

  // Cardboard box; type changes its look: fragile = red glass sticker, heavy = steel crate, oversized = long box.
  function drawBox(g, x, y, s, color, rot, health, type) {
    const w = type === 'oversized' ? s * 1.7 : s, h = type === 'oversized' ? s * 1.15 : s;
    const heavy = type === 'heavy';
    g.save(); g.translate(x, y); g.rotate(rot);
    g.fillStyle = 'rgba(40,30,70,0.25)'; g.fillRect(-w / 2 + 2, -h / 2 + 3, w, h);
    g.fillStyle = heavy ? (health < 35 ? '#5c636a' : '#8d99ae') : health < 35 ? '#a86f3c' : '#d39a5b'; g.fillRect(-w / 2, -h / 2, w, h);
    g.fillStyle = heavy ? '#adb5bd' : '#f0bf82'; g.beginPath(); g.moveTo(-w / 2, -h / 2); g.lineTo(w / 2, -h / 2); g.lineTo(0, 0); g.closePath(); g.fill();
    g.fillStyle = color; g.fillRect(-w / 2, -2.5, w, 5);
    g.strokeStyle = heavy ? '#343a40' : '#7a4b22'; g.lineWidth = heavy ? 2.2 : 1.5; g.strokeRect(-w / 2, -h / 2, w, h);
    if (heavy) { g.fillStyle = '#343a40'; for (const [cx, cy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.fillRect(cx * (w / 2 - 3) - 1, cy * (h / 2 - 3) - 1, 2, 2); }
    if (type === 'fragile') { // red sticker with a wine glass
      g.fillStyle = '#ff4d6d'; g.fillRect(w / 2 - 8, -h / 2 + 1, 7, 7);
      g.strokeStyle = '#fff'; g.lineWidth = 1; g.beginPath(); g.moveTo(w / 2 - 6.5, -h / 2 + 2.5); g.lineTo(w / 2 - 2.5, -h / 2 + 2.5); g.lineTo(w / 2 - 4.5, -h / 2 + 5); g.lineTo(w / 2 - 4.5, -h / 2 + 7); g.stroke();
    }
    if (health < 60) { // cracks
      g.strokeStyle = heavy ? '#212529' : '#4a2a10'; g.lineWidth = 1.2; g.beginPath();
      g.moveTo(-w / 2 + 2, -h / 4); g.lineTo(-2, 0); g.lineTo(2, -3); g.lineTo(w / 2 - 2, h / 4); g.stroke();
    }
    g.restore();
  }
  PD.drawBox = drawBox;

  // ---------------- Courier ----------------
  class Player {
    constructor(x, y) {
      this.x = x; this.y = y; this.vx = 0; this.vy = 0; this.r = 13;
      this.angle = -Math.PI / 2; this.packages = []; this.capacity = 3;
      this.stun = 0; this.spin = 0; this.dashT = 0; this.dashCd = 0; this.grip = 1;
      this.walk = 0; this.squash = 0; this.say = null; this.sayT = 0; this.hitCd = 0; this.t = 0;
      this.dashQueue = 0; this.trail = []; this.readyFlash = 0; this.bob = 0; this.chipCd = 0;
      this.events = { dashed: false, denied: false, ready: false, dashEnded: false };
    }
    get dashReady() { return this.dashCd <= 0; }
    // How the current cargo changes handling. Heavy: slow + sluggish + short dash. Oversized: wide + wide turns + sail.
    handling() {
      const P = PD.TUNE.packages;
      let heavy = 0, over = 0;
      for (const k of this.packages) { if (k.type === 'heavy') heavy++; else if (k.type === 'oversized') over++; }
      return {
        heavy, over,
        slow: heavy * P.heavy.slow,
        control: Math.pow(P.heavy.control, heavy) * (over ? P.oversized.control : 1),
        dash: Math.max(P.heavy.minDash, 1 - heavy * P.heavy.dashLoss),
        r: 13 + Math.min(2, over) * P.oversized.radius,
        sail: over ? P.oversized.sail : 1,
      };
    }
    // 0 = just used, 1 = ready.
    get dashCharge() { return 1 - this.dashCd / PD.TUNE.dash.cooldown; }
    speak(str, t = 1.4) { this.say = str; this.sayT = t; }
    get speed() { return Math.hypot(this.vx, this.vy); }

    update(dt, axis, wantDash, map, env) {
      const w0 = (env && env.wind) || { x: 0, y: 0 }, sail = this.handling().sail;
      const wind = { x: w0.x * sail, y: w0.y * sail }; // oversized boxes catch the wind
      this.t += dt;
      const D = PD.TUNE.dash, ev = this.events;
      ev.dashed = ev.denied = ev.ready = ev.dashEnded = false;
      const wasCd = this.dashCd > 0, wasDash = this.dashT > 0;
      for (const k of ['stun', 'spin', 'dashT', 'dashCd', 'sayT', 'hitCd', 'squash', 'dashQueue', 'readyFlash', 'chipCd']) this[k] = Math.max(0, this[k] - dt);
      if (wasCd && this.dashCd <= 0) { ev.ready = true; this.readyFlash = 0.35; }
      if (wasDash && this.dashT <= 0) ev.dashEnded = true;
      const moving = axis.x || axis.y;
      // Dash is edge-triggered (held SPACE never repeats). A press slightly early is buffered.
      if (wantDash) {
        if (this.dashCd <= 0) this.dashQueue = D.buffer;
        else if (this.dashCd <= D.buffer) this.dashQueue = D.buffer + this.dashCd;
        else ev.denied = true;
      }
      if (this.dashQueue > 0 && this.dashCd <= 0 && this.spin <= 0 && moving) {
        this.dashQueue = 0;
        this.dashT = D.duration; this.dashCd = D.cooldown;
        const ds = D.speed * this.handling().dash;
        this.vx = axis.x * ds; this.vy = axis.y * ds;
        this.squash = 0.25; ev.dashed = true; this.dashCount = (this.dashCount || 0) + 1;
      }
      // Afterimages while dashing.
      if (this.dashT > 0) this.trail.push({ x: this.x, y: this.y, a: this.angle, t: 0.25 });
      for (const tr of this.trail) tr.t -= dt;
      this.trail = this.trail.filter((tr) => tr.t > 0);
      const H = this.handling();
      this.r = H.r;
      const maxS = this.dashT > 0 ? D.speed * H.dash : 225 - this.packages.length * 10 - H.slow;
      let control = 11 * this.grip * H.control;
      if (this.stun > 0) control *= 0.3;
      if (this.spin > 0) { control = 0; this.angle += 20 * dt; }
      // Wind shifts the velocity you settle at, so it nudges you but never overpowers you.
      if (moving && control > 0 && this.dashT <= 0) {
        const k = 1 - Math.exp(-control * dt);
        this.vx += (axis.x * maxS + wind.x - this.vx) * k; this.vy += (axis.y * maxS + wind.y - this.vy) * k;
      } else if (this.dashT <= 0) {
        const k = 1 - Math.exp(-(this.spin > 0 ? 0.5 : 7 * this.grip + 0.3) * dt);
        this.vx += (wind.x - this.vx) * k; this.vy += (wind.y - this.vy) * k;
      }
      const sp = this.speed;
      if (sp > 15 && this.spin <= 0) {
        const target = Math.atan2(this.vy, this.vx);
        let d = target - this.angle; d = Math.atan2(Math.sin(d), Math.cos(d));
        this.angle += d * Math.min(1, 14 * dt);
      }
      this.walk += sp * dt * 0.08;
      // Sub-stepped movement so fast dashes cannot tunnel into buildings.
      const steps = Math.max(1, Math.ceil((sp * dt) / 6));
      let hit = null;
      for (let i = 0; i < steps; i++) {
        this.x += (this.vx * dt) / steps; this.y += (this.vy * dt) / steps;
        const h = map.collideCircle(this, 0.55);
        if (h && (!hit || h.impact > hit.impact)) hit = h;
      }
      for (const p of this.packages) p.wob += dt * (4 + sp * 0.04);
      // Idle breathing bob; heavy cargo makes the courier strain.
      this.bob = sp < 20 ? Math.sin(this.t * (H.heavy ? 6 : 3)) * (H.heavy ? 1.6 : 1) : 0;
      return hit;
    }

    draw(g, panic) {
      const { x, y } = this;
      const sp = this.speed, a = this.angle;
      const sq = 1 + Math.sin(this.squash * 30) * this.squash * 0.8;
      // Dash afterimages: ghost silhouettes along the path.
      for (const tr of this.trail) {
        g.save(); g.globalAlpha = (tr.t / 0.25) * 0.35; g.translate(tr.x, tr.y); g.rotate(tr.a);
        g.fillStyle = '#4cc9f0'; g.beginPath(); g.ellipse(0, 0, 13, 13, 0, 0, TAU); g.fill();
        g.restore();
      }
      // Dash cooldown ring under the feet: fills up while recharging, flashes when ready.
      g.save(); g.translate(x, y + 2);
      g.lineWidth = 3.5; g.lineCap = 'round';
      if (this.dashCd > 0) {
        g.strokeStyle = 'rgba(43,33,64,0.35)'; g.beginPath(); g.arc(0, 0, 19, 0, TAU); g.stroke();
        g.strokeStyle = '#4cc9f0'; g.beginPath(); g.arc(0, 0, 19, -Math.PI / 2, -Math.PI / 2 + TAU * this.dashCharge); g.stroke();
      } else if (this.readyFlash > 0) {
        const k = this.readyFlash / 0.35;
        g.globalAlpha = k; g.strokeStyle = '#ffffff'; g.lineWidth = 4;
        g.beginPath(); g.arc(0, 0, 19 + (1 - k) * 14, 0, TAU); g.stroke();
      }
      g.restore();
      g.save(); g.translate(x, y);
      g.fillStyle = 'rgba(40,30,70,0.3)'; g.beginPath(); g.ellipse(3, 6, 15, 11, 0, 0, TAU); g.fill();
      const stretch = this.dashT > 0 ? 1.22 : 1; // lean into the dash
      g.rotate(a); g.scale(sq * stretch, (2 - sq) / stretch);
      // Legs.
      const step = Math.sin(this.walk * 2.2) * Math.min(1, sp / 80) * 7;
      g.fillStyle = '#2b2d42';
      g.beginPath(); g.ellipse(step, -6, 6, 4, 0, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(-step, 6, 6, 4, 0, 0, TAU); g.fill();
      // Flailing arms: the faster we go, the more panicked the arms.
      const flail = Math.sin(this.t * (sp > 150 ? 28 : 10)) * (0.4 + Math.min(1, sp / 200) * 0.9);
      g.fillStyle = '#f6c9a0';
      for (const side of [-1, 1]) {
        g.save(); g.rotate(side * (1.2 + flail * side * 0.6));
        g.beginPath(); g.ellipse(13, 0, 6, 3.5, 0, 0, TAU); g.fill(); g.restore();
      }
      // Body: orange uniform.
      g.fillStyle = '#ff8c42'; g.beginPath(); g.ellipse(0, 0, 11, 13, 0, 0, TAU); g.fill();
      g.fillStyle = '#ffd166'; g.fillRect(-3, -12, 6, 24);
      g.strokeStyle = '#a44a1f'; g.lineWidth = 2; g.beginPath(); g.ellipse(0, 0, 11, 13, 0, 0, TAU); g.stroke();
      // Head + cap.
      g.fillStyle = '#f6c9a0'; g.beginPath(); g.arc(1, 0, 7.5, 0, TAU); g.fill();
      g.fillStyle = '#ef476f'; g.beginPath(); g.arc(-1, 0, 7.5, Math.PI * 0.5, Math.PI * 1.5); g.fill();
      g.fillRect(4, -5, 6, 10);
      g.restore();

      // Package stack: carried above the head, wobbling dangerously.
      const ox = Math.cos(a) * 8, oy = Math.sin(a) * 8;
      this.packages.forEach((p, i) => {
        const wob = Math.sin(p.wob) * (0.08 + Math.min(1, sp / 220) * 0.25) * (i + 1);
        drawBox(g, x + ox + Math.sin(p.wob) * i * 2.5, y + oy - 10 - i * 9 + this.bob, 16, p.color, wob, p.health, p.type);
      });

      if (this.stun > 0 || this.spin > 0) { // cartoon stars
        g.fillStyle = '#ffe066';
        for (let i = 0; i < 3; i++) {
          const sa = this.t * 7 + (i * TAU) / 3;
          PD.drawStar(g, x + Math.cos(sa) * 16, y - 14 + Math.sin(sa) * 6, 5, 2.2);
        }
      }
      if (panic) { // sweat drops when time is running out
        g.fillStyle = '#7fd3ff';
        const d = (this.t * 2) % 1;
        g.beginPath(); g.arc(x + 12, y - 10 + d * 10, 2.5, 0, TAU); g.fill();
      }
      if (this.dashT > 0) {
        g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 3;
        for (let i = 0; i < 3; i++) {
          g.beginPath(); const off = (i - 1) * 8;
          g.moveTo(x - Math.cos(a) * 18 - Math.sin(a) * off, y - Math.sin(a) * 18 + Math.cos(a) * off);
          g.lineTo(x - Math.cos(a) * 40 - Math.sin(a) * off, y - Math.sin(a) * 40 + Math.cos(a) * off);
          g.stroke();
        }
      }
    }
  }

  // ---------------- Pedestrians ----------------
  // Every pedestrian has a personality that changes how they walk, notice the courier and react to bumps.
  const SHIRTS = ['#06d6a0', '#118ab2', '#ef476f', '#8338ec', '#ffd166', '#73d2de', '#f4845f'];
  const HAIR = ['#2b2d42', '#7f5539', '#e9c46a', '#ffffff', '#d62828', '#9d4edd'];
  const BUMP_LINES = ['HEY!', 'MY LATTE!', 'RUDE!', 'I saw my life flash!', "I'll call your manager!", 'OW, MY HIP!', 'Watch it, box boy!', 'Not again...', 'AAAAA!', 'My podcast!'];
  const IDLE_LINES = ['Nice hat!', 'Is that my package?', 'Slow down!', 'Lovely day.', 'Where is my order?!', 'Hi courier!'];
  PD.BUMP_LINES = BUMP_LINES;
  const PERSONALITIES = {
    stroller: { w: 30, speed: [40, 70], pause: 0.06, bump: BUMP_LINES, surprise: ['!', 'Oh!', 'Yikes!', 'Careful!'], idle: IDLE_LINES },
    jogger: { w: 20, speed: [95, 120], pause: 0.02, bump: ['MY PERSONAL BEST!', 'I was in the ZONE!', 'Cardio ruined!'], surprise: ['On your left!', 'Coming through!'], idle: ['Hup hup!', '10k today!'] },
    phone: { w: 18, speed: [28, 45], pause: 0.14, bump: ['MY PHONE!', 'I was LIVE!', 'Not the screen!'], surprise: ['Hm?', '...huh?'], idle: ['lol', 'Wait, what?', 'brb', '*scrolling*'], notice: 45 },
    nervous: { w: 14, speed: [55, 80], pause: 0.05, bump: ['I KNEW IT!', 'Why always me?!', 'EEEEK!'], surprise: ['EEK!', 'NOPE!', 'Not today!'], idle: ['Is it safe?', '*nervous whistling*'], notice: 100 },
    tourist: { w: 10, speed: [35, 55], pause: 0.2, bump: ['Ze camera!', 'Is this a local custom?', 'Wonderful service!'], surprise: ['Photo!', 'Ooh, a courier!'], idle: ['Click!', 'So pretty!', 'Where is ze museum?'] },
    grumpy: { w: 8, speed: [45, 65], pause: 0.08, bump: ['THAT DOES IT!', 'OH, YOU\'RE DONE!', 'COME HERE!'], surprise: ['Slow DOWN!', 'Hooligan!', 'In MY day...'], idle: ['Hmph.', 'Kids these days.', 'Get off my sidewalk.'] },
  };
  PD.PERSONALITIES = PERSONALITIES;
  const ANGRY_LINES = ['WHERE IS MY PACKAGE?!', 'GET BACK HERE!', 'I WANT A REFUND!', 'ONE STAR!', 'YOU!!!'];
  const CALM_LINES = ['...fine.', 'Ugh, whatever.', 'I need a nap.', 'This isn\'t over.', '*grumble*'];
  function pickPersonality() {
    let r = Math.random() * Object.values(PERSONALITIES).reduce((a, p) => a + p.w, 0);
    for (const [k, p] of Object.entries(PERSONALITIES)) { r -= p.w; if (r <= 0) return k; }
    return 'stroller';
  }

  class Pedestrian {
    constructor(map, tx, ty, kind) {
      this.map = map; this.tx = tx; this.ty = ty; this.ptx = tx; this.pty = ty;
      this.x = (tx + 0.5) * PD.TILE; this.y = (ty + 0.5) * PD.TILE; this.vx = 0; this.vy = 0;
      this.r = 10;
      this.kind = kind || pickPersonality(); this.P = PERSONALITIES[this.kind];
      this.jogger = this.kind === 'jogger';
      this.speed = PD.rand(...this.P.speed);
      this.shirt = PD.pick(SHIRTS); this.hair = this.kind === 'grumpy' ? '#cfcfcf' : PD.pick(HAIR);
      this.state = 'walk'; this.timer = 0; this.angle = 0; this.walk = Math.random() * 10; this.spinA = 0;
      this.say = null; this.sayT = 0; this.bumpCd = 0;
      this.surpriseT = 0; this.reactCd = 0; this.hop = 0; this.flash = 0; this.steamT = 0; this.angryReason = null;
      this.pickNext();
    }
    speak(str, t = 1.6) { this.say = str; this.sayT = t; }
    get angry() { return this.state === 'angry'; }
    pickNext() {
      const n = [[1, 0], [-1, 0], [0, 1], [0, -1]]
        .map(([dx, dy]) => [this.tx + dx, this.ty + dy])
        .filter(([x, y]) => this.map.get(x, y) === PD.T.SIDEWALK && !(x === this.ptx && y === this.pty));
      const choice = n.length ? PD.pick(n) : [this.ptx, this.pty];
      this.ptx = this.tx; this.pty = this.ty;
      [this.tx, this.ty] = choice;
    }
    knock(vx, vy) {
      this.state = 'knocked'; this.timer = 1.1; this.vx = vx; this.vy = vy; this.spinA = 0;
      this.speak(PD.pick(this.P.bump));
      this.bumpCd = 0.8;
    }
    becomeAngry(duration, reason) {
      this.state = 'angry'; this.timer = duration; this.angryReason = reason || 'bump';
      this.speak(PD.pick(ANGRY_LINES), 1.8); this.hop = 0.35;
    }
    calmDown(line) {
      this.speak(line || PD.pick(CALM_LINES), 1.6);
      this.angryReason = null;
      this.recover();
    }
    // Courier came close and fast: react according to personality.
    notice(player) {
      this.reactCd = PD.rand(3, 5); this.surpriseT = 0.7; this.hop = 0.3;
      this.speak(PD.pick(this.P.surprise), 1.1);
      if (this.kind === 'nervous') { // leap sideways, away from the courier's path
        const sp = Math.max(1, player.speed), fx = player.vx / sp, fy = player.vy / sp;
        const side = (this.x - player.x) * -fy + (this.y - player.y) * fx >= 0 ? 1 : -1;
        this.state = 'dodge'; this.timer = 0.45; this.vx = -fy * side * 300; this.vy = fx * side * 300;
        this.dodges = (this.dodges || 0) + 1;
      } else if (this.kind === 'tourist') this.flash = 0.25;
    }
    update(dt, game) {
      for (const k of ['sayT', 'bumpCd', 'surpriseT', 'reactCd', 'hop', 'flash']) this[k] = Math.max(0, this[k] - dt);
      if (this.state === 'knocked') {
        this.timer -= dt; this.spinA += dt * 18;
        const k = Math.exp(-3 * dt); this.vx *= k; this.vy *= k;
        this.x += this.vx * dt; this.y += this.vy * dt;
        this.map.collideCircle(this, 0.6);
        if (this.timer <= 0) {
          // Grumpy people sometimes get back up and give chase.
          if (this.kind === 'grumpy' && game && game.state === 'playing' && game.canAnger && game.canAnger() && Math.random() < PD.TUNE.npc.grumpyAngerChance) {
            this.becomeAngry(PD.TUNE.npc.grumpyAngerTime, 'bump');
            if (game.ui) game.ui.ticker('Uh oh. That grumpy pedestrian is coming for you!');
          } else this.recover();
        }
        return;
      }
      if (this.state === 'angry') {
        this.timer -= dt; this.steamT += dt; this.walk += dt * 14;
        const p = game && game.player;
        if (!p || game.state !== 'playing' || this.timer <= 0) { this.calmDown(); return; }
        const dx = p.x - this.x, dy = p.y - this.y, d = Math.hypot(dx, dy) || 1;
        const sp = PD.TUNE.npc.angrySpeed;
        this.vx = (dx / d) * sp; this.vy = (dy / d) * sp; this.angle = Math.atan2(dy, dx);
        this.x += this.vx * dt; this.y += this.vy * dt;
        this.map.collideCircle(this, 0);
        if (this.sayT <= 0 && Math.random() < dt * 0.8) this.speak(PD.pick(ANGRY_LINES), 1.3);
        return;
      }
      if (this.state === 'dodge') {
        this.timer -= dt;
        const k = Math.exp(-4 * dt); this.vx *= k; this.vy *= k;
        this.x += this.vx * dt; this.y += this.vy * dt;
        this.map.collideCircle(this, 0.3);
        if (this.timer <= 0) this.recover();
        return;
      }
      // Awareness: the courier zooming past makes people jump.
      if (game && game.state === 'playing' && this.reactCd <= 0) {
        const p = game.player, d = PD.dist(p.x, p.y, this.x, this.y);
        if (d < (this.P.notice || 75) && p.speed > PD.TUNE.npc.noticeSpeed) {
          this.notice(p);
          if (this.state === 'dodge') return; // don't let the walk step overwrite the leap
        }
      }
      if (this.state === 'pause') { this.timer -= dt; if (this.timer <= 0) this.state = 'walk'; return; }
      const gx = (this.tx + 0.5) * PD.TILE, gy = (this.ty + 0.5) * PD.TILE;
      const dx = gx - this.x, dy = gy - this.y, d = Math.hypot(dx, dy);
      if (d < 2) {
        this.x = gx; this.y = gy;
        if (this.state === 'return') this.state = 'walk';
        if (Math.random() < this.P.pause) {
          this.state = 'pause'; this.timer = PD.rand(0.8, 2.2);
          if (this.kind === 'tourist') { this.flash = 0.25; if (Math.random() < 0.3) this.speak('Click!', 0.8); }
        }
        this.pickNext();
        return;
      }
      // Phone people wobble as they walk; joggers bob.
      const wob = this.kind === 'phone' ? Math.sin(this.walk * 0.7) * 0.5 : 0;
      const ux = dx / d, uy = dy / d;
      this.vx = (ux - uy * wob) * this.speed; this.vy = (uy + ux * wob) * this.speed;
      this.x += this.vx * dt; this.y += this.vy * dt;
      this.angle = Math.atan2(dy, dx); this.walk += this.speed * dt * 0.1;
      if (this.state === 'return') {
        this.timer -= dt;
        this.map.collideCircle(this, 0);
        if (this.timer <= 0) { this.x = gx; this.y = gy; this.state = 'walk'; } // give up and teleport-shuffle
      } else if (wob) this.map.collideCircle(this, 0);
    }
    recover() {
      // Walk back to the nearest sidewalk tile.
      const cx = Math.floor(this.x / PD.TILE), cy = Math.floor(this.y / PD.TILE);
      let best = null, bd = Infinity;
      for (let y = cy - 4; y <= cy + 4; y++) for (let x = cx - 4; x <= cx + 4; x++) {
        if (this.map.get(x, y) !== PD.T.SIDEWALK) continue;
        const d = Math.hypot(x - cx, y - cy);
        if (d < bd) { bd = d; best = [x, y]; }
      }
      if (best) { this.tx = best[0]; this.ty = best[1]; this.ptx = best[0]; this.pty = best[1]; }
      this.state = 'return'; this.timer = 4;
    }
    draw(g) {
      const { x, y } = this, angry = this.state === 'angry';
      const hop = Math.sin((this.hop / 0.35) * Math.PI) * 6;
      g.save(); g.translate(x, y);
      g.fillStyle = 'rgba(40,30,70,0.25)'; g.beginPath(); g.ellipse(2, 5, 11, 8, 0, 0, TAU); g.fill();
      g.translate(0, -hop);
      if (angry) g.translate(Math.sin(this.walk * 3) * 1.5, 0); // trembling with rage
      g.rotate(this.state === 'knocked' ? this.spinA : this.angle);
      const moving = ['walk', 'return', 'angry', 'dodge'].includes(this.state);
      const step = moving ? Math.sin(this.walk * 2) * 5 : 0;
      g.fillStyle = '#3d405b';
      g.beginPath(); g.ellipse(step, -4, 4.5, 3, 0, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(-step, 4, 4.5, 3, 0, 0, TAU); g.fill();
      const shirt = angry ? '#e63946' : this.shirt;
      g.fillStyle = shirt; g.beginPath(); g.ellipse(0, 0, 8, 10, 0, 0, TAU); g.fill();
      g.strokeStyle = PD.shade(shirt, -0.4); g.lineWidth = 1.5; g.stroke();
      if (this.kind === 'tourist') { g.fillStyle = '#f1e3b3'; g.beginPath(); g.arc(0, 0, 8.5, 0, TAU); g.fill(); g.strokeStyle = '#b89c55'; g.stroke(); }
      g.fillStyle = angry ? '#ff6b6b' : this.hair; g.beginPath(); g.arc(0, 0, 5.5, 0, TAU); g.fill();
      if (this.jogger) { g.fillStyle = '#ff006e'; g.fillRect(-1, -6, 2, 12); }
      if (this.kind === 'phone' && this.state !== 'knocked') { // glowing phone held in front
        g.fillStyle = '#9bf6ff'; g.globalAlpha = 0.35; g.beginPath(); g.arc(11, 0, 6, 0, TAU); g.fill(); g.globalAlpha = 1;
        g.fillStyle = '#2b2d42'; g.fillRect(8, -3, 5, 6);
      }
      if (this.kind === 'tourist') { g.fillStyle = '#2b2d42'; g.fillRect(7, -4, 5, 8); }
      g.restore();
      if (this.flash > 0) { // camera flash
        g.save(); g.globalAlpha = this.flash * 3; g.fillStyle = '#fff';
        g.beginPath(); g.arc(x + Math.cos(this.angle) * 12, y + Math.sin(this.angle) * 12, 9, 0, TAU); g.fill(); g.restore();
      }
      if (this.state === 'knocked') {
        g.fillStyle = '#ffe066';
        for (let i = 0; i < 3; i++) { const a = this.spinA * 0.5 + (i * TAU) / 3; PD.drawStar(g, x + Math.cos(a) * 13, y - 10 + Math.sin(a) * 5, 4, 1.8); }
      }
      if (angry) { // steam puffs + anger mark
        g.fillStyle = 'rgba(255,255,255,0.8)';
        for (let i = 0; i < 2; i++) {
          const k = (this.steamT * 1.6 + i * 0.5) % 1;
          g.globalAlpha = 1 - k; g.beginPath(); g.arc(x + (i ? 7 : -7), y - 12 - k * 16, 3 + k * 4, 0, TAU); g.fill();
        }
        g.globalAlpha = 1;
        PD.drawMark(g, x, y - 30, '!!', '#ff4d6d');
      } else if (this.surpriseT > 0) PD.drawMark(g, x, y - 26 - hop, '!', '#ffbe0b');
    }
  }
  PD.IDLE_LINES = IDLE_LINES;
  // Little exclamation tag over a head.
  PD.drawMark = (g, x, y, str, col) => {
    g.save(); g.font = '900 16px "Trebuchet MS", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 4; g.strokeStyle = '#2b2140'; g.strokeText(str, x, y); g.fillStyle = col; g.fillText(str, x, y); g.restore();
  };

  // ---------------- Cars ----------------
  const CAR_COLORS = ['#e63946', '#2a9d8f', '#f4a261', '#457b9d', '#ffb703', '#9d4edd', '#ffffff'];
  class Car {
    constructor(lane, pos, opts = {}) {
      this.lane = lane; this.rush = !!opts.rush; this.leaving = false; this.gone = false;
      this.dx = lane.horiz ? lane.dir : 0; this.dy = lane.horiz ? 0 : lane.dir;
      this.x = lane.horiz ? pos : lane.coord; this.y = lane.horiz ? lane.coord : pos;
      this.cruise = opts.speed || PD.rand(105, 150); this.speed = this.cruise;
      this.color = PD.pick(CAR_COLORS); this.hl = 29; this.hw = 15;
      this.waitT = 0; this.honkCd = 0;
      this.icecream = Math.random() < 0.2;
    }
    // Position of point p in car-local coordinates (along, lateral).
    local(px, py) {
      const dx = px - this.x, dy = py - this.y;
      return { along: dx * this.dx + dy * this.dy, lat: -dx * this.dy + dy * this.dx };
    }
    update(dt, game) {
      this.honkCd = Math.max(0, this.honkCd - dt);
      let blocked = false, blockedByPlayer = false;
      const check = (e) => {
        const l = this.local(e.x, e.y);
        if (l.along > this.hl - 4 && l.along < this.hl + 60 && Math.abs(l.lat) < this.hw + (e.r || 12)) return true;
        return false;
      };
      if (check(game.player)) { blocked = true; blockedByPlayer = true; }
      for (const p of game.peds) if (!blocked && check(p)) blocked = true;
      for (const c of game.cars) {
        if (c === this || blocked) continue;
        if (check({ x: c.x, y: c.y, r: 14 })) blocked = true;
      }
      if (blocked) this.waitT += dt; else this.waitT = 0;
      // Impatient drivers eventually just go (slowly) to avoid gridlock.
      const target = blocked && this.waitT < 2.2 ? 0 : blocked ? 35 : this.cruise;
      this.speed += (target - this.speed) * Math.min(1, (target < this.speed ? 8 : 1.5) * dt);
      if (blockedByPlayer && this.honkCd <= 0 && this.waitT > 0.3) {
        this.honkCd = 2.5; game.fx.text(this.x, this.y - 22, 'HONK!', '#ffbe0b', 18, 0.9); PD.Sfx.honk();
      }
      this.x += this.dx * this.speed * dt; this.y += this.dy * this.speed * dt;
      const m = game.map, pad = 70;
      const out = this.x > m.pw + pad || this.x < -pad || this.y > m.ph + pad || this.y < -pad;
      if (out && this.leaving) { this.gone = true; return; } // rush-hour car drives off the map
      if (this.x > m.pw + pad) this.x = -pad; if (this.x < -pad) this.x = m.pw + pad;
      if (this.y > m.ph + pad) this.y = -pad; if (this.y < -pad) this.y = m.ph + pad;
    }
    // Clearance (px) between a circle's edge and this car's body; negative when overlapping.
    gap(e) {
      const l = this.local(e.x, e.y);
      const da = Math.max(0, Math.abs(l.along) - this.hl), dl = Math.max(0, Math.abs(l.lat) - this.hw);
      return Math.hypot(da, dl) - e.r;
    }
    // Circle vs oriented box. Returns {nx, ny, depth} in world space or null.
    hitCircle(e) {
      const l = this.local(e.x, e.y);
      const ca = PD.clamp(l.along, -this.hl, this.hl), cl = PD.clamp(l.lat, -this.hw, this.hw);
      const da = l.along - ca, dl = l.lat - cl, d = Math.hypot(da, dl);
      if (d >= e.r) return null;
      let na, nl;
      if (d > 0.001) { na = da / d; nl = dl / d; } else { na = 0; nl = l.lat >= 0 ? 1 : -1; }
      return { nx: na * this.dx - nl * this.dy, ny: na * this.dy + nl * this.dx, depth: e.r - d };
    }
    draw(g) {
      g.save(); g.translate(this.x, this.y); g.rotate(Math.atan2(this.dy, this.dx));
      const L = this.hl, Wd = this.hw;
      g.fillStyle = 'rgba(40,30,70,0.3)'; g.beginPath(); g.roundRect(-L + 4, -Wd + 6, L * 2, Wd * 2, 8); g.fill();
      const body = this.icecream ? '#fdfcdc' : this.color;
      g.fillStyle = PD.shade(body, -0.25); g.beginPath(); g.roundRect(-L, -Wd, L * 2, Wd * 2, 8); g.fill();
      g.fillStyle = body; g.beginPath(); g.roundRect(-L + 2, -Wd + 2, L * 2 - 4, Wd * 2 - 4, 7); g.fill();
      // Faceted roof + windscreens.
      g.fillStyle = PD.shade(body, 0.2); g.beginPath(); g.moveTo(-10, -Wd + 3); g.lineTo(10, -Wd + 3); g.lineTo(6, 0); g.lineTo(-14, 0); g.closePath(); g.fill();
      g.fillStyle = PD.shade(body, -0.1); g.beginPath(); g.moveTo(-14, 0); g.lineTo(6, 0); g.lineTo(10, Wd - 3); g.lineTo(-10, Wd - 3); g.closePath(); g.fill();
      g.fillStyle = '#26314d'; g.fillRect(10, -Wd + 4, 8, Wd * 2 - 8); g.fillRect(-20, -Wd + 4, 6, Wd * 2 - 8);
      g.fillStyle = '#fff6b0'; g.fillRect(L - 4, -Wd + 3, 4, 5); g.fillRect(L - 4, Wd - 8, 4, 5);
      if (this.rush) { // rush-hour stripe + flashing headlight beams
        g.fillStyle = '#2b2140'; g.fillRect(-L + 4, -2, L * 2 - 8, 4);
        if (Math.sin(Date.now() / 90) > 0) { g.fillStyle = 'rgba(255,246,176,0.35)'; g.beginPath(); g.moveTo(L, -Wd + 4); g.lineTo(L + 34, -Wd - 6); g.lineTo(L + 34, Wd + 6); g.lineTo(L, Wd - 4); g.closePath(); g.fill(); }
      }
      g.fillStyle = '#ff4d6d'; g.fillRect(-L, -Wd + 3, 3, 5); g.fillRect(-L, Wd - 8, 3, 5);
      if (this.icecream) { // giant cone on the roof
        g.rotate(-Math.atan2(this.dy, this.dx));
        g.fillStyle = '#e9c46a'; g.beginPath(); g.moveTo(-6, 0); g.lineTo(6, 0); g.lineTo(0, 14); g.closePath(); g.fill();
        g.fillStyle = '#ffafcc'; g.beginPath(); g.arc(0, -2, 8, 0, TAU); g.fill();
      }
      g.restore();
    }
  }

  // ---------------- Obstacles ----------------
  const KINDS = {
    cone: { r: 9, push: true, mass: 0.25, solid: true },
    trash: { r: 13, push: true, mass: 0.9, solid: true },
    crate: { r: 16, push: false, solid: true },
    puddle: { r: 26, area: true },
    banana: { r: 10, area: true },
    slick: { r: 32, area: true }, // banana goo from the Banana Disaster event
  };
  class Obstacle {
    constructor(kind, x, y) {
      Object.assign(this, KINDS[kind]);
      this.kind = kind; this.x = x; this.y = y; this.vx = 0; this.vy = 0;
      this.rot = Math.random() * TAU; this.vr = 0; this.spilled = false; this.dead = false;
      this.pop = 0.0001; // spawn pop-in animation
      this.seed = Math.random(); this.z = 0; this.vz = 0; this.event = null; this.fade = 1;
    }
    // Drop from the sky (banana rain). Not active until it lands.
    dropFrom(h) { this.z = h; this.vz = 0; this.pop = 1; return this; }
    update(dt, map) {
      if (this.z > 0) { this.vz += 900 * dt; this.z = Math.max(0, this.z - this.vz * dt); return; }
      this.pop = Math.min(1, this.pop + dt * 3);
      if (!this.push) return;
      this.x += this.vx * dt; this.y += this.vy * dt; this.rot += this.vr * dt;
      const k = Math.exp(-3.5 * dt); this.vx *= k; this.vy *= k; this.vr *= k;
      map.collideCircle(this, 0.5);
    }
    draw(g) {
      const s = this.pop < 1 ? 1 + Math.sin(this.pop * Math.PI) * 0.4 : 1;
      if (this.z > 0) { // falling: growing shadow on the ground, object up in the air
        const k = 1 - Math.min(1, this.z / 400);
        g.fillStyle = `rgba(40,30,70,${0.15 + k * 0.25})`; g.beginPath(); g.ellipse(this.x, this.y, 4 + k * 8, 3 + k * 5, 0, 0, TAU); g.fill();
      }
      g.save(); g.globalAlpha = this.fade; g.translate(this.x, this.y - this.z); g.scale(s * Math.min(1, this.pop * 2), s * Math.min(1, this.pop * 2));
      if (this.kind === 'slick') {
        g.fillStyle = 'rgba(255,214,10,0.45)'; g.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * TAU, rr = this.r * (0.85 + PD.hash(i, 3, this.seed * 1000) * 0.3);
          g.lineTo(Math.cos(a) * rr * 1.15, Math.sin(a) * rr * 0.85);
        }
        g.closePath(); g.fill();
        g.strokeStyle = 'rgba(180,140,0,0.6)'; g.lineWidth = 2; g.setLineDash([6, 5]); g.stroke(); g.setLineDash([]);
        g.strokeStyle = '#ffd60a'; g.lineWidth = 4; g.lineCap = 'round';
        for (let i = 0; i < 3; i++) { const a = i * 2.1 + this.seed * 6; g.beginPath(); g.arc(Math.cos(a) * 12, Math.sin(a) * 8, 6, 0.3, Math.PI - 0.3); g.stroke(); }
      } else if (this.kind === 'puddle') {
        g.fillStyle = 'rgba(90,170,230,0.55)'; g.beginPath();
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * TAU, rr = this.r * (0.8 + PD.hash(i, 1, this.seed * 1000) * 0.35);
          g.lineTo(Math.cos(a) * rr * 1.2, Math.sin(a) * rr * 0.8);
        }
        g.closePath(); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.ellipse(-6, -5, 7, 3, -0.3, 0, TAU); g.fill();
      } else if (this.kind === 'banana') {
        g.rotate(this.rot);
        g.strokeStyle = '#ffd60a'; g.lineWidth = 6; g.lineCap = 'round';
        g.beginPath(); g.arc(0, -4, 9, 0.3, Math.PI - 0.3); g.stroke();
        g.strokeStyle = '#6b4f1d'; g.lineWidth = 3; g.beginPath(); g.moveTo(8, 0); g.lineTo(11, -2); g.stroke();
      } else if (this.kind === 'cone') {
        g.rotate(this.rot);
        g.fillStyle = 'rgba(40,30,70,0.25)'; g.fillRect(-8, -6, 18, 18);
        g.fillStyle = '#e85d04'; g.fillRect(-9, -9, 18, 18);
        g.fillStyle = '#ff8800'; g.beginPath(); g.arc(0, 0, 7, 0, TAU); g.fill();
        g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, 4.5, 0, TAU); g.stroke();
        g.fillStyle = '#ffba08'; g.beginPath(); g.arc(0, 0, 2, 0, TAU); g.fill();
      } else if (this.kind === 'trash') {
        g.rotate(this.rot);
        g.fillStyle = 'rgba(40,30,70,0.25)'; g.beginPath(); g.arc(3, 4, 13, 0, TAU); g.fill();
        g.fillStyle = '#6c757d'; g.beginPath(); g.arc(0, 0, 13, 0, TAU); g.fill();
        g.fillStyle = '#8d99ae'; g.beginPath(); g.arc(0, 0, 10, 0, TAU); g.fill();
        g.strokeStyle = '#5c677d'; g.lineWidth = 2; g.beginPath(); g.moveTo(-10, 0); g.lineTo(10, 0); g.stroke();
        g.fillStyle = '#495057'; g.fillRect(-3, -2, 6, 4);
      } else if (this.kind === 'crate') {
        g.fillStyle = 'rgba(40,30,70,0.25)'; g.fillRect(-12, -11, 32, 32);
        g.fillStyle = '#ffbe0b'; g.fillRect(-16, -16, 32, 32);
        g.strokeStyle = '#2b2140'; g.lineWidth = 4;
        g.beginPath(); g.moveTo(-14, -14); g.lineTo(14, 14); g.moveTo(14, -14); g.lineTo(-14, 14); g.stroke();
        g.lineWidth = 2; g.strokeRect(-16, -16, 32, 32);
      }
      g.restore();
    }
  }

  // ---------------- Loose package (knocked off the stack) ----------------
  class LoosePackage {
    constructor(pkg, x, y, vx, vy) {
      this.pkg = pkg; this.x = x; this.y = y; this.vx = vx; this.vy = vy;
      this.z = 10; this.vz = 260; this.r = 9; this.t = 0; this.rot = 0;
    }
    update(dt, map) {
      this.t += dt;
      this.vz -= 900 * dt; this.z += this.vz * dt;
      if (this.z < 0) { this.z = 0; this.vz = Math.abs(this.vz) > 60 ? -this.vz * 0.45 : 0; }
      if (this.z === 0) { const k = Math.exp(-5 * dt); this.vx *= k; this.vy *= k; }
      this.rot += Math.hypot(this.vx, this.vy) * dt * 0.05;
      this.x += this.vx * dt; this.y += this.vy * dt;
      map.collideCircle(this, 0.5);
    }
    draw(g) {
      g.fillStyle = 'rgba(40,30,70,0.25)'; g.beginPath(); g.ellipse(this.x, this.y + 4, 10, 6, 0, 0, TAU); g.fill();
      drawBox(g, this.x, this.y - this.z, 16, this.pkg.color, this.rot, this.pkg.health, this.pkg.type);
      if (this.z === 0) { // bobbing "pick me up" arrow
        const b = Math.sin(this.t * 6) * 3;
        g.fillStyle = this.pkg.color; g.beginPath();
        g.moveTo(this.x - 6, this.y - 24 + b); g.lineTo(this.x + 6, this.y - 24 + b); g.lineTo(this.x, this.y - 16 + b);
        g.closePath(); g.fill();
      }
    }
  }

  PD.Player = Player; PD.Pedestrian = Pedestrian; PD.Car = Car; PD.Obstacle = Obstacle; PD.LoosePackage = LoosePackage;
})(window.PD);
