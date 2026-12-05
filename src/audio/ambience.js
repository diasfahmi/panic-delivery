// Contextual city ambience on the env bus: looping beds (traffic rumble, market crowd) mixed by the
// part of town the player is in, plus occasional positioned one-shots (birds, chickens, far horns,
// passing motorbikes, warung chatter, market sellers) placed around the listener so distant sounds
// feel distant. Real NPC vehicles nearby add their own horns and pass-bys (game.js).
const MIX = { // bed levels + one-shot table per area key
  road: { traffic: 1, crowd: 0.1, shots: [['farHorn', 0.5], ['passBy', 0.5]] },
  downtown: { traffic: 1, crowd: 0.15, shots: [['farHorn', 0.6], ['passBy', 0.25], ['chatter', 0.15]] },
  market: { traffic: 0.45, crowd: 1, shots: [['vendorCall', 0.3], ['clatter', 0.25], ['chatter', 0.2], ['farHorn', 0.15], ['cluck', 0.1]] },
  kampung: { traffic: 0.25, crowd: 0.12, shots: [['chirp', 0.3], ['cluck', 0.25], ['chatter', 0.3], ['passBy', 0.15]] },
  residential: { traffic: 0.3, crowd: 0.05, shots: [['chirp', 0.45], ['bark', 0.25], ['chatter', 0.1], ['passBy', 0.2]] },
  hub: { traffic: 0.55, crowd: 0.2, shots: [['passBy', 0.6], ['farHorn', 0.4]] },
};

export class Ambience {
  constructor(a) {
    const c = a.ctx;
    this.a = a;
    this.out = a.gain(0); this.out.connect(a.bus.env);
    const loop = (offset) => { const s = c.createBufferSource(); s.buffer = a.noise; s.loop = true; s.start(0, offset); return s; };
    // Traffic: deep filtered rumble.
    this.traffic = a.gain(0);
    loop(0.3).connect(a.filter('lowpass', 260, 0.6)).connect(this.traffic).connect(this.out);
    // Crowd murmur: two voice-band filters, slowly breathing.
    this.crowd = a.gain(0);
    const crowdMix = a.gain(1);
    const n = loop(1.1);
    n.connect(a.filter('bandpass', 520, 1.6)).connect(crowdMix);
    n.connect(a.filter('bandpass', 1250, 2.2)).connect(crowdMix);
    const trem = a.gain(0.6);
    const lfo = c.createOscillator(); lfo.frequency.value = 0.35; const lfoG = a.gain(0.25); lfo.connect(lfoG).connect(trem.gain); lfo.start();
    crowdMix.connect(trem).connect(this.crowd).connect(this.out);
    this.levels = { traffic: 0, crowd: 0 };
    this.next = 2;
    this.active = false;
  }

  update(dt, areaKey, pos, active) {
    const t = this.a.ctx.currentTime;
    if (active !== this.active) { this.out.gain.setTargetAtTime(active ? 1 : 0.25, t, 0.4); this.active = active; }
    const m = MIX[areaKey] || MIX.road;
    for (const k of ['traffic', 'crowd']) {
      this.levels[k] += (m[k] - this.levels[k]) * Math.min(1, dt * 0.8);
    }
    this.traffic.gain.setTargetAtTime(0.22 * this.levels.traffic, t, 0.2);
    this.crowd.gain.setTargetAtTime(0.2 * this.levels.crowd, t, 0.2);
    if (!active) return;
    this.next -= dt;
    if (this.next <= 0) {
      this.next = 1.5 + Math.random() * 3.5;
      let r = Math.random(), name = m.shots[0][0];
      for (const [s, p] of m.shots) { if ((r -= p) <= 0) { name = s; break; } }
      const ang = Math.random() * Math.PI * 2, dist = 14 + Math.random() * 40;
      this.a.play(name, { bus: 'env', at: { x: pos.x + Math.cos(ang) * dist, y: 2, z: pos.z + Math.sin(ang) * dist }, vol: 0.9 });
    }
  }
}
