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
        mute: $('btn-mute'), board: $('screen-board'),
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
      this.initOnline(game);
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
      e.board.classList.toggle('hidden', state !== 'board');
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

    // ---------------------------------------------------------- online (Supabase)
    initOnline(game) {
      const B = PD.Backend, e = this.el;
      Object.assign(e, {
        profileBox: $('profile-box'), profileView: $('profile-view'), profileName: $('profile-name'),
        nickForm: $('nick-form'), nickInput: $('nick-input'), nickMsg: $('nick-msg'),
        boardMe: $('board-me'), boardStatus: $('board-status'), boardTable: $('board-table'), boardRows: $('board-rows'),
        boardNickForm: $('board-nick-form'), boardNickInput: $('board-nick-input'), boardNickMsg: $('board-nick-msg'),
        online: $('res-online'),
      });
      $('btn-nick-edit').addEventListener('click', () => { e.nickInput.value = B.nickname || ''; this.renderProfile(true); e.nickInput.focus(); });
      const submitNick = async (input, msg, after) => {
        const name = input.value.trim();
        if (!B.validNickname(name)) { this.msg(msg, 'Use 3-16 letters, numbers, spaces, . _ -', 'err'); return; }
        this.msg(msg, 'Saving...', '');
        const r = await B.setNickname(name);
        input.blur();
        if (r.ok) this.msg(msg, `Saved! Good luck, ${name}.`, 'ok');
        else if (r.code === 'disabled') this.msg(msg, 'Saved on this device.', 'ok');
        else this.msg(msg, `Saved on this device. We'll sync when the server is reachable (${r.message || r.code}).`, 'err');
        if (B.pending) await B.flush();
        if (after) after();
      };
      e.nickForm.addEventListener('submit', (ev) => { ev.preventDefault(); submitNick(e.nickInput, e.nickMsg, () => this.renderProfile()); });
      e.boardNickForm.addEventListener('submit', (ev) => { ev.preventDefault(); submitNick(e.boardNickInput, e.boardNickMsg, () => { this.renderProfile(); this.loadBoard(); }); });
      document.querySelectorAll('.btn-board').forEach((b) => b.addEventListener('click', () => { PD.Sfx.click(); b.blur(); game.openBoard(); }));
      $('btn-board-close').addEventListener('click', () => game.closeBoard());
      $('btn-board-refresh').addEventListener('click', (ev) => { ev.currentTarget.blur(); this.loadBoard(); });
      this.renderProfile();
      // Upload anything left over from an earlier offline session.
      if (B.enabled && B.nickname && B.pending) B.flush();
    },

    msg(el, text, kind) { el.textContent = text; el.className = `small ${kind ? 'msg-' + kind : ''}`; },

    renderProfile(editing) {
      const B = PD.Backend, e = this.el;
      e.profileBox.classList.toggle('hidden', !B.enabled);
      if (!B.enabled) return;
      const named = !!B.nickname && !editing;
      e.profileView.classList.toggle('hidden', !named);
      e.nickForm.classList.toggle('hidden', named);
      if (named) e.profileName.textContent = B.nickname;
    },

    async loadBoard() {
      const B = PD.Backend, e = this.el, seq = (this.boardSeq = (this.boardSeq || 0) + 1);
      e.boardNickForm.classList.toggle('hidden', !B.enabled || !!B.nickname);
      e.boardTable.classList.add('hidden');
      e.boardStatus.className = 'board-status';
      if (!B.enabled) { e.boardMe.innerHTML = ''; e.boardStatus.textContent = 'The leaderboard is offline in this version of the game. Your best score is still saved on this device.'; return; }
      e.boardStatus.textContent = 'Loading leaderboard...';
      const [lb, me] = await Promise.all([B.leaderboard(20), B.nickname ? B.profile() : Promise.resolve(null)]);
      if (seq !== this.boardSeq) return; // a newer refresh is in flight
      // Your stats.
      const p = me && me.ok && me.profile;
      const pend = B.pending ? `<div class="who"><small>WAITING TO UPLOAD</small><b>${B.pending} score(s)</b></div>` : '';
      if (p) {
        e.boardMe.innerHTML = `<div class="who"><small>YOU</small><b>${esc(p.nickname)}</b><small>${p.rank ? `RANK #${p.rank}` : 'NOT RANKED YET'}</small></div>
          <div><small>BEST SCORE</small><b>${p.best_score}</b></div><div><small>GAMES PLAYED</small><b>${p.games_played}</b></div><div><small>SHIFTS COMPLETED</small><b>${p.shifts_completed}</b></div>
          <div><small>PACKAGES DELIVERED</small><b>${p.total_delivered}</b></div><div><small>BEST SHIFT</small><b>${p.best_delivered} / ${PD.LEVEL.goal}</b></div><div><small>BEST STARS</small><b>${'★'.repeat(p.best_stars) || '—'}</b></div>${pend}`;
      } else e.boardMe.innerHTML = B.nickname ? `<div class="who"><small>YOU</small><b>${esc(B.nickname)}</b><small>NO SHIFTS UPLOADED YET</small></div>${pend}` : pend;
      // Rankings.
      if (!lb.ok) {
        e.boardStatus.className = 'board-status err';
        e.boardStatus.textContent = `Couldn't reach the leaderboard (${lb.message || 'unknown error'}). Your scores are safe on this device. Try Refresh.`;
        return;
      }
      if (!lb.rows.length) { e.boardStatus.textContent = 'No scores yet. Finish a shift and be the first!'; return; }
      e.boardStatus.textContent = '';
      e.boardRows.innerHTML = lb.rows.map((r) => `<tr class="${r.is_me ? 'me' : ''}"><td>${r.rank}</td><td>${esc(r.nickname)}${r.is_me ? ' (you)' : ''}</td><td>${r.best_score}</td><td>${r.total_delivered}</td><td>${r.best_delivered}/${PD.LEVEL.goal} ${'★'.repeat(r.best_stars)}</td></tr>`).join('');
      e.boardTable.classList.remove('hidden');
    },

    // Results-screen line showing what happened to the online score.
    online(kind, text) {
      const el = this.el.online;
      el.classList.toggle('hidden', !text);
      el.className = `online-status ${kind}${text ? '' : ' hidden'}`;
      el.textContent = text || '';
    },

    onSubmit(r) {
      if (!r || r.code === 'disabled') return this.online('', '');
      if (r.ok) return this.online('ok', `Score saved online! Global rank #${r.rank}${r.new_best ? ' · new online best!' : ''}`);
      if (r.code === 'no-nickname') return this.online('warn', 'Pick a nickname (Leaderboard button) to put this score on the global leaderboard.');
      if (r.code === 'rejected') return this.online('err', `The server didn't accept this run (${r.message}).`);
      if (r.code === '53400') return this.online('warn', 'Saved on this device. Uploading again in a moment...');
      return this.online('warn', "Offline right now: score saved on this device and will upload automatically later.");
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
