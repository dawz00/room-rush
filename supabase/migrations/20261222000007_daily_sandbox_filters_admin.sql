-- ROOM RUSH — 0007 Daily Challenge, Category Filters ("In My Home"), Admin Sandbox Mode, Admin Badges & Live Config

-- 1. Schema additions
alter table public.matches add column if not exists allowed_categories text[];
alter table public.match_players add column if not exists bot_name text;
alter table public.match_players add column if not exists bot_avatar text;

-- 2. Daily Challenge tables
create table if not exists public.daily_challenges (
  challenge_date date primary key,
  item_ids uuid[] not null,
  created_at timestamptz not null default now()
);

create table if not exists public.daily_runs (
  id uuid primary key default gen_random_uuid(),
  challenge_date date not null references public.daily_challenges(challenge_date) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  found_indices integer[] not null default '{}',
  item_times_ms jsonb not null default '{}',
  total_ms integer,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (challenge_date, user_id)
);
create index if not exists daily_runs_board_idx on public.daily_runs(challenge_date, total_ms asc nulls last);

alter table public.daily_challenges enable row level security;
alter table public.daily_runs enable row level security;

drop policy if exists daily_challenges_read on public.daily_challenges;
create policy daily_challenges_read on public.daily_challenges for select to authenticated using (true);

drop policy if exists daily_runs_read on public.daily_runs;
create policy daily_runs_read on public.daily_runs for select to authenticated using (true);

revoke insert, update, delete on public.daily_challenges, public.daily_runs from anon, authenticated;
grant select on public.daily_challenges, public.daily_runs to authenticated;
grant select, insert, update, delete on public.daily_challenges, public.daily_runs to service_role;

-- 3. Include server-derived is_admin badge in profile JSON helpers
create or replace function public.profile_to_json(p public.profiles) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id,
    'username', p.username,
    'display_name', p.display_name,
    'avatar', p.avatar,
    'language', p.language,
    'rating', p.rating,
    'best_rating', p.best_rating,
    'rank_tier', p.rank_tier,
    'matches_played', p.matches_played,
    'wins', p.wins,
    'losses', p.losses,
    'draws', p.draws,
    'current_streak', p.current_streak,
    'best_streak', p.best_streak,
    'items_found', p.items_found,
    'friend_code', p.friend_code,
    'is_test', p.is_test,
    'is_admin', public.is_admin(p.id),
    'settings', p.settings,
    'username_changed_at', p.username_changed_at,
    'created_at', p.created_at
  )
$$;

create or replace function public.public_player_json(p public.profiles, p_viewer uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id,
    'username', p.username,
    'display_name', p.display_name,
    'avatar', p.avatar,
    'rating', p.rating,
    'rank_tier', p.rank_tier,
    'wins', p.wins,
    'is_admin', public.is_admin(p.id),
    'is_friend', exists (
      select 1 from public.friendships f
      where f.status = 'accepted'
        and ((f.requester_id = p_viewer and f.receiver_id = p.id) or (f.receiver_id = p_viewer and f.requester_id = p.id))
    ),
    'online', p.last_seen_at > now() - interval '60 seconds'
  )
$$;

-- 4. Update pick_round_item to respect matches.allowed_categories
create or replace function public.pick_round_item(p_match_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_is_newcomer boolean;
  v_weights jsonb;
  v_allowed text[];
  v_item_id uuid;
begin
  select allowed_categories into v_allowed from public.matches where id = p_match_id;

  select exists (
    select 1 from public.match_players mp
    join public.profiles p on p.id = mp.user_id
    where mp.match_id = p_match_id
      and p.matches_played < public.cfg_num('newcomer_matches')::integer
  ) into v_is_newcomer;

  v_weights := case when v_is_newcomer
    then public.cfg('difficulty_weights_new')
    else public.cfg('difficulty_weights')
  end;

  with used_in_match as (
    select item_id from public.rounds where match_id = p_match_id
  ),
  recent_for_players as (
    select distinct r.item_id
    from public.rounds r
    join public.match_players mp on mp.match_id = r.match_id
    where mp.user_id in (select user_id from public.match_players where match_id = p_match_id and user_id is not null)
      and r.started_at > now() - interval '24 hours'
  ),
  candidates as (
    select i.id,
           greatest(0.05,
             i.selection_weight
             * coalesce((v_weights->>i.difficulty)::numeric, 0.5)
             * (1.0 / (1.0 + i.report_count * 0.5 + i.skip_count * 0.05))
             * (case when i.id in (select item_id from recent_for_players) then 0.25 else 1.0 end)
           ) as w
    from public.items i
    where i.active = true
      and i.id not in (select item_id from used_in_match)
      and (v_allowed is null or array_length(v_allowed, 1) is null or i.category = any(v_allowed))
  )
  select id into v_item_id
  from candidates
  order by -ln(greatest(random(), 0.000001)) / w
  limit 1;

  -- Fallback if selected categories ran out of unused items
  if v_item_id is null then
    select id into v_item_id from public.items
    where active = true
      and (v_allowed is null or array_length(v_allowed, 1) is null or category = any(v_allowed))
    order by random() limit 1;
  end if;
  if v_item_id is null then
    select id into v_item_id from public.items where active = true order by random() limit 1;
  end if;
  if v_item_id is null then raise exception 'NO_ACTIVE_ITEMS'; end if;

  update public.items set served_count = served_count + 1 where id = v_item_id;
  return v_item_id;
end $$;

-- 5. Update create_lobby with optional p_categories filter (backward-compatible default null)
drop function if exists public.create_lobby(text, boolean);
create or replace function public.create_lobby(
  p_mode text default '1v1',
  p_ranked boolean default true,
  p_categories text[] default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_need integer := public.mode_player_count(p_mode);
  v_p public.profiles;
  v_code text;
  v_match_id uuid;
  v_cats text[];
begin
  perform public.require_not_banned(v_uid);
  perform public.check_rate_limit('lobby:' || v_uid::text, 60, 15);
  if v_need is null then raise exception 'INVALID_MODE'; end if;

  select * into v_p from public.profiles where id = v_uid;
  if not found then raise exception 'PROFILE_INCOMPLETE'; end if;

  if exists (select 1 from public.match_players where user_id = v_uid and is_active) then
    raise exception 'ALREADY_IN_MATCH';
  end if;

  update public.matchmaking_queue set status = 'cancelled', updated_at = now()
  where user_id = v_uid and status = 'waiting';

  if p_categories is not null and array_length(p_categories, 1) > 0 then
    v_cats := p_categories;
  else
    v_cats := null;
  end if;

  v_code := public.gen_invite_code();
  insert into public.matches (
    mode, match_type, wants_rating, status, host_id, invite_code, max_players,
    player_one_id, lobby_expires_at, allowed_categories
  ) values (
    p_mode, 'friend', coalesce(p_ranked, true), 'lobby', v_uid, v_code, v_need,
    case when p_mode = '1v1' then v_uid else null end,
    now() + (public.cfg_num('invite_ttl_s') || ' seconds')::interval,
    v_cats
  ) returning id into v_match_id;

  insert into public.match_players (match_id, user_id, team, status, is_active, start_rating, last_seen_at)
  values (v_match_id, v_uid, 1, 'joined', true, v_p.rating, now());

  return jsonb_build_object('match_id', v_match_id, 'invite_code', v_code);
end $$;

-- 6. Update get_match_state to support sandbox bot rows (LEFT JOIN profiles) & allowed_categories & is_admin
create or replace function public.get_match_state(p_match_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_m public.matches;
  v_now timestamptz := clock_timestamp();
  v_players jsonb;
  v_rounds jsonb;
  v_cur_round jsonb := null;
  v_my_team integer;
  v_reactions jsonb;
begin
  select * into v_m from public.matches where id = p_match_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.is_match_participant(p_match_id, v_uid) and not public.is_admin(v_uid) then
    raise exception 'FORBIDDEN';
  end if;

  select team into v_my_team from public.match_players where match_id = p_match_id and user_id = v_uid;

  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', mp.user_id,
    'username', coalesce(p.username, lower(replace(coalesce(mp.bot_name, 'sandbox_bot'), ' ', '_'))),
    'display_name', coalesce(p.display_name, mp.bot_name, 'Sandbox Bot'),
    'avatar', coalesce(p.avatar, mp.bot_avatar, 'robot'),
    'rating', coalesce(p.rating, 1000),
    'rank_tier', coalesce(p.rank_tier, 'bronze'),
    'team', mp.team,
    'score', (
      select count(*) from public.rounds r2
      where r2.match_id = v_m.id and r2.status = 'completed' and r2.winner_team = mp.team
    ),
    'status', mp.status,
    'online', case when mp.user_id is null then true else mp.last_seen_at > v_now - interval '15 seconds' end,
    'skip_used', mp.skip_used,
    'start_rating', mp.start_rating,
    'end_rating', mp.end_rating,
    'rating_change', mp.rating_change,
    'result', mp.result,
    'placement', mp.placement,
    'is_me', mp.user_id = v_uid,
    'is_admin', case when mp.user_id is null then false else public.is_admin(mp.user_id) end,
    'is_bot', mp.user_id is null
  ) order by mp.team asc, mp.joined_at asc), '[]'::jsonb)
  into v_players
  from public.match_players mp
  left join public.profiles p on p.id = mp.user_id
  where mp.match_id = v_m.id;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', r.id,
      'round_number', r.round_number,
      'status', case when r.status = 'active' and v_now < r.started_at then 'countdown' else r.status end,
      'started_at', r.started_at,
      'deadline_at', r.deadline_at,
      'completed_at', r.completed_at,
      'item', case when r.status = 'completed' or v_now >= r.started_at then
        jsonb_build_object(
          'id', i.id, 'name_en', i.name_en, 'name_ru', i.name_ru,
          'icon', i.icon, 'category', i.category, 'difficulty', i.difficulty,
          'description', i.description
        )
      else null end,
      'winner_team', r.winner_team,
      'is_draw', r.is_draw,
      'results', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'user_id', mp2.user_id,
          'state', case
            when exists (select 1 from public.submissions s where s.round_id = r.id and s.user_id = mp2.user_id and s.verification_status = 'accepted') then 'found'
            when exists (select 1 from public.submissions s where s.round_id = r.id and s.user_id = mp2.user_id and s.verification_status = 'pending') then 'verifying'
            when (select count(*) from public.submissions s where s.round_id = r.id and s.user_id = mp2.user_id and s.verification_status in ('accepted','rejected')) >= public.cfg_num('max_attempts')::integer then 'out_of_attempts'
            when r.status = 'completed' then 'missed'
            else 'searching'
          end,
          'attempts', (select count(*) from public.submissions s where s.round_id = r.id and s.user_id = mp2.user_id and s.verification_status in ('accepted','rejected')),
          'effective_ms', case when r.status = 'completed' or mp2.user_id = v_uid then
            (select s.effective_ms from public.submissions s where s.round_id = r.id and s.user_id = mp2.user_id and s.verification_status = 'accepted' limit 1)
          else null end,
          'skip_requested', mp2.user_id = any(r.skip_votes)
        ) order by mp2.team asc, mp2.joined_at asc), '[]'::jsonb)
        from public.match_players mp2
        where mp2.match_id = v_m.id and mp2.user_id is not null
      )
    ) order by r.seq asc
  ), '[]'::jsonb)
  into v_rounds
  from public.rounds r
  join public.items i on i.id = r.item_id
  where r.match_id = v_m.id and r.status <> 'skipped';

  select elem into v_cur_round
  from jsonb_array_elements(v_rounds) elem
  order by (case when elem->>'status' in ('countdown','active') then 0 else 1 end),
           (elem->>'round_number')::integer desc
  limit 1;

  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', rx.user_id, 'code', rx.code, 'created_at', rx.created_at
  ) order by rx.created_at asc), '[]'::jsonb)
  into v_reactions
  from public.match_reactions rx
  where rx.match_id = v_m.id;

  return jsonb_build_object(
    'id', v_m.id,
    'mode', v_m.mode,
    'status', v_m.status,
    'match_type', v_m.match_type,
    'is_ranked', (v_m.wants_rating and not v_m.test_mode),
    'test_mode', v_m.test_mode,
    'invite_code', v_m.invite_code,
    'host_id', v_m.host_id,
    'allowed_categories', coalesce(to_jsonb(v_m.allowed_categories), '[]'::jsonb),
    'created_at', v_m.created_at,
    'started_at', v_m.started_at,
    'completed_at', v_m.completed_at,
    'winner_team', v_m.winner_team,
    'end_reason', v_m.end_reason,
    'max_players', v_m.max_players,
    'target_score', public.cfg_num('target_score')::integer,
    'round_seconds', public.cfg_num('round_seconds')::integer,
    'max_attempts', public.cfg_num('max_attempts')::integer,
    'players', v_players,
    'rounds', v_rounds,
    'current_round', v_cur_round,
    'my_team', v_my_team,
    'server_now', v_now,
    'reactions', v_reactions
  );
end $$;

-- 7. Update record_submission_internal & tick_match so sandbox bots (user_id is null) never block finalization or trigger forfeit
create or replace function public.record_submission_internal(
  p_round_id uuid,
  p_user_id uuid,
  p_storage_path text,
  p_image_sha256 text,
  p_captured_elapsed_ms integer,
  p_verification_status text,
  p_confidence numeric,
  p_detected_object text,
  p_reason_code text,
  p_rejection_reason text,
  p_provider text,
  p_provider_latency_ms integer,
  p_raw_result jsonb
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_r public.rounds;
  v_m public.matches;
  v_max_attempts integer := public.cfg_num('max_attempts')::integer;
  v_round_ms integer := public.cfg_num('round_seconds')::integer * 1000;
  v_tol_ms integer := public.cfg_num('capture_tolerance_ms')::integer;
  v_upload_grace_ms integer := public.cfg_num('upload_grace_ms')::integer;
  v_max_delay_ms integer := public.cfg_num('max_upload_delay_ms')::integer;
  v_attempts integer;
  v_server_elapsed integer;
  v_effective_ms integer;
  v_suspicious boolean := false;
  v_susp_reason text := null;
  v_sub_id uuid;
  v_status text := p_verification_status;
  v_reason text := p_reason_code;
  v_teams_remaining integer;
begin
  select * into v_r from public.rounds where id = p_round_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  select * into v_m from public.matches where id = v_r.match_id for update;
  if not found or not exists (select 1 from public.match_players where match_id = v_r.match_id and user_id = p_user_id) then
    raise exception 'FORBIDDEN';
  end if;

  if v_r.status <> 'active' or v_m.status <> 'active' then
    return jsonb_build_object(
      'status','rejected','reason_code','ROUND_CLOSED','message_key','verify_round_closed',
      'confidence',null,'detected_object',null,'effective_ms',null,
      'attempts_used', (select count(*) from public.submissions where round_id = p_round_id and user_id = p_user_id and verification_status in ('accepted','rejected')),
      'attempts_left', 0,'provider', p_provider
    );
  end if;

  if exists (select 1 from public.submissions where round_id = p_round_id and user_id = p_user_id and verification_status = 'accepted') then
    return jsonb_build_object(
      'status','rejected','reason_code','ALREADY_FOUND','message_key','verify_already_found',
      'confidence',null,'detected_object',null,'effective_ms',null,
      'attempts_used', (select count(*) from public.submissions where round_id = p_round_id and user_id = p_user_id and verification_status in ('accepted','rejected')),
      'attempts_left', 0,'provider', p_provider
    );
  end if;

  select count(*) into v_attempts
  from public.submissions
  where round_id = p_round_id and user_id = p_user_id and verification_status in ('accepted','rejected');

  if v_attempts >= v_max_attempts then
    return jsonb_build_object(
      'status','rejected','reason_code','NO_ATTEMPTS_LEFT','message_key','verify_no_attempts',
      'confidence',null,'detected_object',null,'effective_ms',null,
      'attempts_used', v_attempts,'attempts_left', 0,'provider', p_provider
    );
  end if;

  v_server_elapsed := greatest(0, (extract(epoch from (clock_timestamp() - v_r.started_at)) * 1000)::integer);
  if v_server_elapsed > v_round_ms + v_upload_grace_ms then
    return jsonb_build_object(
      'status','rejected','reason_code','ROUND_CLOSED','message_key','verify_round_closed',
      'confidence',null,'detected_object',null,'effective_ms',null,
      'attempts_used', v_attempts,'attempts_left', 0,'provider', p_provider
    );
  end if;

  if p_image_sha256 is not null and exists (
    select 1 from public.submissions
    where user_id = p_user_id and image_sha256 = p_image_sha256
      and verification_status in ('accepted','rejected')
  ) then
    v_status := 'rejected';
    v_reason := 'REPEATED_IMAGE';
    v_suspicious := true;
    v_susp_reason := 'duplicate_sha256';
  end if;

  if p_captured_elapsed_ms < 0 or p_captured_elapsed_ms > v_round_ms then
    v_suspicious := true;
    v_susp_reason := coalesce(v_susp_reason || ',', '') || 'elapsed_out_of_range';
    v_effective_ms := least(v_round_ms, v_server_elapsed);
  elsif p_captured_elapsed_ms > v_server_elapsed + v_tol_ms then
    v_suspicious := true;
    v_susp_reason := coalesce(v_susp_reason || ',', '') || 'client_ahead_of_server';
    v_effective_ms := least(v_round_ms, v_server_elapsed);
  elsif (v_server_elapsed - p_captured_elapsed_ms) > v_max_delay_ms then
    v_suspicious := true;
    v_susp_reason := coalesce(v_susp_reason || ',', '') || 'excessive_upload_delay';
    v_effective_ms := least(v_round_ms, v_server_elapsed);
  else
    v_effective_ms := greatest(100, least(v_round_ms, p_captured_elapsed_ms));
  end if;

  if v_status in ('accepted','rejected') then
    v_attempts := v_attempts + 1;
  end if;

  insert into public.submissions (
    round_id, match_id, user_id, item_id, storage_path, image_sha256,
    captured_elapsed_ms, server_elapsed_ms, effective_ms,
    verified_at, verification_status, verification_confidence,
    detected_object, reason_code, rejection_reason,
    provider, provider_latency_ms, raw_result, attempts_count,
    suspicious, suspicious_reason
  ) values (
    p_round_id, v_r.match_id, p_user_id, v_r.item_id, p_storage_path, p_image_sha256,
    greatest(0, p_captured_elapsed_ms), v_server_elapsed,
    case when v_status = 'accepted' then v_effective_ms else null end,
    now(), v_status, p_confidence,
    p_detected_object, v_reason, p_rejection_reason,
    p_provider, p_provider_latency_ms, p_raw_result, v_attempts,
    v_suspicious, v_susp_reason
  ) returning id into v_sub_id;

  if p_provider = 'mock' then
    update public.matches set test_mode = true where id = v_r.match_id;
  end if;

  if v_status in ('accepted','rejected') then
    update public.profiles
    set total_attempts = total_attempts + 1,
        accepted_attempts = accepted_attempts + (case when v_status = 'accepted' then 1 else 0 end),
        items_found = items_found + (case when v_status = 'accepted' then 1 else 0 end),
        total_find_ms = total_find_ms + (case when v_status = 'accepted' then v_effective_ms else 0 end),
        fastest_find_ms = case when v_status = 'accepted' then least(coalesce(fastest_find_ms, v_effective_ms), v_effective_ms) else fastest_find_ms end
    where id = p_user_id;

    insert into public.player_item_stats (
      user_id, item_id, found_count, attempts_count, total_find_ms, average_find_time, best_find_time
    ) values (
      p_user_id, v_r.item_id,
      case when v_status = 'accepted' then 1 else 0 end,
      1,
      case when v_status = 'accepted' then v_effective_ms else 0 end,
      case when v_status = 'accepted' then v_effective_ms else null end,
      case when v_status = 'accepted' then v_effective_ms else null end
    )
    on conflict (user_id, item_id) do update set
      found_count = public.player_item_stats.found_count + (case when v_status = 'accepted' then 1 else 0 end),
      attempts_count = public.player_item_stats.attempts_count + 1,
      total_find_ms = public.player_item_stats.total_find_ms + (case when v_status = 'accepted' then v_effective_ms else 0 end),
      average_find_time = case
        when (public.player_item_stats.found_count + (case when v_status = 'accepted' then 1 else 0 end)) > 0
        then ((public.player_item_stats.total_find_ms + (case when v_status = 'accepted' then v_effective_ms else 0 end))
              / (public.player_item_stats.found_count + (case when v_status = 'accepted' then 1 else 0 end)))::integer
        else null
      end,
      best_find_time = case
        when v_status = 'accepted' then least(coalesce(public.player_item_stats.best_find_time, v_effective_ms), v_effective_ms)
        else public.player_item_stats.best_find_time
      end,
      updated_at = now();
  end if;

  -- Only wait for human teams (sandbox bots with user_id is null do not stall rounds)
  select count(*) into v_teams_remaining
  from (
    select mp.team
    from public.match_players mp
    where mp.match_id = v_r.match_id and mp.user_id is not null and mp.status in ('joined','active')
    group by mp.team
    having not bool_or(exists (
      select 1 from public.submissions s
      where s.round_id = p_round_id and s.user_id = mp.user_id and s.verification_status = 'accepted'
    ))
    and bool_or((
      select count(*) from public.submissions s
      where s.round_id = p_round_id and s.user_id = mp.user_id and s.verification_status in ('accepted','rejected')
    ) < v_max_attempts)
  ) rem;

  if v_teams_remaining = 0 then
    perform public.finalize_round_internal(p_round_id);
  else
    perform public.emit_broadcast('match:' || v_r.match_id::text, 'state', jsonb_build_object('reason','submission_updated','round_id',p_round_id));
  end if;

  return jsonb_build_object(
    'status', v_status,
    'reason_code', v_reason,
    'message_key', case v_reason
      when 'MATCH' then 'verify_accepted'
      when 'WRONG_OBJECT' then 'verify_wrong_object'
      when 'LOW_IMAGE_QUALITY' then 'verify_low_quality'
      when 'OBJECT_NOT_VISIBLE' then 'verify_not_visible'
      when 'MULTIPLE_OBJECTS' then 'verify_multiple_objects'
      when 'UNCERTAIN' then 'verify_uncertain'
      when 'SCREEN_OR_PRINT_DETECTED' then 'verify_screen_detected'
      when 'REPEATED_IMAGE' then 'verify_repeated_image'
      when 'UNSAFE_IMAGE' then 'verify_unsafe'
      else 'verify_error'
    end,
    'confidence', p_confidence,
    'detected_object', p_detected_object,
    'effective_ms', case when v_status = 'accepted' then v_effective_ms else null end,
    'attempts_used', v_attempts,
    'attempts_left', greatest(0, v_max_attempts - v_attempts),
    'provider', p_provider
  );
end $$;

revoke execute on function public.record_submission_internal(uuid,uuid,text,text,integer,text,numeric,text,text,text,text,integer,jsonb) from public, anon, authenticated;
grant execute on function public.record_submission_internal(uuid,uuid,text,text,integer,text,numeric,text,text,text,text,integer,jsonb) to service_role;

create or replace function public.tick_match(p_match_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_m public.matches;
  v_r public.rounds;
  v_grace_s integer := public.cfg_num('reconnect_grace_s')::integer;
  v_verify_grace_ms integer := public.cfg_num('verify_grace_ms')::integer;
  v_has_pending boolean;
  v_disc_team integer;
begin
  select * into v_m from public.matches where id = p_match_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.is_match_participant(p_match_id, v_uid) and not public.is_admin(v_uid) then
    raise exception 'FORBIDDEN';
  end if;

  if v_m.status = 'active' then
    select * into v_r from public.rounds where match_id = p_match_id and status = 'active' order by seq desc limit 1;
    if found and clock_timestamp() > v_r.deadline_at then
      select exists (
        select 1 from public.submissions
        where round_id = v_r.id and verification_status = 'pending'
      ) into v_has_pending;

      if (not v_has_pending) or clock_timestamp() > (v_r.deadline_at + (v_verify_grace_ms || ' milliseconds')::interval) then
        perform public.finalize_round_internal(v_r.id);
      end if;
    end if;

    -- Disconnect forfeit only applies to real multiplayer matches (skip sandbox bot matches)
    select * into v_m from public.matches where id = p_match_id;
    if v_m.status = 'active' and v_m.started_at is not null
       and not exists (select 1 from public.match_players where match_id = p_match_id and user_id is null)
       and clock_timestamp() > v_m.started_at + (v_grace_s || ' seconds')::interval then
      select mp.team into v_disc_team
      from public.match_players mp
      where mp.match_id = p_match_id and mp.user_id is not null
      group by mp.team
      having bool_and(mp.last_seen_at < clock_timestamp() - (v_grace_s || ' seconds')::interval)
      limit 1;

      if v_disc_team is not null and exists (
        select 1 from public.match_players
        where match_id = p_match_id and user_id is not null and team <> v_disc_team
          and last_seen_at >= clock_timestamp() - (v_grace_s || ' seconds')::interval
      ) then
        update public.match_players set status = 'forfeited'
        where match_id = p_match_id and team = v_disc_team;
        perform public.finalize_match_internal(p_match_id, 'forfeit', v_disc_team);
      end if;
    end if;
  end if;

  return public.get_match_state(p_match_id);
end $$;

-- 8. Admin Sandbox & Live Config RPCs
create or replace function public.admin_create_sandbox_match(
  p_mode text default '1v1',
  p_categories text[] default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_admin();
  v_need integer := public.mode_player_count(p_mode);
  v_p public.profiles;
  v_match_id uuid;
  v_cats text[];
  i integer;
  v_bots text[] := ARRAY['Bot Nova', 'Bot Pixel', 'Bot Echo'];
  v_avatars text[] := ARRAY['robot', 'alien', 'owl'];
begin
  if v_need is null then raise exception 'INVALID_MODE'; end if;
  select * into v_p from public.profiles where id = v_uid;
  if not found then raise exception 'PROFILE_INCOMPLETE'; end if;

  -- Close any previous active sandbox/test match owned by this admin so they can jump straight in
  update public.matches set status = 'cancelled', completed_at = now()
  where id in (
    select mp.match_id from public.match_players mp
    join public.matches m on m.id = mp.match_id
    where mp.user_id = v_uid and mp.is_active = true and m.test_mode = true
  );
  update public.match_players set is_active = false
  where user_id = v_uid and is_active = true
    and match_id in (select id from public.matches where status = 'cancelled');

  if exists (select 1 from public.match_players where user_id = v_uid and is_active = true) then
    raise exception 'ALREADY_IN_MATCH';
  end if;

  if p_categories is not null and array_length(p_categories, 1) > 0 then
    v_cats := p_categories;
  else
    v_cats := null;
  end if;

  insert into public.matches (
    mode, match_type, wants_rating, test_mode, status, host_id, max_players,
    player_one_id, allowed_categories
  ) values (
    p_mode, 'friend', false, true, 'starting', v_uid, v_need,
    case when p_mode = '1v1' then v_uid else null end,
    v_cats
  ) returning id into v_match_id;

  insert into public.match_players (match_id, user_id, team, status, is_active, start_rating, last_seen_at)
  values (v_match_id, v_uid, 1, 'active', true, v_p.rating, now());

  for i in 1..(v_need - 1) loop
    insert into public.match_players (match_id, user_id, team, status, is_active, start_rating, bot_name, bot_avatar)
    values (
      v_match_id,
      null,
      public.assign_team_for_slot(p_mode, i),
      'active',
      false,
      1000,
      v_bots[i],
      v_avatars[i]
    );
  end loop;

  perform public.start_next_round_internal(v_match_id, 2000, null);
  return jsonb_build_object('match_id', v_match_id);
end $$;

create or replace function public.admin_force_next_round(p_match_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_admin();
  v_m public.matches;
  v_r public.rounds;
begin
  select * into v_m from public.matches where id = p_match_id for update;
  if not found or not v_m.test_mode then raise exception 'FORBIDDEN'; end if;

  select * into v_r from public.rounds where match_id = p_match_id and status = 'active' order by seq desc limit 1 for update;
  if found then
    update public.rounds set status = 'skipped', completed_at = now() where id = v_r.id;
    perform public.start_next_round_internal(p_match_id, 1500, v_r.round_number);
  end if;

  return public.get_match_state(p_match_id);
end $$;

create or replace function public.admin_list_config() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'key', key, 'value', value, 'description', description, 'updated_at', updated_at
    ) order by key asc)
    from public.app_config
    where key in ('round_seconds','target_score','regular_rounds','max_rounds','max_attempts','tie_threshold_ms','accept_confidence','uncertain_confidence','reconnect_grace_s')
  ), '[]'::jsonb);
end $$;

create or replace function public.admin_update_config(p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if p_key not in ('round_seconds','target_score','regular_rounds','max_rounds','max_attempts','tie_threshold_ms','accept_confidence','uncertain_confidence','reconnect_grace_s') then
    raise exception 'BAD_REQUEST';
  end if;
  update public.app_config set value = p_value, updated_at = now() where key = p_key;
end $$;

-- 9. Daily Challenge RPCs (3 fixed daily items + streak + daily leaderboard)
create or replace function public.ensure_daily_challenge_internal(p_date date) returns uuid[]
language plpgsql security definer set search_path = public as $$
declare
  v_items uuid[];
  v_prev uuid[];
  v_easy uuid;
  v_med uuid;
  v_third uuid;
begin
  select item_ids into v_items from public.daily_challenges where challenge_date = p_date;
  if v_items is not null then return v_items; end if;

  perform pg_advisory_xact_lock(hashtext('rr_daily_' || p_date::text));
  select item_ids into v_items from public.daily_challenges where challenge_date = p_date;
  if v_items is not null then return v_items; end if;

  select coalesce(item_ids, '{}') into v_prev from public.daily_challenges where challenge_date = p_date - 1;

  select id into v_easy from public.items
  where active = true and difficulty = 'easy' and not (id = any(v_prev))
  order by random() limit 1;

  select id into v_med from public.items
  where active = true and difficulty in ('easy','medium') and id <> v_easy and not (id = any(v_prev))
  order by random() limit 1;

  select id into v_third from public.items
  where active = true and difficulty in ('medium','hard') and id not in (v_easy, v_med) and not (id = any(v_prev))
  order by random() limit 1;

  v_items := array_remove(array[v_easy, v_med, v_third], null);
  insert into public.daily_challenges (challenge_date, item_ids) values (p_date, v_items) on conflict do nothing;
  select item_ids into v_items from public.daily_challenges where challenge_date = p_date;
  return v_items;
end $$;

create or replace function public.get_daily_challenge() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_today date := (now() at time zone 'utc')::date;
  v_item_ids uuid[];
  v_items jsonb;
  v_run public.daily_runs;
  v_streak integer := 0;
  v_check date := v_today;
  v_board jsonb;
begin
  v_item_ids := public.ensure_daily_challenge_internal(v_today);

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id, 'name_en', i.name_en, 'name_ru', i.name_ru,
    'icon', i.icon, 'category', i.category, 'difficulty', i.difficulty,
    'description', i.description
  ) order by u.ord), '[]'::jsonb)
  into v_items
  from unnest(v_item_ids) with ordinality as u(id, ord)
  join public.items i on i.id = u.id;

  select * into v_run from public.daily_runs where challenge_date = v_today and user_id = v_uid;

  -- Compute consecutive days streak (starting from today if completed, else yesterday)
  if v_run.completed_at is null then
    v_check := v_today - 1;
  end if;
  while exists (select 1 from public.daily_runs where user_id = v_uid and challenge_date = v_check and completed_at is not null) loop
    v_streak := v_streak + 1;
    v_check := v_check - 1;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object(
    'rank', rk,
    'user_id', user_id,
    'username', username,
    'display_name', display_name,
    'avatar', avatar,
    'rank_tier', rank_tier,
    'is_admin', is_adm,
    'total_ms', total_ms,
    'is_me', user_id = v_uid
  ) order by rk asc), '[]'::jsonb)
  into v_board
  from (
    select
      row_number() over (order by dr.total_ms asc, dr.completed_at asc)::integer as rk,
      p.id as user_id, p.username, p.display_name, p.avatar, p.rank_tier,
      public.is_admin(p.id) as is_adm, dr.total_ms
    from public.daily_runs dr
    join public.profiles p on p.id = dr.user_id
    where dr.challenge_date = v_today
      and dr.completed_at is not null
      and dr.total_ms is not null
      and p.banned_at is null
    order by dr.total_ms asc, dr.completed_at asc
    limit 25
  ) t;

  return jsonb_build_object(
    'challenge_date', v_today,
    'items', v_items,
    'my_run', case when v_run.id is not null then jsonb_build_object(
      'found_indices', coalesce(to_jsonb(v_run.found_indices), '[]'::jsonb),
      'item_times_ms', coalesce(v_run.item_times_ms, '{}'::jsonb),
      'total_ms', v_run.total_ms,
      'completed_at', v_run.completed_at
    ) else jsonb_build_object(
      'found_indices', '[]'::jsonb,
      'item_times_ms', '{}'::jsonb,
      'total_ms', null,
      'completed_at', null
    ) end,
    'daily_streak', v_streak,
    'leaderboard', v_board
  );
end $$;

create or replace function public.record_daily_submission_internal(
  p_challenge_date date,
  p_item_index integer,
  p_user_id uuid,
  p_item_id uuid,
  p_elapsed_ms integer,
  p_accepted boolean
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_run public.daily_runs;
  v_found integer[];
  v_times jsonb;
  v_total integer := null;
  v_done timestamptz := null;
  v_clamped integer := greatest(300, least(300000, coalesce(p_elapsed_ms, 1000)));
begin
  if not p_accepted then
    return jsonb_build_object('updated', false);
  end if;

  insert into public.daily_runs (challenge_date, user_id)
  values (p_challenge_date, p_user_id)
  on conflict (challenge_date, user_id) do nothing;

  select * into v_run from public.daily_runs where challenge_date = p_challenge_date and user_id = p_user_id for update;

  v_found := coalesce(v_run.found_indices, '{}');
  v_times := coalesce(v_run.item_times_ms, '{}'::jsonb);

  if not (p_item_index = any(v_found)) then
    v_found := array_append(v_found, p_item_index);
    v_times := v_times || jsonb_build_object(p_item_index::text, v_clamped);

    if array_length(v_found, 1) >= 3 then
      v_total := coalesce((v_times->>'0')::integer, 0) + coalesce((v_times->>'1')::integer, 0) + coalesce((v_times->>'2')::integer, 0);
      v_done := coalesce(v_run.completed_at, now());
    end if;

    update public.daily_runs
    set found_indices = v_found,
        item_times_ms = v_times,
        total_ms = coalesce(v_total, total_ms),
        completed_at = coalesce(v_done, completed_at)
    where id = v_run.id;

    -- Credit item stats
    update public.profiles
    set items_found = items_found + 1,
        total_attempts = total_attempts + 1,
        accepted_attempts = accepted_attempts + 1
    where id = p_user_id;

    insert into public.player_item_stats (user_id, item_id, found_count, attempts_count, total_find_ms, average_find_time, best_find_time)
    values (p_user_id, p_item_id, 1, 1, v_clamped, v_clamped, v_clamped)
    on conflict (user_id, item_id) do update set
      found_count = public.player_item_stats.found_count + 1,
      attempts_count = public.player_item_stats.attempts_count + 1,
      total_find_ms = public.player_item_stats.total_find_ms + v_clamped,
      best_find_time = least(coalesce(public.player_item_stats.best_find_time, v_clamped), v_clamped),
      updated_at = now();
  end if;

  return jsonb_build_object('updated', true, 'total_ms', v_total, 'completed', v_done is not null);
end $$;

revoke execute on function public.record_daily_submission_internal(date,integer,uuid,uuid,integer,boolean) from public, anon, authenticated;
grant execute on function public.record_daily_submission_internal(date,integer,uuid,uuid,integer,boolean) to service_role;

-- Update leaderboard to include is_admin tag too
create or replace function public.get_leaderboard(
  p_scope text default 'global', p_offset integer default 0, p_limit integer default 50, p_search text default null
) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_q text := lower(trim(regexp_replace(coalesce(p_search, ''), '^@', '')));
  v_lim integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_off integer := greatest(coalesce(p_offset, 0), 0);
begin
  if p_scope = 'weekly' then
    return coalesce((
      with weekly as (
        select rh.user_id, sum(rh.change_amount)::integer as wpts
        from public.rating_history rh
        where rh.created_at >= now() - interval '7 days'
        group by rh.user_id
      ),
      ranked as (
        select
          row_number() over (order by coalesce(w.wpts, 0) desc, p.rating desc, p.wins desc)::integer as rk,
          p.id, p.username, p.display_name, p.avatar, p.rank_tier, p.rating, p.wins,
          coalesce(w.wpts, 0) as weekly_points
        from public.profiles p
        join weekly w on w.user_id = p.id
        where p.is_test = false and p.banned_at is null
      )
      select jsonb_agg(jsonb_build_object(
        'rank', rk, 'user_id', id, 'username', username, 'display_name', display_name,
        'avatar', avatar, 'rank_tier', rank_tier, 'rating', rating, 'wins', wins,
        'weekly_points', weekly_points, 'is_me', id = v_uid, 'is_admin', public.is_admin(id)
      ) order by rk asc)
      from (
        select * from ranked
        where (v_q = '' or username like v_q || '%' or lower(display_name) like '%' || v_q || '%')
        order by rk asc limit v_lim offset v_off
      ) t
    ), '[]'::jsonb);
  elsif p_scope = 'friends' then
    return coalesce((
      with allowed as (
        select v_uid as id
        union
        select case when f.requester_id = v_uid then f.receiver_id else f.requester_id end
        from public.friendships f
        where f.status = 'accepted' and (f.requester_id = v_uid or f.receiver_id = v_uid)
      ),
      ranked as (
        select
          row_number() over (order by p.rating desc, p.wins desc, p.created_at asc)::integer as rk,
          p.id, p.username, p.display_name, p.avatar, p.rank_tier, p.rating, p.wins
        from public.profiles p join allowed a on a.id = p.id where p.banned_at is null
      )
      select jsonb_agg(jsonb_build_object(
        'rank', rk, 'user_id', id, 'username', username, 'display_name', display_name,
        'avatar', avatar, 'rank_tier', rank_tier, 'rating', rating, 'wins', wins,
        'is_me', id = v_uid, 'is_admin', public.is_admin(id)
      ) order by rk asc)
      from (
        select * from ranked
        where (v_q = '' or username like v_q || '%' or lower(display_name) like '%' || v_q || '%')
        order by rk asc limit v_lim offset v_off
      ) t
    ), '[]'::jsonb);
  else
    return coalesce((
      with ranked as (
        select
          row_number() over (order by p.rating desc, p.wins desc, p.created_at asc)::integer as rk,
          p.id, p.username, p.display_name, p.avatar, p.rank_tier, p.rating, p.wins
        from public.profiles p where p.is_test = false and p.banned_at is null
      )
      select jsonb_agg(jsonb_build_object(
        'rank', rk, 'user_id', id, 'username', username, 'display_name', display_name,
        'avatar', avatar, 'rank_tier', rank_tier, 'rating', rating, 'wins', wins,
        'is_me', id = v_uid, 'is_admin', public.is_admin(id)
      ) order by rk asc)
      from (
        select * from ranked
        where (v_q = '' or username like v_q || '%' or lower(display_name) like '%' || v_q || '%')
        order by rk asc limit v_lim offset v_off
      ) t
    ), '[]'::jsonb);
  end if;
end $$;
