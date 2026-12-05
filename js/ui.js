// DOM overlays: HUD, start / pause / results screens.
(function (PD) {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const UI = {
    init(game) {
      this.game = game;
      this.el = {
        hud: $('hud'), score: $('hud-score'), streak: $('hud-streak'), timer: $('hud-timer'), timerCard: $('hud-timer-card'),
        goal: $('hud-goal'), pips: $('hud-pips'), pkgs: $('hud-packages'), ticker: $('hud-ticker'), hint: $('hud-hint'),
        start: $('screen-start'), pause: $('screen-pause'), results: $('screen-results'), banner: $('end-banner'),
        mute: $('btn-mute'),
        combo: $('hud-combo'), comboMult: $('hud-combo-mult'), comboN: $('hud-combo-n'), comboBar: $('hud-combo-bar'),
        event: $('hud-event'), eventTag: $('hud-event-tag'), eventTitle: $('hud-event-title'), eventBar: $('hud-event-bar'),
        dash: $('hud-dash'), dashFill: $('hud-dash-fill'), dashLabel: $('hud-dash-label'),
      };
      $('btn-start').addEventListener('click', () => { PD.Sfx.click(); game.start(); });
      $('btn-restart').addEventListener('click', () => { PD.Sfx.click(); game.start(); });
      $('btn-resume').addEventListener('click', () => game.togglePause());
      $('btn-pause-restart').addEventListener('click', () => game.start());
      this.el.mute.addEventListener('click', () => this.setMuted(PD.Sfx.toggleMute()));
      $('start-best').textContent = game.best ? `Best score: ${game.best}` : '';
      this.el.pops = $('hud-pops');
      const shakeBtns = document.querySelectorAll('.setting-shake');
      const syncShake = () => shakeBtns.forEach((b) => { b.textContent = PD.Settings.shakeLabel(); });
      shakeBtns.forEach((b) => b.addEventListener('click', () => {
        PD.Settings.cycleShake(); syncShake(); PD.Sfx.click();
        game.fx.shake(10); // preview the new strength
        b.blur();
      }));
      syncShake();
      return this;
    },

    reset() {
      this.lastPkgSig = ''; this.lastScore = -1; this.lastTime = -1; this.lastGoal = -1; this.lastCombo = -1; this.lastDashReady = null;
      this.el.pips.innerHTML = Array.from({ length: PD.LEVEL.goal }, () => '<i></i>').join('');
      this.el.ticker.classList.remove('show');
      this.eventBanner(null);
    },

    show(state) {
      const e = this.el;
      e.start.classList.toggle('hidden', state !== 'start');
      e.pause.classList.toggle('hidden', state !== 'paused');
      e.results.classList.toggle('hidden', state !== 'results');
      e.hud.classList.toggle('hidden', !['playing', 'paused', 'ending'].includes(state));
      e.banner.classList.toggle('hidden', state !== 'ending');
      if (state === 'ending') {
        e.banner.textContent = this.game.won ? 'SHIFT COMPLETE!' : "TIME'S UP!";
        e.banner.className = this.game.won ? 'win' : 'lose';
      }
      if (state === 'playing') this.update(true);
    },

    setMuted(m) { this.el.mute.textContent = m ? '🔇' : '🔊'; this.el.mute.title = m ? 'Unmute (M)' : 'Mute (M)'; },

    ticker(msg) {
      const t = this.el.ticker;
      t.textContent = msg;
      t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
      clearTimeout(this.tickTimer);
      this.tickTimer = setTimeout(() => t.classList.remove('show'), 3200);
    },

    // Chaos event banner: null hides it.
    eventBanner(ev) {
      const e = this.el;
      if (!ev) { e.event.classList.add('hidden'); return; }
      e.event.classList.remove('hidden');
      e.event.classList.toggle('warning', ev.phase === 'warning');
      e.event.style.setProperty('--ec', ev.def.color);
      e.eventTag.textContent = ev.phase === 'warning' ? 'INCOMING!' : 'CHAOS EVENT';
      e.eventTitle.textContent = ev.def.title;
    },

    // "+120" that floats up from the score card.
    scorePop(pts, color = '#ffe066') {
      if (!pts) return;
      const s = document.createElement('span');
      s.textContent = `+${pts}`; s.style.color = color;
      this.el.pops.appendChild(s);
      setTimeout(() => s.remove(), 900);
      while (this.el.pops.children.length > 4) this.el.pops.firstChild.remove();
    },

    flashScore() {
      const s = this.el.score.parentElement;
      s.classList.remove('pop'); void s.offsetWidth; s.classList.add('pop');
    },

    update(force) {
      const g = this.game, e = this.el, p = g.player;
      if (force || g.score !== this.lastScore) {
        this.lastScore = g.score;
        e.score.textContent = g.score;
        e.streak.textContent = g.streak > 0 ? `streak x${g.streakMult.toFixed(2)}` : '';
      }
      // Combo meter (drains) and dash meter (recharges): cheap style writes every frame.
      if (g.combo > 0) {
        if (this.lastCombo !== g.combo) {
          this.lastCombo = g.combo;
          e.comboMult.textContent = `x${g.comboMult.toFixed(1)}`; e.comboN.textContent = g.combo;
          e.combo.classList.remove('hidden', 'bump'); void e.combo.offsetWidth; e.combo.classList.add('bump');
        }
        e.comboBar.style.width = `${(g.comboT / PD.TUNE.combo.window) * 100}%`;
      } else if (this.lastCombo !== 0) { this.lastCombo = 0; e.combo.classList.add('hidden'); }
      const cev = g.chaos && g.chaos.current;
      if (cev && cev.phase === 'active') e.eventBar.style.width = `${Math.max(0, cev.t / cev.duration) * 100}%`;
      else if (cev) e.eventBar.style.width = '100%';
      const ready = p.dashReady;
      e.dashFill.style.width = `${Math.round(PD.clamp(p.dashCharge, 0, 1) * 100)}%`;
      if (ready !== this.lastDashReady) {
        this.lastDashReady = ready;
        e.dash.classList.toggle('ready', ready);
        e.dashLabel.textContent = ready ? 'DASH READY' : 'RECHARGING';
      }
      const sec = Math.ceil(g.time);
      if (force || sec !== this.lastTime) {
        this.lastTime = sec;
        e.timer.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
        e.timerCard.classList.toggle('danger', sec <= 20);
      }
      if (force || g.delivered !== this.lastGoal) {
        this.lastGoal = g.delivered;
        e.goal.textContent = `${g.delivered} / ${PD.LEVEL.goal}`;
        [...e.pips.children].forEach((pip, i) => pip.classList.toggle('on', i < g.delivered));
      }
      const sig = p.packages.map((k) => `${k.item}${Math.ceil(k.health / 5)}`).join('|') + g.loose.length;
      if (force || sig !== this.lastPkgSig) {
        this.lastPkgSig = sig;
        const cards = p.packages.map((k) => {
          const h = Math.max(0, Math.round(k.health));
          const col = h > 60 ? '#06d6a0' : h > 30 ? '#ffbe0b' : '#ff4d6d';
          const T = PD.PKG_TYPES[k.type] || PD.PKG_TYPES.standard;
          const badge = T.label ? `<i class="pkg-type" style="background:${T.color}">${T.label}</i>` : '';
          return `<div class="pkg${k.type && k.type !== 'standard' ? ' t-' + k.type : ''}" style="--c:${k.color}">
            <div class="pkg-tag"></div>
            <div class="pkg-body"><b>${badge}${esc(k.item)}</b><span>to ${esc(k.dest.name)}</span>
              <div class="bar"><div style="width:${h}%;background:${col}"></div></div></div>
            <div class="pkg-hp">${h}%</div></div>`;
        });
        for (let i = p.packages.length; i < p.capacity; i++) cards.push('<div class="pkg empty">empty slot</div>');
        e.pkgs.innerHTML = cards.join('');
      }
      let hint = '';
      if (!g.firstPickup) hint = 'Run to the glowing <b>PICKUP</b> circle at the purple depot · <kbd>WASD</kbd>/<kbd>Arrows</kbd> move';
      else if (g.loose.length && p.packages.length < p.capacity) hint = 'A package fell! Walk over it to grab it back';
      else if (p.packages.length && g.delivered === 0) hint = 'Follow the colored arrows to the doors · <kbd>SPACE</kbd> to dash (risky!)';
      else if (!p.packages.length && !g.loose.length) hint = 'Empty-handed! Back to the depot for more';
      if (hint !== this.lastHint) { this.lastHint = hint; e.hint.innerHTML = hint; e.hint.classList.toggle('hidden', !hint); }
    },

    showResults(r) {
      this.show('results');
      $('res-title').textContent = r.won ? 'SHIFT COMPLETE' : "TIME'S UP!";
      $('res-sub').textContent = r.won ? 'Every package delivered. Some of them even in one piece.' : `You delivered ${r.delivered} of ${r.goal}. The rest are "in transit".`;
      $('res-rank').textContent = r.rank;
      $('res-stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < r.stars ? 'on' : ''}">★</span>`).join('');
      $('res-score').textContent = r.score;
      $('res-best').textContent = r.newBest ? 'NEW PERSONAL BEST!' : `Best: ${r.best}`;
      const rows = [
        ['Packages delivered', `${r.delivered} / ${r.goal}`],
        ['Time bonus', r.won ? `+${r.timeBonus}` : '—'],
        ['Longest streak', r.maxStreak],
        ['Chaos events survived', r.events],
        ['Slapped by customers', r.slaps],
        ['Near misses', r.nearMisses],
        ['Clean dashes', r.cleanDashes],
        ['Best combo', r.maxCombo ? `${r.maxCombo} (stunts +${r.stuntPts})` : '—'],
        ['Things you crashed into', r.crashes],
        ['Pedestrians bonked', r.bumps],
        ['Times hit by a car', r.carHits],
        ['Packages destroyed', r.destroyed],
        ['Fragile delivered pristine', r.pristine],
      ];
      $('res-stats').innerHTML = rows.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
      const notes = [];
      if (r.carHits) notes.push('HR would like a word about the cars.');
      if (r.bumps >= 3) notes.push('Several pedestrians have filed complaints.');
      if (r.destroyed) notes.push(`${r.destroyed} package(s) are now "abstract art".`);
      if (!r.crashes) notes.push('Zero crashes? Are you sure you work here?');
      if (r.slaps >= 2) notes.push('Customer relations would like a word. Several words.');
      if (r.nearMisses >= 10) notes.push('Witnesses describe you as "a blur with a box".');
      $('res-note').textContent = notes[0] || 'Manager says: "Could be worse. Has been worse."';
      $('start-best').textContent = `Best score: ${r.best}`;
    },
  };

  PD.UI = UI;
})(window.PD);
