// Phase 5 (client side): identity, score upload, offline queue, leaderboard UI — against a MOCK Supabase.
// The real database rules are tested separately by tests/live/supabase.live.js.
const { openGame } = require('./helpers.cjs');
const { spawn } = require('child_process');
const path = require('path');

const MOCK = 'https://mock-project.supabase.co';
const PORT = 5199;

// In-memory fake of the parts of Supabase the game uses.
function mockServer() {
  const S = { mode: 'up', delayMs: 0, users: {}, players: {}, runs: [], calls: [], lbOverride: null, n: 0 };
  const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });
  S.handler = async (route) => {
    const req = route.request(), url = new URL(req.url()), p = url.pathname, method = req.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' } });
    S.calls.push(`${method} ${p}`);
    if (S.mode === 'down') return route.abort('connectionrefused');
    if (S.delayMs) await new Promise((r) => setTimeout(r, S.delayMs));
    const body = req.postData() ? JSON.parse(req.postData()) : null;
    const uid = ((req.headers().authorization || '').match(/Bearer tok-(.+)/) || [])[1];
    if (p === '/auth/v1/signup') { const id = `user-${++S.n}`; S.users[id] = true; return json(route, 200, { access_token: `tok-${id}`, refresh_token: `ref-${id}`, expires_in: 3600, user: { id } }); }
    if (p === '/rest/v1/players' && method === 'PATCH') {
      const id = url.searchParams.get('id').replace('eq.', '');
      if (id !== uid) return json(route, 200, []);
      if (!S.players[id]) return json(route, 200, []);
      S.players[id].nickname = body.nickname; return json(route, 200, [S.players[id]]);
    }
    if (p === '/rest/v1/players' && method === 'POST') {
      if (body.id !== uid) return json(route, 403, { code: '42501', message: 'row-level security' });
      S.players[uid] = { nickname: body.nickname, games_played: 0, best_score: 0, total_delivered: 0, shifts_completed: 0, best_delivered: 0, best_stars: 0 };
      return json(route, 201, null);
    }
    if (p === '/rest/v1/rpc/submit_run') {
      if (!uid) return json(route, 401, { code: '42501', message: 'permission denied' });
      if (!S.players[uid]) return json(route, 404, { code: 'P0002', message: 'choose a nickname first' });
      if (body.p_score > 99999) return json(route, 400, { code: '22023', message: 'invalid run: score not plausible' });
      const dup = S.runs.find((r) => r.uid === uid && r.id === body.p_client_run_id);
      if (!dup) {
        S.runs.push({ uid, id: body.p_client_run_id, score: body.p_score });
        const pl = S.players[uid]; pl.games_played++; pl.total_delivered += body.p_delivered; pl.best_score = Math.max(pl.best_score, body.p_score);
      }
      if (S.mode === 'lose-response') return route.abort('connectionreset'); // processed, but the reply never arrives
      return json(route, 200, { ok: true, duplicate: !!dup, new_best: !dup, best_score: S.players[uid].best_score, rank: 1 });
    }
    if (p === '/rest/v1/rpc/get_leaderboard') {
      if (S.mode === 'lb-error') return json(route, 500, { message: 'server exploded' });
      const rows = S.lbOverride || Object.entries(S.players).filter(([, v]) => v.games_played > 0)
        .sort((a, b) => b[1].best_score - a[1].best_score)
        .map(([id, v], i) => ({ rank: i + 1, nickname: v.nickname, best_score: v.best_score, total_delivered: v.total_delivered, best_delivered: 8, best_stars: 2, games_played: v.games_played, is_me: id === uid }));
      return json(route, 200, rows);
    }
    if (p === '/rest/v1/rpc/get_my_profile') { const pl = S.players[uid]; return json(route, 200, pl ? { ...pl, rank: 1 } : null); }
    return json(route, 404, { message: 'not mocked: ' + p });
  };
  return S;
}

(async () => {
  const server = spawn(process.execPath, [path.join(__dirname, '..', '..', 'scripts', 'serve.mjs'), path.join(__dirname, '..', '..', 'classic'), String(PORT)], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 600));
  const S = mockServer();
  const t = await openGame({
    url: `http://localhost:${PORT}/index.html`,
    onRoute: async (page) => {
      await page.addInitScript((u) => { window.PD_CONFIG = { supabaseUrl: u, supabaseAnonKey: 'sb_publishable_test' }; try { if (!sessionStorage.getItem('kept')) { localStorage.clear(); sessionStorage.setItem('kept', '1'); } } catch (e) {} }, MOCK);
      await page.route(`${MOCK}/**`, S.handler);
    },
  });
  const { page, check, until, ev, errors } = t;
  const finishShift = async (score = 1234, delivered = 5) => {
    await ev(([s, d]) => { const g = PD.game; if (g.state !== 'playing') g.start(); g.score = s; g.delivered = d; g.time = 0.01; }, [score, delivered]);
    return until(() => PD.game.state === 'results', null, 6000);
  };
  const status = () => ev(() => document.getElementById('res-online').textContent);

  // ---------- Start screen with backend enabled ----------
  check(await ev(() => PD.Backend.enabled && !document.getElementById('profile-box').classList.contains('hidden')), 'nickname box shows when the backend is configured');
  check(S.calls.length === 0, 'no account is created just by opening the game');

  // Typing a nickname must not start the game or move anything.
  await page.click('#nick-input');
  await page.keyboard.type('Speedy Sam');
  check(await ev(() => PD.game.state === 'start'), 'typing in the nickname box (incl. spaces) does not start the game');
  check((await page.inputValue('#nick-input')) === 'Speedy Sam', 'spaces can be typed in the nickname');

  // ---------- Server DOWN: everything keeps working ----------
  S.mode = 'down';
  await page.keyboard.press('Enter'); // submits the form
  check(await until(() => /Saved on this device/.test(document.getElementById('nick-msg').textContent)), 'nickname saved locally while the server is down');
  check(await ev(() => PD.game.state === 'start'), 'pressing Enter in the nickname form does not start the game');
  await ev(() => PD.game.start());
  await until(() => PD.game.state === 'playing');
  await page.keyboard.down('KeyD'); await page.waitForTimeout(300); await page.keyboard.up('KeyD');
  check(await finishShift(1500, 5), 'a full shift plays and finishes with the server down');
  check(await until(() => /Offline right now/.test(document.getElementById('res-online').textContent), null, 12000), `results say the score is saved locally ("${await status()}")`);
  check(await ev(() => PD.Backend.pending === 1), 'the run is queued in localStorage');
  await page.keyboard.press('Enter');
  check(await until(() => PD.game.state === 'playing'), 'restart works while offline');

  // ---------- Server back: queued run uploads, then retries stay idempotent ----------
  S.mode = 'up';
  await ev(() => window.dispatchEvent(new Event('online')));
  check(await until(() => PD.Backend.pending === 0, null, 8000), 'queued run uploads when the connection returns');
  check(S.runs.length === 1 && Object.values(S.players)[0].nickname === 'Speedy Sam', 'server got the run and the nickname');
  check(Object.keys(S.users).length === 1, 'exactly one anonymous identity was created');
  // Reply lost after the server processed it: the retry must not double-count.
  S.mode = 'lose-response';
  check(await finishShift(2000, 6), 'another shift finishes');
  await until(() => /Offline right now/.test(document.getElementById('res-online').textContent), null, 12000);
  check(await ev(() => PD.Backend.pending === 1) && S.runs.length === 2, 'lost reply: server stored it, client keeps it queued');
  S.mode = 'up';
  await ev(() => PD.Backend.flush());
  check(await ev(() => PD.Backend.pending === 0) && S.runs.length === 2 && Object.values(S.players)[0].games_played === 2, 'retry is recognised as a duplicate (no double count)');

  // ---------- Online happy path ----------
  await page.keyboard.press('Enter');
  check(await finishShift(2500, 7), 'online shift finishes');
  check(await until(() => /Score saved online! Global rank #1/.test(document.getElementById('res-online').textContent), null, 8000), `results show online rank ("${await status()}")`);
  // Rejected run is dropped, not retried forever.
  await page.keyboard.press('Enter');
  check(await finishShift(150000, 8), 'shift with an impossible score finishes');
  check(await until(() => /didn't accept/.test(document.getElementById('res-online').textContent), null, 8000), 'server rejection is shown');
  check(await ev(() => PD.Backend.pending === 0), 'rejected runs are not retried');

  // ---------- Leaderboard screen ----------
  await page.click('#screen-results .btn-board');
  check(await until(() => PD.game.state === 'board' && !document.getElementById('screen-board').classList.contains('hidden')), 'leaderboard opens from the results screen');
  check(await until(() => !document.getElementById('board-table').classList.contains('hidden')), 'leaderboard rows load');
  const board = await ev(() => ({ rows: document.querySelectorAll('#board-rows tr').length, me: document.querySelector('#board-rows tr.me') && document.querySelector('#board-rows tr.me').textContent, stats: document.getElementById('board-me').textContent }));
  check(board.rows === 1 && /Speedy Sam \(you\)/.test(board.me), `your row is highlighted (${board.me})`);
  check(/GAMES PLAYED\s*3/.test(board.stats) && /PACKAGES DELIVERED\s*18/.test(board.stats) && /BEST SCORE\s*2500/.test(board.stats), 'your stats show games played, packages delivered, best score');
  // Loading state.
  S.delayMs = 1200;
  await page.click('#btn-board-refresh');
  check(await until(() => /Loading/.test(document.getElementById('board-status').textContent), null, 1000), 'loading state is shown');
  await until(() => !document.getElementById('board-table').classList.contains('hidden'), null, 5000);
  S.delayMs = 0;
  // Error state.
  S.mode = 'lb-error';
  await page.click('#btn-board-refresh');
  check(await until(() => /Couldn't reach the leaderboard/.test(document.getElementById('board-status').textContent)), 'error state is shown (with retry)');
  S.mode = 'up';
  // Empty state.
  S.lbOverride = [];
  await page.click('#btn-board-refresh');
  check(await until(() => /No scores yet/.test(document.getElementById('board-status').textContent)), 'empty state is shown');
  // Nicknames are rendered as text, never HTML.
  S.lbOverride = [{ rank: 1, nickname: '<img src=x onerror="window.__pwned=1">', best_score: 9, total_delivered: 1, best_delivered: 1, best_stars: 0, games_played: 1, is_me: false }];
  await page.click('#btn-board-refresh');
  await until(() => !document.getElementById('board-table').classList.contains('hidden'));
  await page.waitForTimeout(200);
  check(await ev(() => !window.__pwned && !document.querySelector('#board-rows img') && /<img/.test(document.getElementById('board-rows').textContent)), 'nicknames cannot inject HTML');
  S.lbOverride = null;
  await page.keyboard.press('Escape');
  check(await until(() => PD.game.state === 'results'), 'ESC returns to the results screen');

  // ---------- Backend not configured: fully offline build ----------
  const t2 = await openGame();
  const off = await t2.ev(() => ({ enabled: PD.Backend.enabled, boxHidden: document.getElementById('profile-box').classList.contains('hidden') }));
  t2.check(!off.enabled && off.boxHidden, 'offline build hides the nickname box');
  await t2.page.click('#screen-start .btn-board');
  t2.check(await t2.until(() => /offline in this version/.test(document.getElementById('board-status').textContent)), 'offline build explains the leaderboard is unavailable');
  await t2.done('online.test (offline build)');

  // Chrome logs failed requests as console errors; those are expected while the mock server is "down".
  const real = errors.filter((e) => !/Failed to load resource|ERR_CONNECTION|net::/.test(e));
  errors.length = 0; errors.push(...real);
  await t.done('online.test');
  server.kill();
  if (t2 && process.exitCode) process.exit(process.exitCode);
})().catch((e) => { console.error('Test crashed:', e); process.exit(1); });
