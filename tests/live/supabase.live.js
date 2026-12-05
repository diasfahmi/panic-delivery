// LIVE security test against the real Supabase project, through the PUBLIC API only (publishable key),
// exactly as a player or a cheater would see it. Run on purpose:  npm run test:live
// It creates 2 anonymous test users named "TestBot ..." with low scores. Their IDs are printed at the
// end so they can be removed (Supabase dashboard -> Authentication -> Users, or SQL).
// Needs SUPABASE_URL / SUPABASE_ANON_KEY in .env and "Allow anonymous sign-ins" enabled.
const fs = require('fs');
const path = require('path');

const env = {};
const envFile = path.join(__dirname, '..', '..', '.env');
if (fs.existsSync(envFile)) for (const l of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m) env[m[1]] = m[2]; }
const URL_ = (process.env.SUPABASE_URL || env.SUPABASE_URL || '').replace(/\/$/, '');
const KEY = process.env.SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY;
if (!URL_ || !KEY) { console.error('Set SUPABASE_URL and SUPABASE_ANON_KEY (.env)'); process.exit(1); }

let failed = 0;
const check = (cond, msg) => { if (!cond) { failed++; console.error('FAIL:', msg); } else console.log('ok -', msg); };
async function api(p, { method = 'POST', body, token, prefer } = {}) {
  const h = { apikey: KEY, 'Content-Type': 'application/json' };
  if (token) h.Authorization = `Bearer ${token}`;
  if (prefer) h.Prefer = prefer;
  const r = await fetch(URL_ + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data, code: data && data.code };
}
const rpc = (fn, body, token) => api(`/rest/v1/rpc/${fn}`, { body, token });
const uuid = () => require('crypto').randomUUID();
const tag = Math.random().toString(36).slice(2, 6);

(async () => {
  // ---------- anonymous visitor (no session) ----------
  const lb0 = await rpc('get_leaderboard', { p_limit: 5 });
  check(lb0.status === 200 && Array.isArray(lb0.data), 'anyone can read the leaderboard');
  check(lb0.data.every((r) => !('id' in r)), 'leaderboard exposes no user ids');
  const anonInsert = await api('/rest/v1/players', { body: { id: uuid(), nickname: 'Hacker' } });
  check(anonInsert.status === 401 || anonInsert.code === '42501', `visitors cannot create players (${anonInsert.status} ${anonInsert.code})`);
  const anonSubmit = await rpc('submit_run', { p_client_run_id: uuid(), p_score: 100, p_delivered: 1, p_won: false, p_stars: 0, p_duration: 150 });
  check(anonSubmit.status === 401 || anonSubmit.code === '42501', `visitors cannot submit scores (${anonSubmit.status} ${anonSubmit.code})`);
  const anonRuns = await api('/rest/v1/runs?select=*', { method: 'GET' });
  check(anonRuns.status === 401 || (Array.isArray(anonRuns.data) && anonRuns.data.length === 0) || anonRuns.code === '42501', 'visitors cannot read runs');

  // ---------- two anonymous players ----------
  const s1 = await api('/auth/v1/signup', { body: {} });
  const s2 = await api('/auth/v1/signup', { body: {} });
  check(s1.status === 200 && s1.data.user && s1.data.user.is_anonymous, 'anonymous sign-in works');
  if (s1.status !== 200) { console.error('Anonymous sign-ins seem disabled:', s1.data); process.exit(1); }
  const A = { id: s1.data.user.id, t: s1.data.access_token }, B = { id: s2.data.user.id, t: s2.data.access_token };

  const imp = await api('/rest/v1/players', { body: { id: B.id, nickname: 'Impostor' }, token: A.t });
  check(imp.code === '42501', 'cannot create a profile for someone else');
  const bad = await api('/rest/v1/players', { body: { id: A.id, nickname: '<b>x</b>' }, token: A.t });
  check(bad.code === '23514', 'nickname rules enforced by the database');
  const cheatIns = await api('/rest/v1/players', { body: { id: A.id, nickname: 'Cheater', best_score: 99999 }, token: A.t });
  check(cheatIns.code === '42501', 'cannot insert own stats');
  const okIns = await api('/rest/v1/players', { body: { id: A.id, nickname: `TestBot A ${tag}` }, token: A.t, prefer: 'return=minimal' });
  check(okIns.status === 201, `can create own profile (${okIns.status})`);
  const cheatUpd = await api(`/rest/v1/players?id=eq.${A.id}`, { method: 'PATCH', body: { best_score: 99999 }, token: A.t });
  check(cheatUpd.code === '42501', 'cannot update own best_score');
  const rename = await api(`/rest/v1/players?id=eq.${A.id}`, { method: 'PATCH', body: { nickname: `TestBot A2 ${tag}` }, token: A.t, prefer: 'return=representation' });
  check(rename.status === 200 && rename.data[0] && rename.data[0].nickname === `TestBot A2 ${tag}`, 'can rename self');
  const del = await api(`/rest/v1/players?id=eq.${A.id}`, { method: 'DELETE', token: A.t });
  check(del.code === '42501', 'cannot delete profiles');
  const directRun = await api('/rest/v1/runs', { body: { player_id: A.id, client_run_id: uuid(), score: 99999, delivered: 8, won: true, stars: 3, duration_s: 60 }, token: A.t });
  check(directRun.code === '42501', 'cannot insert runs directly');

  // ---------- score submission rules ----------
  const runId = uuid();
  const good = await rpc('submit_run', { p_client_run_id: runId, p_score: 420, p_delivered: 8, p_won: true, p_stars: 2, p_duration: 140, p_near_misses: 3 }, A.t);
  check(good.status === 200 && good.data.ok && good.data.rank >= 1, `valid run accepted (rank ${good.data && good.data.rank})`);
  const again = await rpc('submit_run', { p_client_run_id: runId, p_score: 420, p_delivered: 8, p_won: true, p_stars: 2, p_duration: 140, p_near_misses: 3 }, A.t);
  check(again.data && again.data.duplicate === true, 'resending the same run is idempotent');
  const cases = [
    ['impossible score', { p_score: 50000, p_delivered: 2, p_won: false, p_stars: 0, p_duration: 150 }],
    ['win without 8 deliveries', { p_score: 300, p_delivered: 5, p_won: true, p_stars: 2, p_duration: 100 }],
    ['loss before the timer ran out', { p_score: 300, p_delivered: 3, p_won: false, p_stars: 0, p_duration: 60 }],
    ['8 deliveries in 10 seconds', { p_score: 400, p_delivered: 8, p_won: true, p_stars: 2, p_duration: 10 }],
    ['stars do not match', { p_score: 300, p_delivered: 2, p_won: false, p_stars: 3, p_duration: 150 }],
    ['negative score', { p_score: -1, p_delivered: 1, p_won: false, p_stars: 0, p_duration: 150 }],
  ];
  for (const [name, c] of cases) {
    const r = await rpc('submit_run', { p_client_run_id: uuid(), ...c }, A.t);
    check(r.code === '22023', `rejects: ${name} (${r.code})`);
  }
  const fast = await rpc('submit_run', { p_client_run_id: uuid(), p_score: 100, p_delivered: 2, p_won: false, p_stars: 0, p_duration: 150 }, A.t);
  check(fast.code === '53400', 'rate limit: second shift within 20s rejected');
  const noNick = await rpc('submit_run', { p_client_run_id: uuid(), p_score: 100, p_delivered: 1, p_won: false, p_stars: 0, p_duration: 150 }, B.t);
  check(noNick.code === 'P0002', 'must choose a nickname before submitting');

  // ---------- reading ----------
  const runsA = await api('/rest/v1/runs?select=id,score', { method: 'GET', token: A.t });
  const runsB = await api('/rest/v1/runs?select=id,score', { method: 'GET', token: B.t });
  check(Array.isArray(runsA.data) && runsA.data.length === 1, 'player sees own run history');
  check(Array.isArray(runsB.data) && runsB.data.length === 0, "cannot see other players' runs");
  const hijack = await api(`/rest/v1/players?id=eq.${A.id}`, { method: 'PATCH', body: { nickname: 'Pwned' }, token: B.t, prefer: 'return=representation' });
  check(Array.isArray(hijack.data) && hijack.data.length === 0, 'cannot rename someone else');
  const prof = await rpc('get_my_profile', {}, A.t);
  check(prof.data && prof.data.games_played === 1 && prof.data.best_score === 420 && prof.data.total_delivered === 8 && prof.data.shifts_completed === 1 && !('id' in prof.data), 'stats updated by the server');
  const lb = await rpc('get_leaderboard', { p_limit: 100 }, A.t);
  const mine = Array.isArray(lb.data) && lb.data.find((r) => r.is_me);
  check(mine && mine.nickname === `TestBot A2 ${tag}` && mine.best_score === 420, 'leaderboard shows the player and marks their row');
  const anonProf = await rpc('get_my_profile', {});
  check(anonProf.status === 401 || anonProf.code === '42501', 'visitors cannot call get_my_profile');

  console.log(`\nTest users created (remove when done): ${A.id}, ${B.id}`);
  console.log(failed ? `\nsupabase.live: ${failed} check(s) FAILED` : '\nsupabase.live: ALL CHECKS PASSED');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('Live test crashed:', e); process.exit(1); });
