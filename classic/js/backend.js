// Supabase backend client: anonymous identity, nickname, score submission, leaderboard, stats.
// Plain fetch (no SDK, no build step). Every method resolves to { ok, ... } and NEVER throws, so the
// game keeps working when the backend is missing, slow or down. Failed score uploads are queued in
// localStorage and retried later (each run has a client_run_id, so retries can't double-count).
(function (PD) {
  const cfg = window.PD_CONFIG || {};
  const URL_ = (cfg.supabaseUrl || '').replace(/\/$/, '');
  const KEY = cfg.supabaseAnonKey || '';
  const LS = { session: 'pd-session', nick: 'pd-nickname', queue: 'pd-pending-runs', registered: 'pd-registered' };
  const NICK_RE = /^[A-Za-z0-9][A-Za-z0-9 _.-]{2,15}$/;
  const TIMEOUT = 8000, MAX_QUEUE = 10;
  const GAME_VERSION = '2.0';

  const load = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const save = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } };
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  }));

  // One HTTP call with timeout. Resolves { ok, status, data, code, message }.
  async function call(path, { method = 'GET', body, token, headers = {} } = {}) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT);
    try {
      const h = { apikey: KEY, 'Content-Type': 'application/json', ...headers };
      if (token) h.Authorization = `Bearer ${token}`;
      const res = await fetch(URL_ + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), signal: ctl.signal });
      const text = await res.text();
      let data = null; try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
      if (!res.ok) return { ok: false, status: res.status, code: data && (data.code || data.error_code), message: (data && (data.message || data.msg || data.error_description)) || res.statusText, data };
      return { ok: true, status: res.status, data };
    } catch (e) {
      return { ok: false, status: 0, code: 'network', message: e.name === 'AbortError' ? 'timed out' : 'network error' };
    } finally { clearTimeout(timer); }
  }

  const Backend = {
    enabled: !!(URL_ && KEY),
    session: load(LS.session, null),
    nickname: load(LS.nick, null),
    lastError: null,
    NICK_RE,

    validNickname(n) { return typeof n === 'string' && NICK_RE.test(n.trim()); },
    get pending() { return load(LS.queue, []).length; },

    // Anonymous sign-in (creates a persistent anonymous user the first time).
    async ensureSession() {
      if (!this.enabled) return { ok: false, code: 'disabled', message: 'offline mode' };
      const s = this.session;
      if (s && s.access_token && s.expires_at * 1000 > Date.now() + 60000) return { ok: true };
      if (s && s.refresh_token) {
        const r = await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.refresh_token } });
        if (r.ok) return this.storeSession(r.data);
        if (r.code === 'network') return r; // keep the old session; try again later
        // Refresh token rejected (expired/revoked): fall through to a fresh anonymous identity.
      }
      const r = await call('/auth/v1/signup', { method: 'POST', body: {} });
      if (!r.ok) { this.lastError = r.message; return r; }
      save(LS.registered, false);
      return this.storeSession(r.data);
    },
    storeSession(d) {
      const expires_at = d.expires_at || Math.floor(Date.now() / 1000) + (d.expires_in || 3600);
      this.session = { access_token: d.access_token, refresh_token: d.refresh_token, expires_at, user_id: d.user && d.user.id };
      save(LS.session, this.session);
      return { ok: true };
    },

    // Save the nickname locally (always) and remotely (when online).
    async setNickname(nick) {
      nick = (nick || '').trim();
      if (!this.validNickname(nick)) return { ok: false, code: 'invalid', message: '3-16 letters, numbers, spaces, . _ -' };
      this.nickname = nick; save(LS.nick, nick);
      return this.syncProfile();
    },
    async syncProfile() {
      if (!this.nickname) return { ok: false, code: 'no-nickname' };
      const a = await this.ensureSession(); if (!a.ok) return a;
      const id = this.session.user_id, token = this.session.access_token;
      // Update first (only the nickname column is writable); create the row if it doesn't exist yet.
      let r = await call(`/rest/v1/players?id=eq.${id}`, { method: 'PATCH', token, body: { nickname: this.nickname }, headers: { Prefer: 'return=representation' } });
      if (r.ok && Array.isArray(r.data) && r.data.length) { save(LS.registered, true); return { ok: true }; }
      if (!r.ok) return r;
      r = await call('/rest/v1/players', { method: 'POST', token, body: { id, nickname: this.nickname }, headers: { Prefer: 'return=minimal' } });
      if (r.ok) save(LS.registered, true);
      return r;
    },

    // Queue a finished shift and try to upload everything pending.
    async submitRun(res) {
      if (!this.enabled) return { ok: false, code: 'disabled' };
      const run = {
        p_client_run_id: uuid(), p_score: Math.max(0, Math.round(res.score)), p_delivered: res.delivered, p_won: !!res.won,
        p_stars: res.stars, p_duration: Math.round(res.duration * 100) / 100, p_crashes: res.crashes || 0,
        p_near_misses: res.nearMisses || 0, p_max_combo: res.maxCombo || 0, p_destroyed: res.destroyed || 0, p_game_version: GAME_VERSION,
      };
      const q = load(LS.queue, []); q.push(run); save(LS.queue, q.slice(-MAX_QUEUE));
      if (!this.nickname) return { ok: false, code: 'no-nickname', queued: true };
      const r = await this.flush();
      return r.results.find((x) => x.id === run.p_client_run_id) || { ok: false, code: r.code || 'queued', queued: true, message: r.message };
    },
    async flush() {
      const out = { results: [] };
      if (!this.enabled || !this.nickname) return out;
      const a = await this.ensureSession(); if (!a.ok) return { ...out, code: a.code, message: a.message };
      if (!load(LS.registered, false)) { const p = await this.syncProfile(); if (!p.ok) return { ...out, code: p.code, message: p.message }; }
      let q = load(LS.queue, []);
      for (const run of q.slice()) {
        const r = await call('/rest/v1/rpc/submit_run', { method: 'POST', token: this.session.access_token, body: run });
        const done = (keep) => { if (!keep) { q = q.filter((x) => x !== run); save(LS.queue, q); } };
        if (r.ok) { done(false); out.results.push({ id: run.p_client_run_id, ok: true, ...r.data }); continue; }
        if (r.code === 'P0002') { save(LS.registered, false); const p = await this.syncProfile(); if (!p.ok) break; continue; }
        if (r.code === '22023') { done(false); out.results.push({ id: run.p_client_run_id, ok: false, code: 'rejected', message: r.message }); continue; } // never retry invalid runs
        out.results.push({ id: run.p_client_run_id, ok: false, code: r.code, queued: true, message: r.message });
        if (r.code === 'network' || r.status >= 500 || r.code === '53400') break; // try again later
        if (r.status === 401) { this.session = null; save(LS.session, null); break; }
      }
      return out;
    },

    async leaderboard(limit = 20) {
      if (!this.enabled) return { ok: false, code: 'disabled', message: 'Leaderboard is offline in this build.' };
      const s = this.session && this.session.expires_at * 1000 > Date.now() ? this.session.access_token : null;
      const r = await call('/rest/v1/rpc/get_leaderboard', { method: 'POST', token: s, body: { p_limit: limit } });
      return r.ok ? { ok: true, rows: r.data || [] } : r;
    },
    async profile() {
      if (!this.enabled || !this.nickname) return { ok: false, code: 'no-profile' };
      const a = await this.ensureSession(); if (!a.ok) return a;
      const r = await call('/rest/v1/rpc/get_my_profile', { method: 'POST', token: this.session.access_token, body: {} });
      return r.ok ? { ok: true, profile: r.data } : r;
    },
  };

  PD.Backend = Backend;
  // Retry queued scores when the connection comes back.
  window.addEventListener('online', () => { if (Backend.pending) Backend.flush(); });
})(window.PD);
