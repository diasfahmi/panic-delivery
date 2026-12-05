// Juice: particles, floating text, speech bubbles and screen shake.
(function (PD) {
  class FX {
    constructor() { this.parts = []; this.texts = []; this.shakeMag = 0; this.shakeX = 0; this.shakeY = 0; }

    burst(x, y, n, colors, speed = 200, opts = {}) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random() * 0.7);
        this.parts.push({
          x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
          life: opts.life || PD.rand(0.5, 1.1), max: 1, size: opts.size || PD.rand(3, 7),
          color: PD.pick(colors), rot: Math.random() * 6, vr: PD.rand(-10, 10),
          shape: opts.shape || PD.pick(['sq', 'tri']), drag: opts.drag || 3,
        });
        this.parts[this.parts.length - 1].max = this.parts[this.parts.length - 1].life;
      }
    }
    confetti(x, y) { this.burst(x, y, 60, ['#ff4d6d', '#ffbe0b', '#4cc9f0', '#06d6a0', '#8338ec', '#ffffff'], 380, { drag: 2.2, life: 1.4 }); }
    dust(x, y) { this.burst(x, y, 10, ['#d9cbb5', '#bcae95', '#ffffff'], 120, { size: 5, life: 0.5, shape: 'sq' }); }
    stars(x, y) { this.burst(x, y, 8, ['#ffe066', '#fff'], 220, { shape: 'star', size: 7, life: 0.7 }); }

    text(x, y, str, color = '#fff', size = 22, life = 1.2) {
      this.texts.push({ x, y, str, color, size, life, max: life, rot: PD.rand(-0.15, 0.15) });
    }

    // Scaled by the player's screen-shake setting (Off / Low / Normal / High).
    shake(mag) { this.shakeMag = Math.max(this.shakeMag, mag * (PD.Settings ? PD.Settings.shakeScale : 1)); }
    // Impact sparks flying back along the collision normal.
    sparks(x, y, nx, ny, n = 8) {
      const base = Math.atan2(ny, nx);
      for (let i = 0; i < n; i++) {
        const a = base + PD.rand(-0.9, 0.9), s = PD.rand(150, 320);
        this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.3, max: 0.3, size: PD.rand(2, 4), color: PD.pick(['#fff', '#ffe066', '#ffbe0b']), rot: a, vr: 0, shape: 'sq', drag: 6 });
      }
    }

    update(dt) {
      for (const p of this.parts) {
        p.x += p.vx * dt; p.y += p.vy * dt;
        const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k;
        p.rot += p.vr * dt; p.life -= dt;
      }
      this.parts = this.parts.filter((p) => p.life > 0);
      for (const t of this.texts) { t.y -= 40 * dt; t.life -= dt; }
      this.texts = this.texts.filter((t) => t.life > 0);
      this.shakeMag = Math.max(0, this.shakeMag - 40 * dt);
      this.shakeX = (Math.random() * 2 - 1) * this.shakeMag;
      this.shakeY = (Math.random() * 2 - 1) * this.shakeMag;
    }

    draw(g) {
      for (const p of this.parts) {
        g.save(); g.globalAlpha = Math.min(1, p.life / p.max * 1.5);
        g.translate(p.x, p.y); g.rotate(p.rot); g.fillStyle = p.color;
        const s = p.size;
        if (p.shape === 'sq') g.fillRect(-s / 2, -s / 2, s, s * 0.6);
        else if (p.shape === 'tri') { g.beginPath(); g.moveTo(0, -s); g.lineTo(s, s); g.lineTo(-s, s); g.closePath(); g.fill(); }
        else PD.drawStar(g, 0, 0, s, s / 2.2);
        g.restore();
      }
      for (const t of this.texts) {
        const k = t.life / t.max, pop = k > 0.85 ? 1 + (k - 0.85) * 3 : 1;
        g.save(); g.globalAlpha = Math.min(1, k * 2.5);
        g.translate(t.x, t.y); g.rotate(t.rot); g.scale(pop, pop);
        g.font = `900 ${t.size}px "Trebuchet MS", "Arial Black", sans-serif`;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = '#2b2140';
        g.strokeText(t.str, 0, 0); g.fillStyle = t.color; g.fillText(t.str, 0, 0);
        g.restore();
      }
    }
  }

  PD.drawStar = (g, x, y, r1, r2, n = 5) => {
    g.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const r = i % 2 ? r2 : r1, a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
      g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    g.closePath(); g.fill();
  };

  // Speech bubble used by courier and pedestrians.
  PD.drawBubble = (g, x, y, str) => {
    g.save();
    g.font = '800 13px "Trebuchet MS", sans-serif';
    const w = g.measureText(str).width + 14, h = 22;
    const bx = x - w / 2, by = y - h - 10;
    g.fillStyle = '#fff'; g.strokeStyle = '#2b2140'; g.lineWidth = 2;
    g.beginPath(); g.roundRect(bx, by, w, h, 8); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(x - 5, by + h - 1); g.lineTo(x, by + h + 7); g.lineTo(x + 5, by + h - 1); g.closePath();
    g.fill(); g.stroke();
    g.fillRect(x - 4, by + h - 3, 8, 3);
    g.fillStyle = '#2b2140'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(str, x, by + h / 2 + 1);
    g.restore();
  };

  PD.FX = FX;
})(window.PD);
