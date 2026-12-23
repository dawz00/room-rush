-- ROOM RUSH — 0012 v1.6.1 Performance indexes for instant queries on leaderboard, clubs, daily, and match runtime

create index if not exists idx_profiles_lb_active
  on public.profiles (rating desc, wins desc, created_at asc)
  where is_test = false and banned_at is null;

create index if not exists idx_match_players_lookup
  on public.match_players (match_id, user_id, team);

create index if not exists idx_match_players_active_user
  on public.match_players (user_id)
  where is_active = true;

create index if not exists idx_rounds_match_status_seq
  on public.rounds (match_id, status, seq desc);

create index if not exists idx_submissions_round_user_status
  on public.submissions (round_id, user_id, verification_status);

create index if not exists idx_submissions_user_day
  on public.submissions (user_id, created_at desc)
  where verification_status = 'accepted';

create index if not exists idx_daily_runs_ranking
  on public.daily_runs (challenge_date, total_ms asc, completed_at asc)
  where completed_at is not null and total_ms is not null;

create index if not exists idx_club_members_club
  on public.club_members (club_id, user_id);

analyze public.profiles;
analyze public.matches;
analyze public.match_players;
analyze public.rounds;
analyze public.submissions;
analyze public.rating_history;
analyze public.player_item_stats;
analyze public.daily_runs;
analyze public.clubs;
analyze public.club_members;
