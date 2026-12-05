// Game orchestrator: owns the world, the player's bike, camera, audio and UI state.
// Simulation runs at a fixed 60 Hz (deterministic); rendering interpolates between steps.
import { buildCity, AREA_INFO } from './world/cityPlan.js';
import { createWorld } from './world/world.js';
import { createBike, stepBike, BIKE_TUNE } from './vehicle/motorbike.js';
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
import { drawCityMap, drawMapFrame, drawMinimap } from './ui/mapView.js';
import { G } from './world/cityPlan.js';
import { buildAddresses } from './world/addresses.js';
import { JobSystem } from './delivery/jobs.js';
import { PACKAGE_TYPES, cargoTune } from './delivery/packages.js';
import { loadProfile, saveProfile, recordResult, avgRating } from './core/profile.js';
import { createMarkers } from './render/markers.js';
import { Traffic } from './npc/traffic.js';
import { Pedestrians, PED_TUNE } from './npc/pedestrians.js';
import { COMPANIES, say } from './npc/npcLines.js';
import { createNpcRenderer } from './render/npcRender.js';
import { createBubbles } from './ui/bubbles.js';
import { rupiah } from './delivery/dialogue.js';

const SIM_DT = 1 / 60;
const INTERP = ['x', 'z', 'y', 'lean', 'pitch', 'steer', 'wheelAngle'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const fill = (str, vars) => str.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m));
const SHIRTS = [0xff8fa3, 0x8ecae6, 0xffd166, 0x95d5b2, 0xcdb4db, 0xf4a261, 0xbde0fe, 0xe9edc9];
const hashStr = (s) => { let h = 7; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
const BIKE_EVENTS_THAT_DAMAGE = new Set(['crash', 'bump', 'pothole', 'land']);
const COMPANY = Object.fromEntries(COMPANIES.map((c) => [c.key, c]));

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
    this.addresses = buildAddresses(this.plan, this.world.collision);
    this.newJobs((Math.random() * 1e9) >>> 0);
    this.profile = loadProfile();
    this.markers = createMarkers(this.gfx.scene);
    // The living city: traffic, rival couriers, pedestrians (seeded: the same town every visit).
    this.traffic = new Traffic({ plan: this.plan, world: this.world, seed: 7, addresses: this.addresses, avoid: this.plan.spawn });
    this.peds = new Pedestrians({ plan: this.plan, world: this.world, seed: 7, addresses: this.addresses, avoid: this.plan.spawn });
    this.npcRender = createNpcRenderer(this.gfx.scene, this.traffic, this.peds);
    this.bubbles = createBubbles(document.getElementById('app'));
    this.chase.shakeScale = this.settings.shake;
    this.setQuality(startQuality);
    this.ui = new UI(this);
    this.touch = createTouchControls(document.getElementById('app'), this.input, this.audio);
    this.updateTouchVisibility();
    window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && !this.touchSeen) { this.touchSeen = true; this.updateTouchVisibility(); } }, { capture: true });
    this.mapBase = drawCityMap(this.plan, 640);
    this.minimapCtx = this.ui.e.minimap.getContext('2d');
    this.audio.whenReady((a) => {
      this.engine = new EngineSound(a);
      this.ambience = new Ambience(a);
      this.music = new Music(a);
      this.music.play(this.state === 'playing' ? this.musicContext() : 'menu');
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
    this.music && this.music.play(this.musicContext());
    this.area.key = null;
    this.audio.play('open');
  }
  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused'; this.ui.show('pause'); this.audio.play('close');
    this.music && this.music.play('menu');
  }
  resume() {
    if (!['paused', 'map', 'board', 'dialog', 'result'].includes(this.state)) return;
    this.state = 'playing'; this.ui.show('none'); this.input.clear(); this.last = performance.now(); this.acc = 0;
    this.music && this.music.play(this.musicContext());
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
    this.updateCargo();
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
    if (this.state === 'menu') this.npcStep(dt, null); // attract mode: the town keeps moving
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
      if (this.state === 'board') {
        if (a === 'pause' || a === 'interact') this.closeBoard();
        else if (a.startsWith('choice')) { const o = this.jobs.offers[+a.slice(6) - 1]; if (o) this.acceptJob(o.id); }
        continue;
      }
      if (this.state === 'dialog') {
        if (a === 'pause') this.cancelDialog();
        else if (a.startsWith('choice')) { const c = this.dialog && this.dialog.choices[+a.slice(6) - 1]; if (c) this.chooseReply(c.key); }
        continue;
      }
      if (this.state === 'result') { if (a === 'confirm' || a === 'interact' || a === 'pause') this.closeResult(); continue; }
      if (this.state !== 'playing') continue;
      if (a === 'pause') this.pause();
      else if (a === 'map') this.openMap();
      else if (a === 'horn') { this.audio.play('horn', { maxPerSound: 2, minInterval: 0.12 }); this.log('horn'); }
      else if (a === 'interact') this.interact();
      else if (a === 'track') this.cycleTarget();
    }
  }

  // ---------------------------------------------------------------- deliveries
  newJobs(seed) {
    this.jobs = new JobSystem({ addresses: this.addresses, pickup: this.plan.pickup, board: this.plan.board, seed });
    this.updateCargo();
  }

  /** E / AKSI: pick up at the counter, open the board, or hand over at the door (in that order). */
  interact() {
    const b = this.bike, J = this.jobs;
    const atPickup = J.nearPickup(b.x, b.z), atBoard = J.nearBoard(b.x, b.z), dest = J.destinationAt(b.x, b.z);
    if ((atPickup && J.waitingPickup().length) || dest) {
      if (b.speed > 5) { this.ui.toast(ID.toast.slowDown, 'bad', 1200); this.sfx('nope'); this.log('interact:tooFast'); return; }
      if (atPickup && J.waitingPickup().length) this.pickUp(); else this.openDialog(dest);
    } else if (atBoard) this.openBoard();
    else if (atPickup) { this.ui.toast(ID.toast.noJobs, 'info', 2200); this.sfx('nope'); this.log('interact:emptyCounter'); }
    else { this.ui.toast(pick(ID.interactNothing), '', 1200); this.sfx('nope'); this.log('interact:none'); }
  }

  /** What E would do right here (for the on-screen prompt), or null. */
  promptText() {
    const b = this.bike, J = this.jobs, P = ID.prompt;
    let what = null;
    const dest = J.destinationAt(b.x, b.z);
    if (J.nearPickup(b.x, b.z) && J.waitingPickup().length) what = P.pickup;
    else if (dest) what = fill(P.drop, { name: dest.customer.name });
    else if (J.nearBoard(b.x, b.z)) what = P.board;
    if (!what) return null;
    // Touch wording when the on-screen buttons are showing and no keyboard has been used (or touch was used last).
    const touchUI = !this.touch.el.classList.contains('hidden');
    const touchWords = touchUI && (this.input.lastDevice === 'touch' || !this.input.keySeen);
    return `${touchWords ? P.touch : P.key}: ${what}`;
  }

  openBoard() {
    this.state = 'board'; this.input.clear();
    this.renderBoard();
    this.ui.show('board'); this.sfx('open'); this.log('board:open');
  }
  renderBoard() { this.ui.board(this.jobs, (id) => this.acceptJob(id)); }
  closeBoard() {
    if (this.state !== 'board') return;
    this.sfx('close');
    this.resume();
    if (this.jobs.waitingPickup().length) this.ui.toast(ID.toast.accepted, 'info', 2400);
  }
  acceptJob(id) {
    const job = this.jobs.accept(id);
    if (!job) { this.ui.toast(ID.toast.full, 'bad', 1200); this.sfx('nope'); this.log('accept:refused'); return null; }
    this.sfx('jobAccept'); this.log(`accept:${job.type}`);
    if (this.state === 'board') this.renderBoard();
    return job;
  }

  pickUp() {
    const got = this.jobs.pickUp();
    got.forEach((j, i) => setTimeout(() => this.sfx(`pkg_${j.type}`), i * 260));
    for (const j of got) this.log(`pickup:${j.type}`);
    this.updateCargo();
    this.ui.toast(fill(ID.toast.picked, { n: got.length }), '', 1600);
    this.music && this.music.play(this.musicContext());
    return got;
  }

  /** Bike handling and the visible stack follow what is on board. */
  updateCargo() {
    const carrying = this.jobs ? this.jobs.carrying() : [];
    this.bike.tune = cargoTune(BIKE_TUNE, carrying.map((j) => j.type));
    if (this.model) this.model.setCargo(carrying.map((j) => ({ type: j.type, hex: PACKAGE_TYPES[j.type].hex })));
  }

  cycleTarget() {
    const j = this.jobs.trackNext(1);
    if (j) { this.ui.toast(fill(ID.toast.target, { title: j.address.title }), 'info', 1400); this.sfx('click'); this.log('track'); }
  }

  openDialog(job) {
    this.state = 'dialog'; this.input.clear();
    this.dialogJob = job;
    this.dialog = this.jobs.talk(job);
    this.ui.dialog(job, this.dialog, (key) => this.chooseReply(key));
    this.ui.show('dialog'); this.sfx('hmm'); this.log('dialog:open');
  }
  cancelDialog() { if (this.state === 'dialog') { this.dialogJob = null; this.sfx('close'); this.resume(); } }
  chooseReply(key) {
    if (this.state !== 'dialog' || !this.dialogJob) return null;
    const job = this.dialogJob;
    if (key === 'phone') this.sfx('phoneRing');
    const r = this.jobs.answer(job, key);
    if (r.dialogue) { // the conversation goes on (twist -> handoff)
      this.dialog = r.dialogue;
      this.ui.dialog(job, this.dialog, (k) => this.chooseReply(k));
      this.sfx('hmm'); this.log(`dialog:${r.dialogue.stage}`);
      return r;
    }
    if (r.reroute) { // drive to another address (neighbour / the right house)
      this.dialogJob = null;
      this.sfx('jobAccept'); this.log('reroute');
      this.resume();
      this.ui.toast(r.reroute.line, 'info', 3600);
      return r;
    }
    const res = r.result;
    this.dialogJob = null;
    recordResult(this.profile, res);
    saveProfile(this.profile);
    this.lastResult = res;
    this.updateCargo();
    this.sfx(`pkg_${res.job.type}`);
    if (res.ok) { if (res.job.cod) setTimeout(() => this.sfx('pkg_cod'), 200); setTimeout(() => this.sfx(res.rating >= 3 ? 'deliverOk' : 'deliverBad'), 380); }
    else setTimeout(() => this.sfx('deliverBad'), 250);
    this.log(`deliver:${res.ok ? 'ok' : 'refused'}`);
    this.state = 'result';
    this.ui.result(res, this.profile, avgRating(this.profile));
    this.ui.show('result');
    return res;
  }
  closeResult() { if (this.state === 'result') { this.sfx('close'); this.resume(); } }

  onJobEvent(e) {
    this.log(e.type === 'damage' ? `damage:${e.job.type}` : e.type);
    switch (e.type) {
      case 'damage':
        if (e.job.type === 'fragile' || e.job.type === 'special') this.sfx('glassCrack', { vol: Math.min(1.2, 0.4 + e.amount / 20) });
        else this.sfx('pkgDamage', { vol: Math.min(1.2, 0.4 + e.amount / 20) });
        if (e.amount >= 6) this.ui.toast(`${pick(ID.damageLines[e.job.type === 'fragile' ? 'fragile' : 'default'])} ${Math.round(e.job.condition)}%`, 'bad', 1300);
        break;
      case 'broken': this.sfx('pkgBroken'); this.ui.toast(ID.toast.broken, 'bad', 1800); break;
      case 'timeLow': this.sfx('timeLow'); this.ui.toast(ID.toast.timeLow, 'bad', 1800); break;
      case 'late': this.sfx('timeLow', { pitch: 0.8 }); this.ui.toast(ID.toast.late, 'bad', 2200); break;
      case 'call': // the customer rings (impatient, or with a new address)
        this.sfx('phoneRing');
        this.log(`call:${e.kind}`);
        this.ui.toast(fill(ID.toast.call, { name: e.job.customer.name, line: e.line }), 'info', 4200);
        if (e.kind === 'moved') setTimeout(() => this.ui.toast(fill(ID.toast.moved, { title: e.job.address.title, sec: e.extra }), 'info', 3200), 4300);
        break;
      default: break;
    }
  }

  musicContext() {
    const c = this.jobs ? this.jobs.carrying() : [];
    if (c.some((j) => j.remaining > 0 && j.remaining < 20)) return 'hurry';
    return c.length || (this.jobs && this.jobs.waitingPickup().length) ? 'job' : 'roam';
  }

  /** Play a sound through the audio manager and count it (tests check sounds by name). */
  sfx(name, opts) { const ok = this.audio.play(name, opts); if (ok) this.log(`sfx:${name}`); return ok; }

  /** One fixed simulation step. Returns the event types (bike + delivery) for tests. */
  simStep(dt, input = this.input.state()) {
    for (const k of INTERP) this.prev[k] = this.bike[k];
    this.prev.heading = this.bike.heading;
    const ev = stepBike(this.bike, input, dt, this.world);
    const types = [];
    for (const e of ev) {
      this.onEvent(e); types.push(e.type);
      if (BIKE_EVENTS_THAT_DAMAGE.has(e.type)) for (const d of this.jobs.hit(e)) { this.onJobEvent(d); types.push(d.type); }
    }
    for (const e of this.jobs.update(dt)) { this.onJobEvent(e); types.push(e.type); }
    for (const t of this.npcStep(dt, this.bike)) types.push(t);
    return types;
  }

  /** Advance traffic and pedestrians (bike = null in the menu). Returns event names for tests. */
  npcStep(dt, bike) {
    const out = [];
    for (const e of this.traffic.update(dt, bike, this.peds.peds)) { this.onNpcEvent(e, 'car'); out.push(`npc:${e.type}`); }
    for (const e of this.peds.update(dt, bike)) { this.onNpcEvent(e, 'ped'); out.push(`ped:${e.type}`); }
    return out;
  }

  onNpcEvent(e, src) {
    const who = e.v || e.ped, at = { x: who.x, y: 1, z: who.z };
    const playing = this.state === 'playing';
    const bubble = (text, cls) => this.bubbles.say(who, text, { h: e.v ? (e.v.kind === 'car' ? 2.3 : 2.4) : (who.kid ? 1.6 : 2.25), cls,
      color: e.v && e.v.company ? COMPANY[e.v.company].css : undefined });
    if (!playing) { if (e.type === 'line' && e.text) bubble(e.text, 'rival'); return; } // menu: chatter only
    this.log(`${src === 'car' ? 'npc' : 'ped'}:${e.type}`);
    switch (src === 'car' ? e.type : `ped:${e.type}`) {
      case 'honk': this.sfx(e.v.kind === 'car' ? 'carHorn' : 'motoHorn', { at, maxPerSound: 2, minInterval: 0.3 }); break;
      case 'line': bubble(e.text, e.v.kind === 'rival' ? 'rival' : ''); break;
      case 'overtake': bubble(e.text, 'rival'); this.sfx('motoHorn', { at, vol: 0.8 }); break;
      case 'brakePed': bubble(say('brakePed'), ''); break;
      case 'passBy': this.sfx('npcPass', { at, vol: Math.min(1, e.relSpeed / 16), pitch: e.v.kind === 'car' ? 0.8 : 1.1, maxPerSound: 2 }); break;
      case 'nearMiss':
        this.sfx('npcPass', { at, vol: 1, maxPerSound: 2 }); this.sfx('nearMiss', { minInterval: 1 });
        this.ui.toast(pick(ID.nearMissLines), '', 1000);
        break;
      case 'hit': { // the player rode into a vehicle: same as hitting a wall, plus an angry driver
        const crash = { type: 'crash', impact: e.impact, hard: e.hard };
        this.onEvent(crash);
        for (const d of this.jobs.hit(crash)) this.onJobEvent(d);
        bubble(e.text, 'angry');
        if (e.impact > 4) this.sfx(e.v.kind === 'car' ? 'carHorn' : 'motoHorn', { at, minInterval: 0.5 });
        break;
      }
      case 'ped:dodge': this.sfx('yelp', { at, maxPerSound: 2, minInterval: 0.2 }); if (e.text) bubble(e.text, ''); break;
      case 'ped:hit': {
        this.sfx('pedOof', { at });
        this.chase.addShake(0.4);
        bubble(e.text, 'angry');
        const fine = Math.min(PED_TUNE.fine, this.profile.money);
        this.profile.money -= fine; saveProfile(this.profile);
        this.ui.toast(fine > 0 ? fill(ID.toast.fine, { money: rupiah(fine) }) : ID.toast.fineBroke, 'bad', 2200);
        for (const d of this.jobs.hit({ type: 'crash', impact: e.speed * 0.5, hard: false })) this.onJobEvent(d);
        break;
      }
      case 'ped:getUp': case 'ped:greet': bubble(e.text, ''); break;
      default: break;
    }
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
    // Markers: beacon + arrow on the current target, the customer at the tracked door.
    const target = this.jobs.target();
    const showMarks = this.state !== 'menu';
    let cust = null;
    const dj = this.dialogJob || (target.kind === 'drop' ? target.job : null);
    const nobodyHome = dj && dj.twist === 'absent' && !dj.twistDone; // until they answer the phone
    if (dj && !nobodyHome && Math.hypot(dj.address.door.x - v.x, dj.address.door.z - v.z) < 45) {
      const who = dj.neighbour ? dj.address.id : dj.customer.name; // the neighbour is someone else
      cust = { x: dj.address.door.x, z: dj.address.door.z, key: `${dj.id}:${who}`, tint: SHIRTS[hashStr(who) % SHIRTS.length] };
    }
    const tcol = target.kind === 'drop' ? PACKAGE_TYPES[target.job.type].hex : undefined;
    this.markers.update(dt, showMarks ? { ...target, color: tcol } : null, v, showMarks ? cust : null, v.gy);
    this.npcRender.update(dt, this.state === 'playing' ? alpha : 1);
    this.gfx.follow(v.x, v.z);
    this.gfx.renderer.render(this.gfx.scene, this.gfx.camera);
    this.bubbles.layer.classList.toggle('hidden', this.state !== 'playing' && this.state !== 'menu');
    this.bubbles.update(dt, this.gfx.camera, this.canvas.clientWidth, this.canvas.clientHeight);

    // Audio follows the camera (listener) and the bike (engine).
    const cam = this.gfx.camera, fx = Math.sin(this.chase.yaw), fz = Math.cos(this.chase.yaw);
    this.audio.setListener(cam.position.x, cam.position.y, cam.position.z, fx, fz);
    const driving = this.state === 'playing';
    this.input.captureTab = driving;
    if (this.engine) this.engine.update(b, driving);
    const areaKey = this.updateArea(dt);
    if (this.ambience) this.ambience.update(dt, areaKey, b, driving || this.state === 'menu');

    if (driving) {
      this.hudT = (this.hudT || 0) + dt;
      if (this.hudT > 0.08) {
        this.hudT = 0;
        this.ui.hud(b, this.plan.streetAt(b.x, b.z));
        this.ui.prompt(this.promptText());
        this.ui.tracker(this.jobs, target);
        this.ui.wallet(this.profile, avgRating(this.profile));
        drawMinimap(this.minimapCtx, this.mapBase, this.plan, v, this.mapMarks());
        if (this.music) this.music.play(this.musicContext());
      }
    }
    if (this.state === 'map' && this.mapCtx) drawMapFrame(this.mapCtx, this.mapBase, this.plan, b, this.mapMarks());
  }

  /** Pins for the minimap and the city map. */
  mapMarks() {
    const J = this.jobs, marks = [], tracked = J.trackedJob();
    if (J.waitingPickup().length) marks.push({ x: J.pickup.x, z: J.pickup.z, color: '#ffbe0b', label: 'P', tracked: true });
    if (!J.active.length) marks.push({ x: J.board.x, z: J.board.z, color: '#06d6a0', label: 'O', tracked: true });
    J.carrying().forEach((j, i) => marks.push({ x: j.address.stand.x, z: j.address.stand.z, color: PACKAGE_TYPES[j.type].color, label: String(i + 1), tracked: j === tracked && !J.waitingPickup().length }));
    return marks;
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
