// Game orchestrator: owns the world, the player's bike, camera, audio and UI state.
// Simulation runs at a fixed 60 Hz (deterministic); rendering interpolates between steps.
import { buildCity, AREA_INFO } from './world/cityPlan.js';
import { createWorld } from './world/world.js';
import { createBike, stepBike } from './vehicle/motorbike.js';
import { createBikeModel } from './vehicle/bikeModel.js';
import { buildCityMeshes, SIDEWALK_H } from './render/cityBuilder.js';
import { createScene } from './render/scene.js';
import { ChaseCamera } from './render/chaseCamera.js';
import { AudioManager } from './audio/audioManager.js';
import { EngineSound } from './audio/engine.js';
import { Ambience } from './audio/ambience.js';
import { Music } from './audio/music.js';
import { Input } from './core/input.js';
import { loadSettings, saveSettings } from './core/settings.js';
import { ID } from './core/i18n.js';
import { damp, lerp, lerpAngle } from './core/math.js';
import { UI } from './ui/ui.js';
import { createTouchControls, isTouchDevice } from './ui/touch.js';
import { drawCityMap, drawMapFrame } from './ui/mapView.js';
import { G } from './world/cityPlan.js';

const SIM_DT = 1 / 60;
const INTERP = ['x', 'z', 'y', 'lean', 'pitch', 'steer', 'wheelAngle'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.settings = loadSettings();
    this.state = 'menu';
    this.input = new Input().attach(window);
    this.audio = new AudioManager();
    this.audio.setVolumes(this.volumeSettings());
    this.events = []; // recent gameplay events (debug / tests)
    this.counts = {};
    this.frames = { n: 0, acc: 0, fps: 60, ms: 16, slowFor: 0, lastCheck: 0 };
    this.touchSeen = false;
  }

  volumeSettings() { const s = this.settings; return { master: s.master, music: s.music, sfx: s.sfx, env: s.env, muted: s.muted }; }

  init() {
    this.plan = buildCity(7);
    this.world = createWorld(this.plan);
    const startQuality = this.settings.quality === 'auto' ? (isTouchDevice() ? 'medium' : 'high') : this.settings.quality;
    this.gfx = createScene(this.canvas, { antialias: startQuality !== 'low' });
    const city = buildCityMeshes(this.plan);
    this.cityTriangles = city.triangles;
    this.gfx.scene.add(city.group);
    this.model = createBikeModel();
    this.gfx.scene.add(this.model.root);
    this.bike = createBike(this.plan.spawn);
    this.prev = { ...this.bike };
    this.view = { ...this.bike, gy: 0 };
    this.chase = new ChaseCamera(this.gfx.camera, this.world.collision);
    this.chase.shakeScale = this.settings.shake;
    this.setQuality(startQuality);
    this.ui = new UI(this);
    this.touch = createTouchControls(document.getElementById('app'), this.input, this.audio);
    this.updateTouchVisibility();
    window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && !this.touchSeen) { this.touchSeen = true; this.updateTouchVisibility(); } }, { capture: true });
    this.mapBase = drawCityMap(this.plan, 640);
    this.audio.whenReady((a) => {
      this.engine = new EngineSound(a);
      this.ambience = new Ambience(a);
      this.music = new Music(a);
      this.music.play(this.state === 'playing' ? 'roam' : 'menu');
    });
    window.addEventListener('resize', () => { this.gfx.resize(); this.checkOrientation(); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { if (this.state === 'playing') this.pause(); this.audio.suspend(); } else this.audio.resume();
    });
    this.ui.showStats(this.settings.showStats);
    this.checkOrientation();
    this.ui.show('start');
    this.area = { key: null, pending: null, since: 0 };
    this.last = performance.now();
    this.acc = 0;
    requestAnimationFrame((t) => this.frame(t));
    this.ready = true;
  }

  // ---------------------------------------------------------------- state changes
  start() {
    this.audio.unlock();
    if (this.state === 'menu') { this.respawn(); }
    this.state = 'playing';
    this.ui.show('none');
    this.input.clear();
    this.music && this.music.play('roam');
    this.area.key = null;
    this.audio.play('open');
  }
  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused'; this.ui.show('pause'); this.audio.play('close');
    this.music && this.music.play('menu');
  }
  resume() {
    if (this.state !== 'paused' && this.state !== 'map') return;
    this.state = 'playing'; this.ui.show('none'); this.input.clear(); this.last = performance.now(); this.acc = 0;
    this.music && this.music.play('roam');
  }
  toMenu() { this.state = 'menu'; this.ui.show('start'); this.music && this.music.play('menu'); }
  openMap() {
    if (this.state !== 'playing') return;
    this.state = 'map'; this.ui.show('map'); this.audio.play('open');
    const c = this.ui.e.mapCanvas; c.width = c.height = 640;
    this.mapCtx = c.getContext('2d');
  }
  closeMap() { if (this.state === 'map') { this.audio.play('close'); this.resume(); } }
  openSettings() { this.settingsReturn = this.state === 'paused' ? 'pause' : 'start'; this.ui.show('settings'); this.audio.play('open'); }
  closeSettings() { this.ui.show(this.settingsReturn || 'start'); this.audio.play('close'); }
  respawn() {
    const s = this.plan.spawn;
    Object.assign(this.bike, createBike(s));
    this.prev = { ...this.bike };
    this.view = { ...this.bike, gy: 0 };
    this.chase.snap(this.view);
  }

  updateSetting(key, value) {
    this.settings[key] = value;
    saveSettings(this.settings);
    if (['master', 'music', 'sfx', 'env', 'muted'].includes(key)) this.audio.setVolumes(this.volumeSettings());
    if (key === 'quality') this.setQuality(value === 'auto' ? (isTouchDevice() ? 'medium' : 'high') : value);
    if (key === 'touch') this.updateTouchVisibility();
    if (key === 'shake') this.chase.shakeScale = value;
    if (key === 'showStats') this.ui.showStats(value);
  }
  setQuality(q) { this.gfx.setQuality(q); this.frames.slowFor = 0; }
  updateTouchVisibility() {
    const t = this.settings.touch;
    this.touch.setVisible(t === 'on' || (t === 'auto' && (isTouchDevice() || this.touchSeen)));
    document.body.classList.toggle('touch-ui', !this.touch.el.classList.contains('hidden'));
  }
  checkOrientation() {
    const portrait = window.innerHeight > window.innerWidth * 1.1 && (isTouchDevice() || this.touchSeen || window.innerWidth < 700);
    this.ui.e.rotate.classList.toggle('hidden', !portrait);
  }

  // ---------------------------------------------------------------- main loop
  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (!(dt > 0)) dt = 0;
    dt = Math.min(dt, 0.1);
    this.handleActions();
    if (this.state === 'playing') {
      this.acc += dt;
      let steps = 0;
      while (this.acc >= SIM_DT && steps < 6) { this.simStep(SIM_DT); this.acc -= SIM_DT; steps++; }
      if (steps === 6) this.acc = 0;
    }
    this.render(dt, this.state === 'playing' ? this.acc / SIM_DT : 1);
    this.measure(dt);
  }

  handleActions() {
    for (const a of this.input.takeActions()) {
      if (a === 'stats') { this.updateSetting('showStats', !this.settings.showStats); continue; }
      if (this.state === 'menu') { if (a === 'confirm') this.start(); continue; }
      if (this.state === 'map') { if (a === 'map' || a === 'pause') this.closeMap(); continue; }
      if (this.state === 'paused') { if (a === 'pause') this.resume(); continue; }
      if (this.state !== 'playing') continue;
      if (a === 'pause') this.pause();
      else if (a === 'map') this.openMap();
      else if (a === 'horn') { this.audio.play('horn', { maxPerSound: 2, minInterval: 0.12 }); this.log('horn'); }
      else if (a === 'interact') this.interact();
    }
  }

  interact() {
    const board = this.nearBoard();
    if (board) { this.ui.toast(ID.boardSoon, 'info', 2600); this.audio.play('open'); this.log('interact:board'); }
    else { this.ui.toast(pick(ID.interactNothing), '', 1200); this.audio.play('nope'); this.log('interact:none'); }
  }
  nearBoard() {
    const b = this.plan.props.find((p) => p.kind === 'board');
    return b && Math.hypot(b.x - this.bike.x, b.z - this.bike.z) < 5 ? b : null;
  }

  simStep(dt) {
    for (const k of INTERP) this.prev[k] = this.bike[k];
    this.prev.heading = this.bike.heading;
    const ev = stepBike(this.bike, this.input.state(), dt, this.world);
    for (const e of ev) this.onEvent(e);
  }

  onEvent(e) {
    const b = this.bike, at = { x: b.x, y: 0.8, z: b.z };
    this.log(e.type);
    switch (e.type) {
      case 'crash':
        this.audio.play(e.hard ? 'crashHard' : 'crash', { vol: Math.min(1.2, 0.45 + e.impact / 14), at });
        this.chase.addShake(Math.min(1.2, e.impact / 12));
        if (e.hard) this.ui.toast(pick(ID.crashLines), 'bad', 1200);
        break;
      case 'scrape': this.audio.play('scrape', { vol: 0.7, minInterval: 0.12, maxPerSound: 1 }); break;
      case 'bump':
        this.audio.play('bump', { vol: 0.5 + e.severity * 0.7 });
        this.chase.addShake(0.15 + e.severity * 0.4);
        if (e.severity > 0.75 && Math.random() < 0.6) this.ui.toast(pick(ID.bumpLines), '', 1200);
        break;
      case 'pothole': this.audio.play('pothole', { vol: 0.5 + e.severity * 0.6 }); this.chase.addShake(0.12 + e.severity * 0.3); break;
      case 'land': this.audio.play('land', { vol: Math.min(1, e.speed / 8) }); break;
      case 'curb': this.audio.play('curb', { minInterval: 0.2 }); this.chase.addShake(0.05); break;
      case 'boostStart': this.audio.play('boost'); break;
      case 'boostEmpty': this.audio.play('boostEmpty'); break;
      default: break;
    }
  }

  log(type) {
    this.counts[type] = (this.counts[type] || 0) + 1;
    this.events.push({ type, t: performance.now() });
    if (this.events.length > 200) this.events.splice(0, 100);
  }

  // ---------------------------------------------------------------- rendering
  render(dt, alpha) {
    const b = this.bike, p = this.prev, v = this.view;
    for (const k of INTERP) v[k] = lerp(p[k], b[k], alpha);
    v.heading = lerpAngle(p.heading, b.heading, alpha);
    v.speed = b.speed; v.boosting = b.boosting;
    const g = this.plan.groundAt(v.x, v.z) === G.SIDEWALK ? SIDEWALK_H : 0;
    v.gy = (v.gy || 0) + (g - (v.gy || 0)) * damp(20, dt);
    this.model.sync(v, v.gy);
    this.model.blob.visible = !this.gfx.renderer.shadowMap.enabled;

    if (this.state === 'menu') {
      // Attract mode: slow orbit around the courier at the hub.
      const t = performance.now() / 1000 * 0.12, cam = this.gfx.camera;
      cam.position.set(v.x + Math.cos(t) * 16, 7, v.z + Math.sin(t) * 16);
      cam.lookAt(v.x, 1.2, v.z);
      if (cam.fov !== 55) { cam.fov = 55; cam.updateProjectionMatrix(); }
    } else if (this.state === 'playing') {
      this.chase.update(v, dt);
    }
    this.gfx.follow(v.x, v.z);
    this.gfx.renderer.render(this.gfx.scene, this.gfx.camera);

    // Audio follows the camera (listener) and the bike (engine).
    const cam = this.gfx.camera, fx = Math.sin(this.chase.yaw), fz = Math.cos(this.chase.yaw);
    this.audio.setListener(cam.position.x, cam.position.y, cam.position.z, fx, fz);
    const driving = this.state === 'playing';
    if (this.engine) this.engine.update(b, driving);
    const areaKey = this.updateArea(dt);
    if (this.ambience) this.ambience.update(dt, areaKey, b, driving || this.state === 'menu');

    if (driving) {
      this.hudT = (this.hudT || 0) + dt;
      if (this.hudT > 0.08) { this.hudT = 0; this.ui.hud(b, this.plan.streetAt(b.x, b.z)); this.ui.prompt(this.nearBoard() ? (this.input.lastDevice === 'touch' ? 'AKSI: lihat papan order' : ID.boardPrompt) : null); }
    }
    if (this.state === 'map' && this.mapCtx) drawMapFrame(this.mapCtx, this.mapBase, this.plan, b);
  }

  updateArea(dt) {
    const info = this.world.areaAt(this.bike.x, this.bike.z) || AREA_INFO[0];
    const A = this.area;
    if (info.key !== A.pending) { A.pending = info.key; A.since = 0; }
    A.since += dt;
    if (this.state === 'playing' && A.pending !== A.key && A.since > 0.7) {
      A.key = A.pending;
      if (A.key !== 'road') { this.ui.areaBanner(info.name, pick(ID.areaLines[A.key] || [''])); this.audio.play('area'); this.log(`area:${A.key}`); }
    }
    return A.pending || 'hub';
  }

  measure(dt) {
    const f = this.frames;
    f.n++; f.acc += dt;
    if (f.acc >= 0.5) {
      f.fps = f.n / f.acc; f.ms = (f.acc / f.n) * 1000; f.n = 0; f.acc = 0;
      const info = this.gfx.renderer.info.render;
      if (this.settings.showStats) {
        this.ui.stats(`${f.fps.toFixed(0)} FPS · ${f.ms.toFixed(1)} ms · ${info.calls} draw · ${(info.triangles / 1000).toFixed(1)}k tri · ${this.gfx.quality} · x${this.gfx.renderer.getPixelRatio().toFixed(2)}`);
      }
      // Auto quality: step down if we stay slow while driving.
      if (this.settings.quality === 'auto' && this.state === 'playing') {
        f.slowFor = f.fps < 40 ? f.slowFor + 0.5 : 0;
        if (f.slowFor >= 4) {
          const next = { high: 'medium', medium: 'low' }[this.gfx.quality];
          if (next) { this.setQuality(next); this.ui.toast(`Grafis diturunkan ke "${ID.qualityOpts[next]}" biar lancar`, 'info', 2200); this.log(`quality:${next}`); }
        }
      }
    }
  }
}
