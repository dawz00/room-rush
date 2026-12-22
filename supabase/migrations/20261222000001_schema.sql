-- ROOM RUSH — 0001 schema
-- Server is the single source of truth. Clients never write game tables directly:
-- every mutation goes through SECURITY DEFINER functions (see later migrations).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Central configuration (all tunables live here, editable by admins only)
-- ---------------------------------------------------------------------------
create table public.app_config (
  key text primary key,
  value jsonb not null,
  description text,
  updated_at timestamptz not null default now()
);

insert into public.app_config (key, value, description) values
  ('round_seconds',          '45',    'Seconds to find an item'),
  ('target_score',           '3',     'Round wins needed to win a match'),
  ('regular_rounds',         '5',     'Regular rounds before overtime'),
  ('max_rounds',             '7',     'Hard cap incl. overtime'),
  ('max_attempts',           '3',     'Photo attempts per player per round'),
  ('tie_threshold_ms',       '750',   'Times closer than this = round draw'),
  ('countdown_ms',           '4000',  'Lead time before an item is revealed (VS/3-2-1)'),
  ('between_rounds_ms',      '6000',  'Result screen + countdown between rounds'),
  ('upload_grace_ms',        '4000',  'Photos captured before deadline may arrive this late'),
  ('verify_grace_ms',        '20000', 'Wait this long after deadline for in-flight verifications'),
  ('capture_tolerance_ms',   '1500',  'Allowed client clock jitter on captured_elapsed_ms'),
  ('max_upload_delay_ms',    '20000', 'Max gap between capture and server receipt'),
  ('reconnect_grace_s',      '15',    'Seconds without heartbeat before technical forfeit'),
  ('accept_confidence',      '0.75',  'AI confidence needed to accept'),
  ('uncertain_confidence',   '0.45',  'Between this and accept -> ask for a clearer photo'),
  ('start_rating',           '1000',  'Initial rating'),
  ('k_factor',               '32',    'Elo K'),
  ('k_factor_provisional',   '48',    'Elo K for first N matches'),
  ('provisional_matches',    '10',    'Matches using provisional K'),
  ('same_pair_rated_per_day','3',     'Anti-boosting: rated friend matches per pair per day'),
  ('invite_ttl_s',           '600',   'Lobby invite lifetime'),
  ('photo_retention_days',   '30',    'Raw photos are deleted after this'),
  ('rank_tiers', '[{"tier":"rookie","min":0},{"tier":"bronze","min":900},{"tier":"silver","min":1100},{"tier":"gold","min":1300},{"tier":"platinum","min":1500},{"tier":"diamond","min":1700},{"tier":"master","min":1900}]', 'Division thresholds'),
  ('difficulty_weights_new', '{"easy":1.0,"medium":0.6,"hard":0.0}', 'Item difficulty multipliers for newcomers'),
  ('difficulty_weights',     '{"easy":1.0,"medium":0.8,"hard":0.25}', 'Item difficulty multipliers'),
  ('newcomer_matches',       '5',     'Players below this many matches get easier items');

create or replace function public.cfg_num(p_key text) returns numeric
language sql stable security definer set search_path = public as $$
  select (value #>> '{}')::numeric from public.app_config where key = p_key
$$;

create or replace function public.cfg(p_key text) returns jsonb
language sql stable security definer set search_path = public as $$
  select value from public.app_config where key = p_key
$$;

-- ---------------------------------------------------------------------------
-- Users
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null check (char_length(display_name) between 1 and 32),
  avatar text not null default 'fox',
  avatar_url text,
  language text not null default 'en' check (language in ('en','ru')),
  rating integer not null default 1000,
  best_rating integer not null default 1000,
  rank_tier text not null default 'bronze',
  matches_played integer not null default 0,
  rated_matches integer not null default 0,
  wins integer not null default 0,
  losses integer not null default 0,
  draws integer not null default 0,
  current_streak integer not null default 0,
  best_streak integer not null default 0,
  items_found integer not null default 0,
  total_find_ms bigint not null default 0,
  fastest_find_ms integer,
  total_attempts integer not null default 0,
  accepted_attempts integer not null default 0,
  friend_code text not null unique default upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)),
  settings jsonb not null default '{"sound":true,"haptics":true,"private_profile":false,"notif_friend":true,"notif_invite":true,"notif_match":true,"notif_achievement":true}',
  is_test boolean not null default false,
  banned_at timestamptz,
  last_seen_at timestamptz not null default now(),
  username_changed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_rating_idx on public.profiles (rating desc, wins desc);
create index profiles_username_trgm_idx on public.profiles (username text_pattern_ops);

-- Admin rights are granted only server-side (SQL / service role). No client policy.
create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.push_tokens (
  token text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform text,
  updated_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens(user_id);

-- ---------------------------------------------------------------------------
-- Items
-- ---------------------------------------------------------------------------
create table public.items (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_en text not null,
  name_ru text not null,
  category text not null check (category in ('kitchen','living_room','bedroom','bathroom','office','cleaning','electronics','accessories','storage')),
  difficulty text not null check (difficulty in ('easy','medium','hard')),
  aliases text[] not null default '{}',
  not_aliases text[] not null default '{}',
  description text not null default '',
  verification_prompt text not null default '',
  active boolean not null default true,
  selection_weight numeric not null default 1 check (selection_weight >= 0),
  icon text not null default '📦',
  skip_count integer not null default 0,
  served_count integer not null default 0,
  report_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index items_active_idx on public.items (active, difficulty);

-- ---------------------------------------------------------------------------
-- Matchmaking & matches
-- ---------------------------------------------------------------------------
create table public.matchmaking_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  mode text not null check (mode in ('1v1','2v2','ffa3','ffa4')),
  rating integer not null,
  queued_at timestamptz not null default now(),
  status text not null default 'waiting' check (status in ('waiting','matched','cancelled')),
  match_id uuid,
  updated_at timestamptz not null default now()
);
create unique index queue_one_waiting_per_user on public.matchmaking_queue(user_id) where status = 'waiting';
create index queue_waiting_idx on public.matchmaking_queue(mode, status, rating);

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  mode text not null check (mode in ('1v1','2v2','ffa3','ffa4')),
  match_type text not null check (match_type in ('ranked','friend')),
  wants_rating boolean not null default true,
  status text not null default 'lobby' check (status in ('lobby','starting','active','completed','cancelled')),
  host_id uuid references public.profiles(id) on delete set null,
  invite_code text unique,
  max_players integer not null,
  -- legacy 1v1 convenience columns (filled for 1v1)
  player_one_id uuid references public.profiles(id) on delete set null,
  player_two_id uuid references public.profiles(id) on delete set null,
  player_one_score integer not null default 0,
  player_two_score integer not null default 0,
  winner_id uuid references public.profiles(id) on delete set null,
  winner_team integer,
  end_reason text,
  test_mode boolean not null default false,
  rated boolean not null default false,
  started_at timestamptz,
  completed_at timestamptz,
  lobby_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index matches_status_idx on public.matches(status);
create index matches_completed_idx on public.matches(completed_at desc);

create table public.match_players (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  team integer not null check (team between 1 and 4),
  status text not null default 'joined' check (status in ('joined','active','left','forfeited')),
  is_active boolean not null default true,  -- true while the match is not finished
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  skip_used boolean not null default false,
  start_rating integer,
  end_rating integer,
  rating_change integer,
  final_score integer not null default 0,
  placement integer,
  result text check (result in ('win','loss','draw')),
  unique (match_id, user_id)
);
-- one active match per user (atomic guard against double assignment)
create unique index match_players_one_active on public.match_players(user_id) where is_active;
create index match_players_user_idx on public.match_players(user_id, joined_at desc);

create table public.match_invites (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  from_user uuid not null references public.profiles(id) on delete cascade,
  to_user uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','declined','expired')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (match_id, to_user)
);
create index match_invites_to_idx on public.match_invites(to_user, status);

create table public.rounds (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  round_number integer not null,
  seq integer not null,
  item_id uuid not null references public.items(id),
  status text not null default 'active' check (status in ('active','completed','skipped')),
  started_at timestamptz not null,
  deadline_at timestamptz not null,
  completed_at timestamptz,
  winner_id uuid references public.profiles(id) on delete set null,
  winner_team integer,
  is_draw boolean not null default false,
  skip_votes uuid[] not null default '{}',
  unique (match_id, seq)
);
create unique index rounds_number_unique on public.rounds(match_id, round_number) where status <> 'skipped';
create index rounds_active_idx on public.rounds(status, deadline_at);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.rounds(id) on delete cascade,
  match_id uuid not null references public.matches(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  item_id uuid not null references public.items(id),
  storage_path text,
  image_sha256 text,
  captured_elapsed_ms integer not null,
  server_elapsed_ms integer not null,
  effective_ms integer,
  server_received_at timestamptz not null default now(),
  verified_at timestamptz,
  verification_status text not null default 'pending' check (verification_status in ('pending','accepted','rejected','error')),
  verification_confidence numeric,
  detected_object text,
  reason_code text,
  rejection_reason text,
  provider text,
  provider_latency_ms integer,
  raw_result jsonb,
  attempts_count integer not null default 1,  -- attempt number within the round
  suspicious boolean not null default false,
  suspicious_reason text,
  photo_deleted_at timestamptz,
  created_at timestamptz not null default now()
);
create index submissions_round_user_idx on public.submissions(round_id, user_id);
create index submissions_hash_idx on public.submissions(user_id, image_sha256);
create index submissions_created_idx on public.submissions(created_at);
create unique index submissions_one_accept on public.submissions(round_id, user_id) where verification_status = 'accepted';

create table public.match_reactions (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  code text not null check (code in ('gg','nice_game','rematch','close_match','well_played')),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Rating & stats
-- ---------------------------------------------------------------------------
create table public.rating_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  match_id uuid references public.matches(id) on delete set null,
  old_rating integer not null,
  new_rating integer not null,
  change_amount integer not null,
  created_at timestamptz not null default now(),
  unique (user_id, match_id)
);
create index rating_history_user_idx on public.rating_history(user_id, created_at desc);
create index rating_history_created_idx on public.rating_history(created_at);

create table public.player_item_stats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  rounds_played integer not null default 0,
  found_count integer not null default 0,
  win_count integer not null default 0,
  attempts_count integer not null default 0,
  total_find_ms bigint not null default 0,
  average_find_time integer,
  best_find_time integer,
  updated_at timestamptz not null default now(),
  unique (user_id, item_id)
);

create table public.achievements (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  title_ru text not null,
  description text not null,
  description_ru text not null,
  icon text not null,
  sort integer not null default 0
);

create table public.user_achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  achievement_id uuid not null references public.achievements(id) on delete cascade,
  match_id uuid references public.matches(id) on delete set null,
  unlocked_at timestamptz not null default now(),
  unique (user_id, achievement_id)
);

-- ---------------------------------------------------------------------------
-- Social
-- ---------------------------------------------------------------------------
create table public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (requester_id <> receiver_id)
);
create unique index friendships_pair_unique on public.friendships (least(requester_id, receiver_id), greatest(requester_id, receiver_id));
create index friendships_receiver_idx on public.friendships(receiver_id, status);

create table public.blocked_users (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_user_id)
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles(id) on delete set null,
  reported_user_id uuid references public.profiles(id) on delete set null,
  match_id uuid references public.matches(id) on delete set null,
  reason text not null check (reason in ('cheating','inappropriate_photo','offensive_name','harassment','other')),
  details text check (char_length(details) <= 1000),
  status text not null default 'open' check (status in ('open','reviewing','resolved','dismissed')),
  created_at timestamptz not null default now()
);
create index reports_status_idx on public.reports(status, created_at desc);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title text not null,
  body text not null,
  payload jsonb not null default '{}',
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications(user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Ops
-- ---------------------------------------------------------------------------
create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (key, window_start)
);

create table public.analytics_events (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles(id) on delete set null,
  name text not null,
  props jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index analytics_events_name_idx on public.analytics_events(name, created_at);

-- updated_at helper
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
create trigger items_touch before update on public.items for each row execute function public.touch_updated_at();
create trigger matches_touch before update on public.matches for each row execute function public.touch_updated_at();
