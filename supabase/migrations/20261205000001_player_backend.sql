-- PANIC DELIVERY backend v1: anonymous players, run history, validated score submission, leaderboard.
--
-- Security model
--   * Players sign in anonymously (Supabase Auth). auth.uid() identifies them.
--   * players: everyone may READ (leaderboard). A player may INSERT/UPDATE only their own row and
--     only the nickname column (column-level grants + RLS). Stats can't be written directly.
--   * runs: a player may READ only their own runs. Nobody may INSERT directly.
--   * The only write path for scores is public.submit_run(), which validates plausibility,
--     rate-limits, is idempotent per client_run_id, and updates stats in the same transaction.

-- ---------------------------------------------------------------- tables
create table public.players (
  id               uuid primary key references auth.users (id) on delete cascade,
  nickname         text not null
                   check (char_length(nickname) between 3 and 16
                          and nickname ~ '^[A-Za-z0-9][A-Za-z0-9 _.-]*$'),
  games_played     integer  not null default 0 check (games_played >= 0),
  shifts_completed integer  not null default 0 check (shifts_completed >= 0),
  total_delivered  integer  not null default 0 check (total_delivered >= 0),
  best_score       integer  not null default 0 check (best_score >= 0),
  best_delivered   smallint not null default 0 check (best_delivered between 0 and 12),
  best_stars       smallint not null default 0 check (best_stars between 0 and 3),
  best_score_at    timestamptz,
  last_run_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
comment on table public.players is 'One row per anonymous player: nickname + lifetime stats (stats written only by submit_run).';

-- Leaderboard order: best score, earlier achiever wins ties. Only players who finished a shift.
create index players_leaderboard_idx on public.players (best_score desc, best_score_at asc) where games_played > 0;

create table public.runs (
  id            bigint generated always as identity primary key,
  player_id     uuid not null references public.players (id) on delete cascade,
  client_run_id uuid not null,
  score         integer  not null check (score between 0 and 50000),
  delivered     smallint not null check (delivered between 0 and 12),
  won           boolean  not null,
  stars         smallint not null check (stars between 0 and 3),
  duration_s    numeric(6, 2) not null check (duration_s between 0 and 160),
  crashes       integer  not null default 0 check (crashes between 0 and 5000),
  near_misses   integer  not null default 0 check (near_misses between 0 and 1000),
  max_combo     integer  not null default 0 check (max_combo between 0 and 1000),
  destroyed     smallint not null default 0 check (destroyed between 0 and 100),
  game_version  text     not null default '2' check (char_length(game_version) <= 16),
  created_at    timestamptz not null default now(),
  constraint runs_player_client_run_key unique (player_id, client_run_id) -- retries are idempotent
);
comment on table public.runs is 'Finished shifts. Inserted only by public.submit_run().';

-- Own-history lookups and the rate-limit check. (The unique key above also covers player_id FK lookups.)
create index runs_player_created_idx on public.runs (player_id, created_at desc);

-- ---------------------------------------------------------------- updated_at trigger
create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger players_set_updated_at before update on public.players
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- privileges + RLS
alter table public.players enable row level security;
alter table public.runs enable row level security;

-- Supabase grants broad table privileges to API roles by default: start from nothing.
revoke all on public.players, public.runs from anon, authenticated;

grant select on public.players to anon, authenticated;
grant insert (id, nickname), update (nickname) on public.players to authenticated;
grant select on public.runs to authenticated;

create policy players_read_all on public.players
  for select to anon, authenticated using (true);
create policy players_insert_own on public.players
  for insert to authenticated with check ((select auth.uid()) = id);
create policy players_update_own on public.players
  for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy runs_read_own on public.runs
  for select to authenticated using ((select auth.uid()) = player_id);

-- ---------------------------------------------------------------- rank helper
create function public.player_rank(p_player uuid) returns bigint
language sql stable security invoker set search_path = '' as $$
  select case when me.games_played = 0 then null else (
    select count(*) + 1 from public.players o
    where o.games_played > 0
      and (o.best_score > me.best_score
           or (o.best_score = me.best_score and o.best_score_at < me.best_score_at))
  ) end
  from public.players me where me.id = p_player;
$$;

-- ---------------------------------------------------------------- submit_run
-- Plausibility rules mirror the game (8-package goal, 150s shift, score formula caps).
-- Scores are computed in the browser, so this cannot stop a determined cheater; it rejects
-- impossible values, rate-limits, and keeps stats consistent.
create function public.submit_run(
  p_client_run_id uuid,
  p_score         integer,
  p_delivered     integer,
  p_won           boolean,
  p_stars         integer,
  p_duration      numeric,
  p_crashes       integer default 0,
  p_near_misses   integer default 0,
  p_max_combo     integer default 0,
  p_destroyed     integer default 0,
  p_game_version  text    default '2'
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid      uuid := auth.uid();
  v_player   public.players;
  v_max      integer;
  v_new_best boolean;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  select * into v_player from public.players where id = v_uid for update;
  if not found then
    raise exception 'choose a nickname first' using errcode = 'P0002';
  end if;

  -- Same run sent again (offline retry): succeed without counting it twice.
  if exists (select 1 from public.runs where player_id = v_uid and client_run_id = p_client_run_id) then
    return jsonb_build_object('ok', true, 'duplicate', true, 'best_score', v_player.best_score,
                              'new_best', false, 'rank', public.player_rank(v_uid));
  end if;

  -- Basic shape.
  if p_client_run_id is null or p_score is null or p_delivered is null or p_won is null
     or p_stars is null or p_duration is null
     or p_score < 0 or p_delivered not between 0 and 12 or p_stars not between 0 and 3
     or p_duration not between 0 and 155
     or coalesce(p_crashes, 0) < 0 or coalesce(p_near_misses, 0) < 0
     or coalesce(p_max_combo, 0) < 0 or coalesce(p_destroyed, 0) < 0 then
    raise exception 'invalid run: bad values' using errcode = '22023';
  end if;

  -- Game rules: a win means the 8-package goal; a loss only happens when the 150s timer runs out.
  if p_won and p_delivered < 8 then
    raise exception 'invalid run: win needs 8 deliveries' using errcode = '22023';
  end if;
  if not p_won and (p_delivered >= 8 or p_duration < 145) then
    raise exception 'invalid run: lost shifts last the full shift' using errcode = '22023';
  end if;
  if p_won and p_stars < 2 or not p_won and p_stars <> (case when p_delivered >= 4 then 1 else 0 end) then
    raise exception 'invalid run: stars do not match result' using errcode = '22023';
  end if;
  -- Physical limits: a delivery takes at least ~3s; near misses can't be more than ~3 per second.
  if p_duration < p_delivered * 3 or coalesce(p_near_misses, 0) > p_duration * 3 then
    raise exception 'invalid run: too fast' using errcode = '22023';
  end if;

  -- Score cap: per delivery (100 + 150 condition + 120 speed + 150 type bonus) x2 streak x2 combo
  -- ~= 2080, stunts <= 300 per near miss, plus up to 1500 time bonus. Generous on purpose.
  v_max := p_delivered * 2200 + coalesce(p_near_misses, 0) * 300 + 2000;
  if p_score > v_max then
    raise exception 'invalid run: score not plausible' using errcode = '22023';
  end if;

  -- Rate limit: one finished shift per 20 seconds per player.
  if v_player.last_run_at is not null and v_player.last_run_at > now() - interval '20 seconds' then
    raise exception 'too many submissions, try again shortly' using errcode = '53400';
  end if;

  insert into public.runs (player_id, client_run_id, score, delivered, won, stars, duration_s,
                           crashes, near_misses, max_combo, destroyed, game_version)
  values (v_uid, p_client_run_id, p_score, p_delivered, p_won, p_stars, round(p_duration, 2),
          coalesce(p_crashes, 0), coalesce(p_near_misses, 0), coalesce(p_max_combo, 0),
          coalesce(p_destroyed, 0), left(coalesce(p_game_version, '2'), 16));

  v_new_best := p_score > v_player.best_score;
  update public.players set
    games_played     = games_played + 1,
    shifts_completed = shifts_completed + (case when p_won then 1 else 0 end),
    total_delivered  = total_delivered + p_delivered,
    best_score       = greatest(best_score, p_score),
    best_score_at    = case when v_new_best then now() else best_score_at end,
    best_delivered   = greatest(best_delivered, p_delivered),
    best_stars       = greatest(best_stars, p_stars),
    last_run_at      = now()
  where id = v_uid;

  return jsonb_build_object('ok', true, 'duplicate', false, 'new_best', v_new_best,
                            'best_score', greatest(v_player.best_score, p_score),
                            'rank', public.player_rank(v_uid));
end $$;

-- ---------------------------------------------------------------- read APIs
create function public.get_leaderboard(p_limit integer default 20)
returns table (rank bigint, nickname text, best_score integer, total_delivered integer,
               best_delivered smallint, best_stars smallint, games_played integer, is_me boolean)
language sql stable security invoker set search_path = '' as $$
  select row_number() over (order by p.best_score desc, p.best_score_at asc) as rank,
         p.nickname, p.best_score, p.total_delivered, p.best_delivered, p.best_stars, p.games_played,
         p.id = (select auth.uid()) as is_me
  from public.players p
  where p.games_played > 0
  order by p.best_score desc, p.best_score_at asc
  limit least(greatest(coalesce(p_limit, 20), 1), 100);
$$;

create function public.get_my_profile() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select to_jsonb(p) - 'id' || jsonb_build_object('rank', public.player_rank(p.id))
  from public.players p where p.id = (select auth.uid());
$$;

-- Function privileges: nothing for PUBLIC/anon by default; open exactly what the game needs.
revoke all on function public.submit_run(uuid, integer, integer, boolean, integer, numeric, integer, integer, integer, integer, text) from public, anon;
grant execute on function public.submit_run(uuid, integer, integer, boolean, integer, numeric, integer, integer, integer, integer, text) to authenticated;
revoke all on function public.get_leaderboard(integer) from public;
grant execute on function public.get_leaderboard(integer) to anon, authenticated;
revoke all on function public.get_my_profile() from public, anon;
grant execute on function public.get_my_profile() to authenticated;
revoke all on function public.player_rank(uuid) from public, anon;
grant execute on function public.player_rank(uuid) to authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;
