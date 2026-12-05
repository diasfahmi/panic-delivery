// DOM interface: screens (start / pause / settings / map / board / dialog / result), HUD,
// toasts, stats overlay. Text set with textContent (never innerHTML with game data).
import { ID } from '../core/i18n.js';
import { PACKAGE_TYPES, CARGO_SLOTS } from '../delivery/packages.js';
import { PERSONALITIES, rupiah } from '../delivery/dialogue.js';

const $ = (id) => document.getElementById(id);
const fill = (str, vars) => str.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m));
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
export const clock = (sec) => { const s = Math.max(0, Math.ceil(Math.abs(sec))); return `${sec < 0 ? '-' : ''}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const SCREENS = ['start', 'pause', 'settings', 'map', 'board', 'dialog', 'result'];

export class UI {
  constructor(game) {
    this.game = game;
    this.screen = 'start';
    this.toastT = 0;
    this.areaT = 0;
    this.e = {
      hud: $('hud'), kmh: $('hud-kmh'), boost: $('hud-boost'), area: $('hud-area'), street: $('hud-street'), prompt: $('hud-prompt'),
      toast: $('hud-toast'), stats: $('stats'), rotate: $('rotate-hint'), mapCanvas: $('map-canvas'), loading: $('loading'),
      money: $('hud-money'), rating: $('hud-rating'), objective: $('hud-objective'), tracker: $('hud-tracker'), minimap: $('hud-minimap'),
    };
    this.buildStatic();
  }

  buildStatic() {
    const g = this.game;
    $('tagline').textContent = ID.tagline;
    $('proto-note').textContent = ID.prototype;
    $('btn-start').textContent = ID.start;
    $('help-keys').innerHTML = [...ID.helpKeys, ...ID.helpKeysExtra].map(([k, v]) => `<div><kbd>${k}</kbd><span>${v}</span></div>`).join('');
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
    $('board-title').textContent = ID.board.title;
    $('btn-board-close').textContent = ID.board.close;
    $('btn-dlg-cancel').textContent = ID.dialog.cancel;
    $('btn-res-continue').textContent = ID.result.next;
    click('btn-board-close', () => g.closeBoard());
    click('btn-dlg-cancel', () => g.cancelDialog());
    click('btn-res-continue', () => g.closeResult());
    // Tap the tracker to switch which package the arrow points at.
    this.e.tracker.addEventListener('pointerdown', (ev) => { ev.preventDefault(); g.input.fire('track'); });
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
    for (const id of SCREENS) $(`scr-${id}`).classList.toggle('hidden', id !== name);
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

  // ---------------------------------------------------------------- delivery HUD
  wallet(profile, avg) {
    const m = rupiah(profile.money);
    if (this._money !== m) { this.e.money.textContent = m; this._money = m; }
    const r = profile.ratingN ? `★ ${avg.toFixed(1)}` : '';
    if (this._rating !== r) { this.e.rating.textContent = r; this._rating = r; }
  }

  /** Objective line + one row per accepted job (type, address, timer, condition). */
  tracker(jobs, target) {
    let obj;
    if (target.kind === 'board') obj = ID.objective.board;
    else if (target.kind === 'pickup') obj = ID.objective.pickup;
    else obj = fill(ID.objective.drop, { title: target.job.address.title });
    if (this._obj !== obj) { this.e.objective.textContent = obj; this._obj = obj; this.e.objective.dataset.kind = target.kind; }
    const list = this.e.tracker, active = jobs.active, tracked = jobs.trackedJob();
    const sig = active.map((j) => `${j.id}:${j.state}`).join(',') + `|${tracked ? tracked.id : 0}`;
    if (this._trackSig !== sig) {
      this._trackSig = sig;
      list.textContent = '';
      for (const j of active) {
        const P = PACKAGE_TYPES[j.type];
        const li = el('li', `job ${j.state}${j === tracked ? ' tracked' : ''}`);
        li.dataset.id = j.id;
        const badge = el('span', 'badge', P.short); badge.style.background = P.color;
        li.append(badge, el('span', 'addr', j.state === 'pickup' ? ID.objective.pickup.split(',')[0] : j.address.title), el('span', 'time'), el('span', 'cond'));
        li.lastChild.append(el('i'));
        list.append(li);
      }
    }
    for (const li of list.children) {
      const j = active.find((x) => x.id === +li.dataset.id);
      if (!j) continue;
      const time = li.querySelector('.time'), bar = li.querySelector('.cond i');
      const txt = j.state === 'pickup' ? clock(j.timeLimit) : clock(j.remaining);
      if (time.textContent !== txt) time.textContent = txt;
      time.classList.toggle('low', j.state === 'carrying' && j.remaining < 15);
      time.classList.toggle('late', j.state === 'carrying' && j.remaining < 0);
      bar.style.width = `${Math.round(j.condition)}%`;
      bar.className = j.condition < 25 ? 'bad' : j.condition < 60 ? 'warn' : '';
    }
  }

  // ---------------------------------------------------------------- order board
  board(jobs, onAccept) {
    $('board-sub').textContent = fill(ID.board.sub, { used: jobs.usedSlots(), max: CARGO_SLOTS });
    const box = $('board-cards');
    box.textContent = '';
    jobs.offers.forEach((o, i) => {
      const P = PACKAGE_TYPES[o.type], ok = jobs.canAccept(o);
      const card = el('div', `card${ok ? '' : ' disabled'}`);
      card.dataset.id = o.id;
      const head = el('div', 'card-head');
      const badge = el('span', 'badge', P.name); badge.style.background = P.color;
      head.append(badge, el('span', 'slots', fill(ID.board.slots, { n: P.slots })));
      const title = el('div', 'card-title', o.address.title);
      const sub = el('div', 'card-sub', `${o.address.areaName} · ${o.address.detail}`);
      const facts = el('div', 'facts');
      const fact = (k, v) => { const f = el('span'); f.append(el('small', '', k), el('b', '', v)); facts.append(f); };
      fact(ID.board.pay, rupiah(o.pay)); fact(ID.board.time, clock(o.timeLimit)); fact(ID.board.dist, `${o.dist} m`);
      if (o.cod) fact(ID.board.cod, rupiah(o.cod.price));
      const who = el('div', 'card-who', `${ID.board.customer}: ${o.customer.name}`);
      const desc = el('div', 'card-desc', P.desc);
      const btn = el('button', 'big-btn small-big accept', ok ? `${ID.board.accept} (${i + 1})` : ID.board.full);
      btn.type = 'button'; btn.disabled = !ok;
      btn.addEventListener('click', (ev) => { ev.currentTarget.blur(); onAccept(o.id); });
      card.append(head, title, sub, facts, who, desc, btn);
      box.append(card);
    });
  }

  // ---------------------------------------------------------------- customer dialogue
  dialog(job, d, onChoose) {
    // The customer, or (for some twists) the empty house / the neighbour.
    $('dlg-name').textContent = d.speaker ? fill(ID.dialogWho[d.speaker], { name: job.customer.name }) : job.customer.name;
    $('dlg-mood').textContent = d.speaker ? '' : PERSONALITIES[job.personality].label;
    $('dlg-line').textContent = d.line;
    const box = $('dlg-choices');
    box.textContent = '';
    d.choices.forEach((c, i) => {
      const b = el('button', 'choice', `${i + 1}. ${c.text}`);
      b.type = 'button'; b.dataset.key = c.key;
      b.addEventListener('click', (ev) => { ev.currentTarget.blur(); onChoose(c.key); });
      box.append(b);
    });
  }

  result(res, profile, avg) {
    $('res-title').textContent = res.ok ? ID.result.ok : ID.result.refused;
    $('res-title').className = res.ok ? 'ok' : 'bad';
    $('res-stars').textContent = '★★★★★'.slice(0, res.rating) + '☆☆☆☆☆'.slice(0, 5 - res.rating);
    $('res-stars').setAttribute('aria-label', `${res.rating} dari 5 bintang`);
    $('res-reply').textContent = `${res.job.customer.name}: “${res.reply}”`;
    const t = $('res-lines');
    t.textContent = '';
    for (const l of res.lines) {
      const tr = el('tr', l.note ? 'note' : l.amount < 0 ? 'minus' : '');
      tr.append(el('td', '', l.label), el('td', 'num', l.note ? '' : `${l.amount > 0 ? '+' : ''}${rupiah(l.amount)}`));
      t.append(tr);
    }
    const tot = el('tr', 'total');
    tot.append(el('td', '', ID.result.total), el('td', 'num', rupiah(res.total)));
    t.append(tot);
    $('res-wallet').textContent = fill(ID.result.wallet, { money: rupiah(profile.money), rating: avg.toFixed(1) });
  }

  stats(text) { this.e.stats.textContent = text; }
  showStats(v) { this.e.stats.classList.toggle('hidden', !v); }
}
