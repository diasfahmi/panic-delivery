// Central audio manager: one AudioContext, four buses (master > music / sfx / env), autoplay
// unlock, spatial one-shots, voice limiting. Every public method is safe to call before the audio
// is unlocked or when Web Audio is missing: it simply does nothing.
import { VoiceLimiter } from './voiceLimiter.js';
import { SFX } from './sfx.js';

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.bus = null;
    this.noise = null;
    this.limiter = new VoiceLimiter({ maxPerSound: 3, minInterval: 0.045, maxTotal: 28 });
    this.volumes = { master: 0.8, music: 0.5, sfx: 0.9, env: 0.7, muted: false };
    this.listener = { x: 0, y: 0, z: 0 };
    this.onUnlock = [];
    this.failed = false;
  }

  get ready() { return !!this.ctx && this.ctx.state === 'running'; }

  /** Call from a user gesture (click / key / touch). Creates or resumes the context. */
  unlock() {
    if (this.failed) return;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) { this.failed = true; return; }
        this.ctx = new AC({ latencyHint: 'interactive' });
        const c = this.ctx;
        const master = c.createGain();
        const comp = c.createDynamicsCompressor(); // glue + protect against clipping when many sounds overlap
        comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
        master.connect(comp).connect(c.destination);
        this.bus = { master, music: c.createGain(), sfx: c.createGain(), env: c.createGain() };
        for (const k of ['music', 'sfx', 'env']) this.bus[k].connect(master);
        // 2 s of white noise, shared by every noisy sound.
        const len = c.sampleRate * 2;
        this.noise = c.createBuffer(1, len, c.sampleRate);
        const d = this.noise.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this.applyVolumes(true);
        const cbs = this.onUnlock; this.onUnlock = [];
        cbs.forEach((f) => { try { f(this); } catch (e) { console.warn('audio unlock hook failed', e); } });
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch (e) {
      this.failed = true;
      console.warn('Audio unavailable:', e);
    }
  }

  whenReady(fn) { if (this.ctx) fn(this); else this.onUnlock.push(fn); }

  setVolumes(v) { Object.assign(this.volumes, v); this.applyVolumes(); }

  applyVolumes(instant = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, v = this.volumes;
    const set = (g, val) => (instant ? g.gain.setValueAtTime(val, t) : g.gain.setTargetAtTime(val, t, 0.05));
    set(this.bus.master, v.muted ? 0 : v.master);
    set(this.bus.music, v.music * 0.6);
    set(this.bus.sfx, v.sfx);
    set(this.bus.env, v.env * 0.8);
  }

  /** Pause everything (tab hidden / game paused menus keep music). */
  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }

  setListener(x, y, z, fx, fz) {
    this.listener = { x, y, z };
    if (!this.ctx) return;
    const L = this.ctx.listener, t = this.ctx.currentTime;
    if (L.positionX) {
      L.positionX.setTargetAtTime(x, t, 0.02); L.positionY.setTargetAtTime(y, t, 0.02); L.positionZ.setTargetAtTime(z, t, 0.02);
      L.forwardX.setTargetAtTime(fx, t, 0.02); L.forwardY.setTargetAtTime(0, t, 0.02); L.forwardZ.setTargetAtTime(fz, t, 0.02);
      L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
    } else if (L.setPosition) {
      L.setPosition(x, y, z); L.setOrientation(fx, 0, fz, 0, 1, 0);
    }
  }

  /** Spatial output node for a world position (or the bus itself if no position). */
  spatial(bus, at) {
    if (!at) return bus;
    const p = this.ctx.createPanner();
    p.panningModel = 'equalpower';
    p.distanceModel = 'inverse';
    p.refDistance = 5; p.rolloffFactor = 1.3; p.maxDistance = 150;
    if (p.positionX) { p.positionX.value = at.x; p.positionY.value = at.y || 1; p.positionZ.value = at.z; } else p.setPosition(at.x, at.y || 1, at.z);
    p.connect(bus);
    return p;
  }

  /**
   * Play a synthesized one-shot. opts: { vol, pitch, vary (random pitch +-), at: {x,y,z}, bus: 'sfx'|'env'|'music',
   * maxPerSound, minInterval }. Returns true if it played.
   */
  play(name, opts = {}) {
    if (!this.ready || this.volumes.muted) return false;
    const recipe = SFX[name];
    if (!recipe) { console.warn('unknown sound', name); return false; }
    const now = this.ctx.currentTime;
    // Skip sounds too far away to hear (saves voices).
    if (opts.at && Math.hypot(opts.at.x - this.listener.x, opts.at.z - this.listener.z) > 140) return false;
    const dur = recipe.dur || 0.5;
    if (!this.limiter.allow(name, now, dur, opts)) return false;
    const vary = opts.vary ?? recipe.vary ?? 0.06;
    const pitch = (opts.pitch || 1) * (1 + (Math.random() * 2 - 1) * vary);
    const vol = (opts.vol ?? 1) * (1 + (Math.random() * 2 - 1) * 0.08);
    const out = this.spatial(this.bus[opts.bus || recipe.bus || 'sfx'], opts.at);
    try { recipe.play(this, out, now + 0.005, { pitch, vol }); } catch (e) { console.warn('sound failed', name, e); }
    if (out !== this.bus.sfx && out !== this.bus.env && out !== this.bus.music) setTimeout(() => { try { out.disconnect(); } catch (e) { /* gone */ } }, (dur + 0.5) * 1000);
    return true;
  }

  // ---- small building blocks used by the recipes
  osc(type, freq, t) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t); return o; }
  gain(v = 0) { const g = this.ctx.createGain(); g.gain.value = v; return g; }
  noiseSrc(t, dur) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise; s.loop = true;
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
    return s;
  }
  filter(type, freq, q = 1) { const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; return f; }
  /** Attack/decay envelope on a gain param. */
  env(g, t, peak, attack, decay, curve = 'exp') {
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    if (curve === 'exp') g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    else g.gain.linearRampToValueAtTime(0, t + attack + decay);
  }
}
