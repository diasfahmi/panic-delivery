-- Rollback for 20261205000001_player_backend.sql. DESTRUCTIVE: deletes all players and runs.
-- Run only on purpose (Supabase dashboard -> SQL editor), never automatically.
drop function if exists public.get_my_profile();
drop function if exists public.get_leaderboard(integer);
drop function if exists public.submit_run(uuid, integer, integer, boolean, integer, numeric, integer, integer, integer, integer, text);
drop function if exists public.player_rank(uuid);
drop table if exists public.runs;
drop table if exists public.players;
drop function if exists public.set_updated_at();
