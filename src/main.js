import './style.css';
import { Game } from './game.js';

// Public backend config, embedded at build time (see vite.config.js). Used from Phase 5.
export const CONFIG = typeof __PD_CONFIG__ !== 'undefined' ? __PD_CONFIG__ : { supabaseUrl: '', supabaseAnonKey: '' };

function boot() {
  const canvas = document.getElementById('view');
  let gl = null;
  try { const probe = document.createElement('canvas'); gl = probe.getContext('webgl2') || probe.getContext('webgl'); } catch (e) { /* no WebGL */ }
  if (!gl) {
    document.getElementById('loading').innerHTML = 'Browser kamu belum mendukung WebGL, jadi versi 3D tidak bisa jalan.<br><a href="./classic/">Main versi klasik (2D)</a>';
    return;
  }
  const game = new Game(canvas);
  game.init();
  document.getElementById('loading').classList.add('hidden');

  // Debug / test hooks. Harmless in a single-player game; used by the automated tests.
  window.PD3 = {
    version: '3.0.0-alpha.3',
    game,
    debug: {
      drive(state) { game.input.override = state; },
      release() { game.input.override = null; },
      teleport(x, z, heading = game.bike.heading) {
        Object.assign(game.bike, { x, z, heading, vx: 0, vz: 0, y: 0, vy: 0, stun: 0, speed: 0, forward: 0, lateral: 0 });
        game.prev = { ...game.bike }; game.chase.snap({ ...game.bike, gy: 0 });
      },
      /** Run the simulation synchronously (deterministic, independent of frame rate). */
      step(seconds, input = {}) {
        const n = Math.round(seconds * 60), ev = [];
        for (let i = 0; i < n; i++) ev.push(...game.simStep(1 / 60, input));
        game.prev = { ...game.bike };
        return ev;
      },
      /** Delivery state, as plain data. */
      jobs: () => ({
        offers: game.jobs.offers.map((o) => ({ id: o.id, type: o.type, title: o.address.title, area: o.address.areaName, pay: o.pay, timeLimit: o.timeLimit, cod: o.cod })),
        active: game.jobs.active.map((j) => ({ id: j.id, type: j.type, state: j.state, title: j.address.title, stand: j.address.stand, remaining: j.remaining, condition: j.condition, cod: j.cod, personality: j.personality })),
        target: (({ kind, x, z }) => ({ kind, x, z }))(game.jobs.target()),
        slots: game.jobs.usedSlots(), profile: { ...game.profile }, tune: { maxSpeed: game.bike.tune.maxSpeed, radius: game.bike.tune.radius },
      }),
      /** Replace the board with offers of the given types (tests). */
      offers(types, seed = 5, twist = null) { game.newJobs(seed); game.jobs.offers = types.map((t) => Object.assign(game.jobs.makeOffer(t), { twist })); },
      /** Living city state, as plain data. */
      npcs: () => ({
        vehicles: game.traffic.snapshot(), peds: game.peds.snapshot(),
        depots: Object.fromEntries(Object.entries(game.traffic.depots).map(([k, d]) => [k, d.booth])), bubbles: game.bubbles.active(),
      }),
      bike: () => ({ ...game.bike, tune: undefined }),
      stats: () => ({ fps: game.frames.fps, calls: game.gfx.renderer.info.render.calls, triangles: game.gfx.renderer.info.render.triangles, quality: game.gfx.quality, cityTriangles: game.cityTriangles }),
      /** Average brightness + variance of the rendered frame (detects a blank canvas). */
      pixels() {
        game.gfx.renderer.render(game.gfx.scene, game.gfx.camera);
        const g = game.gfx.renderer.getContext(), w = g.drawingBufferWidth, h = g.drawingBufferHeight;
        const px = new Uint8Array(4 * 64 * 64);
        g.readPixels(Math.floor(w / 2) - 32, Math.floor(h / 2) - 32, 64, 64, g.RGBA, g.UNSIGNED_BYTE, px);
        let sum = 0, sum2 = 0, n = 0;
        for (let i = 0; i < px.length; i += 4) { const v = (px[i] + px[i + 1] + px[i + 2]) / 3; sum += v; sum2 += v * v; n++; }
        const mean = sum / n;
        return { mean, variance: sum2 / n - mean * mean };
      },
      audio: () => ({ ready: game.audio.ready, state: game.audio.ctx && game.audio.ctx.state, voices: game.audio.limiter.count(game.audio.ctx ? game.audio.ctx.currentTime : 0), music: game.music && game.music.current, engine: !!game.engine }),
    },
  };
}

boot();
