// DOM interface: screens (start / pause / settings / map), HUD, toasts, stats overlay.
import { ID } from '../core/i18n.js';

const $ = (id) => document.getElementById(id);

export class UI {
  constructor(game) {
    this.game = game;
    this.screen = 'start';
    this.toastT = 0;
    this.areaT = 0;
    this.e = {
      hud: $('hud'), kmh: $('hud-kmh'), boost: $('hud-boost'), area: $('hud-area'), street: $('hud-street'), prompt: $('hud-prompt'),
      toast: $('hud-toast'), stats: $('stats'), rotate: $('rotate-hint'), mapCanvas: $('map-canvas'), loading: $('loading'),
    };
    this.buildStatic();
  }

  buildStatic() {
    const g = this.game;
    $('tagline').textContent = ID.tagline;
    $('proto-note').textContent = ID.prototype;
    $('btn-start').textContent = ID.start;
    $('help-keys').innerHTML = ID.helpKeys.map(([k, v]) => `<div><kbd>${k}</kbd><span>${v}</span></div>`).join('');
    $('help-touch').textContent = ID.helpTouch;
    $('link-classic').textContent = ID.classic;
    $('pause-title').textContent = ID.pauseTitle;
    $('pause-sub').textContent = ID.pauseSub;
    $('btn-resume').textContent = ID.resume;
    $('btn-hub').textContent = ID.backToHub;
    $('btn-menu').textContent = ID.mainMenu;
    document.querySelectorAll('.btn-settings').forEach((b) => { b.textContent = ID.settings; b.addEventListener('click', () => g.openSettings()); });
    $('map-title').textContent = ID.mapTitle;
    $('btn-map-close').textContent = ID.mapClose;
    this.e.rotate.textContent = ID.rotate;

    const click = (id, fn) => $(id).addEventListener('click', (ev) => { ev.currentTarget.blur(); g.audio.unlock(); g.audio.play('click'); fn(); });
    click('btn-start', () => g.start());
    click('btn-resume', () => g.resume());
    click('btn-hub', () => { g.respawn(); g.resume(); });
    click('btn-menu', () => g.toMenu());
    click('btn-map-close', () => g.closeMap());
    click('btn-settings-back', () => g.closeSettings());
    // Unlock audio on the very first interaction anywhere (browser autoplay rules).
    const unlock = () => g.audio.unlock();
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
    this.buildSettings();
  }

  buildSettings() {
    const g = this.game, s = g.settings, box = $('settings-form');
    const slider = (key, label) => `<label class="row"><span>${label}</span><input type="range" min="0" max="100" step="5" data-vol="${key}" value="${Math.round(s[key] * 100)}"><output>${Math.round(s[key] * 100)}</output></label>`;
    const select = (key, label, opts) => `<label class="row"><span>${label}</span><select data-key="${key}">${Object.entries(opts).map(([v, t]) => `<option value="${v}" ${s[key] === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
    box.innerHTML = [
      `<h3>Audio</h3>`,
      slider('master', ID.vol.master), slider('music', ID.vol.music), slider('sfx', ID.vol.sfx), slider('env', ID.vol.env),
      `<label class="row check"><span>${ID.mute}</span><input type="checkbox" data-key="muted" ${s.muted ? 'checked' : ''}></label>`,
      `<h3>Tampilan</h3>`,
      select('quality', ID.quality, ID.qualityOpts),
      select('touch', ID.touch, ID.touchOpts),
      `<label class="row"><span>${ID.shake}</span><input type="range" min="0" max="150" step="10" data-num="shake" value="${Math.round(s.shake * 100)}"><output>${Math.round(s.shake * 100)}</output></label>`,
      `<label class="row check"><span>${ID.stats}</span><input type="checkbox" data-key="showStats" ${s.showStats ? 'checked' : ''}></label>`,
    ].join('');
    $('settings-title').textContent = ID.settings;
    $('btn-settings-back').textContent = ID.back;
    box.querySelectorAll('input[type=range]').forEach((inp) => inp.addEventListener('input', () => {
      inp.nextElementSibling.textContent = inp.value;
      const key = inp.dataset.vol || inp.dataset.num;
      g.updateSetting(key, Number(inp.value) / 100);
    }));
    box.querySelectorAll('input[type=checkbox]').forEach((inp) => inp.addEventListener('change', () => g.updateSetting(inp.dataset.key, inp.checked)));
    box.querySelectorAll('select').forEach((sel) => sel.addEventListener('change', () => g.updateSetting(sel.dataset.key, sel.value)));
  }

  show(name) {
    this.screen = name;
    for (const id of ['start', 'pause', 'settings', 'map']) $(`scr-${id}`).classList.toggle('hidden', id !== name);
    this.e.hud.classList.toggle('hidden', !(name === 'none'));
    document.body.classList.toggle('playing', name === 'none');
  }

  toast(text, kind = '', ms = 1600) {
    const t = this.e.toast;
    t.textContent = text; t.className = `show ${kind}`;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { t.className = ''; }, ms);
  }

  areaBanner(name, line) {
    const a = this.e.area;
    a.innerHTML = `<b></b><span></span>`;
    a.querySelector('b').textContent = name; a.querySelector('span').textContent = line;
    a.className = 'show';
    clearTimeout(this.areaTimer);
    this.areaTimer = setTimeout(() => { a.className = ''; }, 3200);
  }

  prompt(text) {
    const p = this.e.prompt;
    if (!text) { p.classList.add('hidden'); return; }
    p.textContent = text; p.classList.remove('hidden');
  }

  hud(bike, street) {
    const kmh = Math.round(Math.abs(bike.forward) * 3.6);
    if (this._kmh !== kmh) { this.e.kmh.textContent = kmh; this._kmh = kmh; }
    this.e.boost.style.width = `${Math.round(bike.boost * 100)}%`;
    this.e.boost.parentElement.classList.toggle('on', bike.boosting);
    this.e.boost.parentElement.classList.toggle('low', bike.boost < 0.2);
    if (this._street !== street) { this.e.street.textContent = street || ''; this._street = street; }
  }

  stats(text) { this.e.stats.textContent = text; }
  showStats(v) { this.e.stats.classList.toggle('hidden', !v); }
}
