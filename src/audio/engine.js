// Continuous vehicle sounds for the player's scooter: engine (pitch follows rpm, brightness follows
// throttle), tyre skid, and wind at speed. Built once, then only parameters change each frame.
export class EngineSound {
  constructor(a) {
    const c = a.ctx;
    this.a = a;
    this.out = a.gain(0);
    this.out.connect(a.bus.sfx);

    // Engine: saw + sub square + detuned saw -> soft clip -> lowpass.
    this.mix = a.gain(1);
    this.oscs = [['sawtooth', 1, 0.5], ['square', 0.5, 0.35], ['sawtooth', 2.01, 0.18]].map(([type, mult, lvl]) => {
      const o = c.createOscillator(); o.type = type; o.frequency.value = 50 * mult;
      const g = a.gain(lvl); o.connect(g).connect(this.mix); o.start();
      return { o, mult };
    });
    // "Chug": amplitude modulation at half the base frequency (single-cylinder feel).
    this.am = a.gain(0.75);
    this.lfo = c.createOscillator(); this.lfo.frequency.value = 25;
    const lfoDepth = a.gain(0.25); this.lfo.connect(lfoDepth).connect(this.am.gain); this.lfo.start();
    const shaper = c.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(2.2 * x); }
    shaper.curve = curve;
    this.lp = a.filter('lowpass', 600, 1.2);
    this.engineGain = a.gain(0);
    this.mix.connect(this.am).connect(shaper).connect(this.lp).connect(this.engineGain).connect(this.out);
    // CVT belt whine of a "motor matic".
    this.whine = c.createOscillator(); this.whine.type = 'sine'; this.whine.frequency.value = 400;
    this.whineGain = a.gain(0); this.whine.connect(this.whineGain).connect(this.out); this.whine.start();

    // Skid: looping noise through a bandpass.
    const n1 = c.createBufferSource(); n1.buffer = a.noise; n1.loop = true; n1.start();
    const skf = a.filter('bandpass', 1700, 1.3);
    this.skidGain = a.gain(0);
    n1.connect(skf).connect(this.skidGain).connect(this.out);
    // Wind rush.
    const n2 = c.createBufferSource(); n2.buffer = a.noise; n2.loop = true; n2.start(0, 0.7);
    this.windLp = a.filter('lowpass', 500, 0.5);
    this.windGain = a.gain(0);
    n2.connect(this.windLp).connect(this.windGain).connect(this.out);
    this.active = false;
  }

  /** bike: simulation state; active: false in menus/pause (engine fades out). */
  update(bike, active) {
    const c = this.a.ctx, t = c.currentTime, k = 0.06;
    if (active !== this.active) { this.out.gain.setTargetAtTime(active ? 1 : 0, t, 0.15); this.active = active; }
    if (!active) return;
    const rpm = bike.rpm, thr = Math.max(0, bike.throttle), sp = bike.speed;
    const base = 30 + rpm * 105; // Hz
    for (const { o, mult } of this.oscs) o.frequency.setTargetAtTime(base * mult, t, k);
    this.lfo.frequency.setTargetAtTime(base * 0.5, t, k);
    this.lp.frequency.setTargetAtTime(380 + 1900 * thr * (0.4 + rpm) + (bike.boosting ? 900 : 0), t, k);
    this.engineGain.gain.setTargetAtTime(0.16 + 0.2 * thr + 0.06 * rpm + (bike.boosting ? 0.06 : 0), t, k);
    this.whine.frequency.setTargetAtTime(380 + rpm * 900, t, k);
    this.whineGain.gain.setTargetAtTime(0.012 * thr + 0.008 * Math.min(1, sp / 16), t, k);
    this.skidGain.gain.setTargetAtTime(bike.skid * 0.33, t, 0.03);
    const w = Math.min(1, sp / 22);
    this.windGain.gain.setTargetAtTime(w * w * 0.16, t, 0.1);
    this.windLp.frequency.setTargetAtTime(350 + w * 900, t, 0.1);
  }
}
