-- ROOM RUSH — 0003 Core Game, Matchmaking, Lobby, Elo, Achievements & Submission RPCs

-- ---------------------------------------------------------------------------
-- Pure / internal helpers
-- ---------------------------------------------------------------------------
create or replace function public.server_time() returns bigint
language sql stable security definer set search_path = public as $$
  select (extract(epoch from clock_timestamp()) * 1000)::bigint
$$;

create or replace function public.tier_for_rating(p_rating integer) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (
      select elem->>'tier'
      from jsonb_array_elements(public.cfg('rank_tiers')) elem
      where p_rating >= (elem->>'min')::integer
      order by (elem->>'min')::integer desc
      limit 1
    ),
    'rookie'
  )
$$;

create or replace function public.mode_player_count(p_mode text) returns integer
language sql immutable as $$
  select case p_mode
    when '1v1'  then 2
    when '2v2'  then 4
    when 'ffa3' then 3
    when 'ffa4' then 4
    else null
  end
$$;

create or replace function public.assign_team_for_slot(p_mode text, p_slot integer) returns integer
language sql immutable as $$
  select case p_mode
    when '1v1'  then p_slot + 1             -- 0->1, 1->2
    when '2v2'  then (p_slot % 2) + 1       -- 0->1, 1->2, 2->1, 3->2
    when 'ffa3' then p_slot + 1             -- 0->1, 1->2, 2->3
    when 'ffa4' then p_slot + 1             -- 0->1, 1->2, 2->3, 3->4
    else 1
  end
$$;

create or replace function public.gen_invite_code() returns text
language plpgsql volatile set search_path = public as $$
declare
  v_chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
  i integer;
begin
  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_chars, 1 + floor(random() * length(v_chars))::integer, 1);
    end loop;
    exit when not exists (select 1 from public.matches where invite_code = v_code and status in ('lobby','starting','active'));
  end loop;
  return v_code;
end $$;

create or replace function public.check_rate_limit(p_key text, p_window_s integer, p_max integer)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_bucket timestamptz;
  v_hits integer;
begin
  v_bucket := to_timestamp(floor(extract(epoch from now()) / p_window_s) * p_window_s);
  insert into public.rate_limits (key, window_start, hits)
  values (p_key, v_bucket, 1)
  on conflict (key, window_start) do update set hits = public.rate_limits.hits + 1
  returning hits into v_hits;
  if v_hits > p_max then
    raise exception 'RATE_LIMITED';
  end if;
end $$;

create or replace function public.require_auth() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  return v_uid;
end $$;

create or replace function public.require_not_banned(p_uid uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if exists (select 1 from public.profiles where id = p_uid and banned_at is not null) then
    raise exception 'BANNED';
  end if;
end $$;

create or replace function public.are_blocked(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.blocked_users
    where (blocker_id = p_a and blocked_user_id = p_b)
       or (blocker_id = p_b and blocked_user_id = p_a)
  )
$$;

create or replace function public.notify_user(
  p_user_id uuid, p_type text, p_title text, p_body text, p_payload jsonb default '{}'
) returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, type, title, body, payload)
  values (p_user_id, p_type, p_title, p_body, coalesce(p_payload, '{}'::jsonb));
$$;

-- Safe Realtime broadcast emitter (no-op if realtime.send is unavailable locally)
create or replace function public.emit_broadcast(p_topic text, p_event text, p_payload jsonb default '{}')
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'realtime' and p.proname = 'send'
  ) then
    execute 'select realtime.send($1, $2, $3, true)' using p_payload, p_event, p_topic;
  end if;
exception when others then
  -- Never fail game transactions because realtime broadcast could not deliver
  null;
end $$;

create or replace function public.profile_to_json(p public.profiles) returns jsonb
language sql immutable as $$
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
    'settings', p.settings,
    'username_changed_at', p.username_changed_at,
    'created_at', p.created_at
  )
$$;

-- ---------------------------------------------------------------------------
-- Profile & Auth RPCs
-- ---------------------------------------------------------------------------
create or replace function public.get_my_profile() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_p public.profiles;
begin
  select * into v_p from public.profiles where id = v_uid;
  if not found then return null; end if;
  return public.profile_to_json(v_p);
end $$;

create or replace function public.complete_profile(
  p_username text, p_display_name text, p_avatar text default 'fox', p_language text default 'en'
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_username text := lower(trim(regexp_replace(coalesce(p_username,''), '^@', '')));
  v_name text := trim(coalesce(p_display_name,''));
  v_lang text := case when p_language in ('en','ru') then p_language else 'en' end;
  v_avatar text := coalesce(nullif(trim(p_avatar), ''), 'fox');
  v_start_rating integer := public.cfg_num('start_rating')::integer;
  v_p public.profiles;
begin
  if v_username !~ '^[a-z0-9_]{3,20}$' then raise exception 'INVALID_USERNAME'; end if;
  if char_length(v_name) < 1 or char_length(v_name) > 32 then raise exception 'INVALID_DISPLAY_NAME'; end if;
  if exists (select 1 from public.profiles where username = v_username and id <> v_uid) then
    raise exception 'USERNAME_TAKEN';
  end if;

  insert into public.profiles (id, username, display_name, avatar, language, rating, best_rating, rank_tier)
  values (v_uid, v_username, v_name, v_avatar, v_lang, v_start_rating, v_start_rating, public.tier_for_rating(v_start_rating))
  on conflict (id) do nothing;

  select * into v_p from public.profiles where id = v_uid;
  return public.profile_to_json(v_p);
end $$;

create or replace function public.update_profile(
  p_display_name text default null,
  p_avatar text default null,
  p_language text default null,
  p_username text default null,
  p_settings jsonb default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_p public.profiles;
  v_new_username text;
begin
  select * into v_p from public.profiles where id = v_uid for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  if p_username is not null then
    v_new_username := lower(trim(regexp_replace(p_username, '^@', '')));
    if v_new_username <> v_p.username then
      if v_new_username !~ '^[a-z0-9_]{3,20}$' then raise exception 'INVALID_USERNAME'; end if;
      if v_p.username_changed_at is not null and v_p.username_changed_at > now() - interval '30 days' then
        raise exception 'USERNAME_COOLDOWN';
      end if;
      if exists (select 1 from public.profiles where username = v_new_username and id <> v_uid) then
        raise exception 'USERNAME_TAKEN';
      end if;
      v_p.username := v_new_username;
      v_p.username_changed_at := now();
    end if;
  end if;

  if p_display_name is not null then
    if char_length(trim(p_display_name)) < 1 or char_length(trim(p_display_name)) > 32 then
      raise exception 'INVALID_DISPLAY_NAME';
    end if;
    v_p.display_name := trim(p_display_name);
  end if;

  if p_avatar is not null and char_length(trim(p_avatar)) between 1 and 32 then
    v_p.avatar := trim(p_avatar);
  end if;

  if p_language is not null then
    if p_language not in ('en','ru') then raise exception 'INVALID_LANGUAGE'; end if;
    v_p.language := p_language;
  end if;

  if p_settings is not null then
    v_p.settings := coalesce(v_p.settings, '{}'::jsonb) || p_settings;
  end if;

  update public.profiles
  set username = v_p.username,
      username_changed_at = v_p.username_changed_at,
      display_name = v_p.display_name,
      avatar = v_p.avatar,
      language = v_p.language,
      settings = v_p.settings
  where id = v_uid
  returning * into v_p;

  return public.profile_to_json(v_p);
end $$;

create or replace function public.heartbeat(p_match_id uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public.require_auth();
begin
  update public.profiles set last_seen_at = now() where id = v_uid;
  if p_match_id is not null then
    update public.match_players
    set last_seen_at = now(),
        status = case when status = 'joined' then 'active' else status end
    where match_id = p_match_id and user_id = v_uid and status in ('joined','active');
  end if;
end $$;

create or replace function public.register_push_token(p_token text, p_platform text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public.require_auth();
begin
  if p_token is null or char_length(p_token) < 8 then raise exception 'BAD_REQUEST'; end if;
  insert into public.push_tokens (token, user_id, platform, updated_at)
  values (p_token, v_uid, p_platform, now())
  on conflict (token) do update set user_id = v_uid, platform = excluded.platform, updated_at = now();
end $$;

create or replace function public.am_i_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin(auth.uid())
$$;

-- ---------------------------------------------------------------------------
-- Item selection & round/match engine
-- ---------------------------------------------------------------------------
create or replace function public.pick_round_item(p_match_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_is_newcomer boolean;
  v_weights jsonb;
  v_item_id uuid;
begin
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

  -- Prefer items not used in this match and not seen recently by its players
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
  )
  select id into v_item_id
  from candidates
  order by -ln(greatest(random(), 0.000001)) / w
  limit 1;

  -- Fallback if every item was already used in this match
  if v_item_id is null then
    select id into v_item_id from public.items where active = true order by random() limit 1;
  end if;
  if v_item_id is null then raise exception 'NO_ACTIVE_ITEMS'; end if;

  update public.items set served_count = served_count + 1 where id = v_item_id;
  return v_item_id;
end $$;

create or replace function public.start_next_round_internal(
  p_match_id uuid, p_lead_ms integer default null, p_override_round_number integer default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_lead integer := coalesce(p_lead_ms, public.cfg_num('countdown_ms')::integer);
  v_round_sec integer := public.cfg_num('round_seconds')::integer;
  v_seq integer;
  v_round_num integer;
  v_item_id uuid;
  v_started timestamptz;
  v_round_id uuid;
begin
  select coalesce(max(seq), 0) + 1 into v_seq from public.rounds where match_id = p_match_id;
  if p_override_round_number is not null then
    v_round_num := p_override_round_number;
  else
    select coalesce(max(round_number), 0) + 1 into v_round_num
    from public.rounds where match_id = p_match_id and status <> 'skipped';
  end if;

  v_item_id := public.pick_round_item(p_match_id);
  v_started := clock_timestamp() + (v_lead || ' milliseconds')::interval;

  insert into public.rounds (match_id, round_number, seq, item_id, status, started_at, deadline_at)
  values (p_match_id, v_round_num, v_seq, v_item_id, 'active', v_started, v_started + (v_round_sec || ' seconds')::interval)
  returning id into v_round_id;

  update public.matches
  set status = 'active',
      started_at = coalesce(started_at, v_started)
  where id = p_match_id;

  perform public.emit_broadcast('match:' || p_match_id::text, 'state', jsonb_build_object('reason','round_started','round_id',v_round_id));
  return v_round_id;
end $$;

create or replace function public.unlock_achievement_internal(
  p_user_id uuid, p_code text, p_match_id uuid default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_ach public.achievements;
  v_inserted integer;
begin
  select * into v_ach from public.achievements where code = p_code;
  if not found then return; end if;

  insert into public.user_achievements (user_id, achievement_id, match_id)
  values (p_user_id, v_ach.id, p_match_id)
  on conflict (user_id, achievement_id) do nothing;
  get diagnostics v_inserted = row_count;

  if v_inserted > 0 then
    perform public.notify_user(
      p_user_id,
      'achievement',
      'Achievement unlocked!',
      v_ach.icon || ' ' || v_ach.title,
      jsonb_build_object('code', v_ach.code, 'match_id', p_match_id)
    );
    perform public.emit_broadcast('user:' || p_user_id::text, 'notification', jsonb_build_object('type','achievement','code',v_ach.code));
  end if;
end $$;

create or replace function public.evaluate_achievements_internal(p_match_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_mp record;
  v_p public.profiles;
  v_has_fast boolean;
  v_clean_win boolean;
  v_comeback boolean;
  v_kitchen_wins integer;
  v_office_wins integer;
  v_running_me integer;
  v_running_opp integer;
  v_trailed_0_2 boolean;
  v_r record;
begin
  for v_mp in select * from public.match_players where match_id = p_match_id and user_id is not null loop
    select * into v_p from public.profiles where id = v_mp.user_id;
    if not found then continue; end if;

    if v_p.wins >= 1 then perform public.unlock_achievement_internal(v_p.id, 'first_win', p_match_id); end if;
    if v_p.wins >= 5 then perform public.unlock_achievement_internal(v_p.id, 'wins_5', p_match_id); end if;
    if v_p.current_streak >= 10 or v_p.best_streak >= 10 then
      perform public.unlock_achievement_internal(v_p.id, 'streak_10', p_match_id);
    end if;
    if v_p.items_found >= 100 then perform public.unlock_achievement_internal(v_p.id, 'items_100', p_match_id); end if;

    -- Fast finder: found an item in under 5 seconds in this match
    select exists (
      select 1 from public.submissions
      where match_id = p_match_id and user_id = v_p.id
        and verification_status = 'accepted' and effective_ms < 5000
    ) into v_has_fast;
    if v_has_fast then perform public.unlock_achievement_internal(v_p.id, 'fast_finder', p_match_id); end if;

    -- Perfect match: won with zero rejected attempts and zero lost rounds
    if v_mp.result = 'win' then
      v_clean_win := not exists (
        select 1 from public.rounds r
        where r.match_id = p_match_id and r.status = 'completed'
          and r.winner_team is not null and r.winner_team <> v_mp.team
      ) and not exists (
        select 1 from public.submissions s
        where s.match_id = p_match_id and s.user_id = v_p.id and s.verification_status = 'rejected'
      );
      if v_clean_win then perform public.unlock_achievement_internal(v_p.id, 'perfect_match', p_match_id); end if;

      -- Comeback winner: trailed by 2+ round wins at some point and won the match
      v_running_me := 0; v_running_opp := 0; v_trailed_0_2 := false;
      for v_r in
        select winner_team from public.rounds
        where match_id = p_match_id and status = 'completed'
        order by round_number asc
      loop
        if v_r.winner_team = v_mp.team then v_running_me := v_running_me + 1;
        elsif v_r.winner_team is not null then v_running_opp := v_running_opp + 1;
        end if;
        if v_running_me = 0 and v_running_opp >= 2 then v_trailed_0_2 := true; end if;
      end loop;
      v_comeback := v_trailed_0_2;
      if v_comeback then perform public.unlock_achievement_internal(v_p.id, 'comeback_winner', p_match_id); end if;
    end if;

    -- Category experts: 10+ items found in category
    select coalesce(sum(pis.found_count), 0) into v_kitchen_wins
    from public.player_item_stats pis join public.items i on i.id = pis.item_id
    where pis.user_id = v_p.id and i.category = 'kitchen';
    if v_kitchen_wins >= 10 then perform public.unlock_achievement_internal(v_p.id, 'kitchen_expert', p_match_id); end if;

    select coalesce(sum(pis.found_count), 0) into v_office_wins
    from public.player_item_stats pis join public.items i on i.id = pis.item_id
    where pis.user_id = v_p.id and i.category = 'office';
    if v_office_wins >= 10 then perform public.unlock_achievement_internal(v_p.id, 'office_expert', p_match_id); end if;
  end loop;
end $$;

create or replace function public.finalize_match_internal(
  p_match_id uuid, p_end_reason text default 'normal', p_forfeit_team integer default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_m public.matches;
  v_teams integer[];
  v_team integer;
  v_team_scores jsonb := '{}'::jsonb;
  v_top_score integer := -1;
  v_top_teams integer[] := '{}';
  v_winner_team integer := null;
  v_rated boolean := false;
  v_pair_count integer;
  v_k numeric;
  v_mp record;
  v_opp_team integer;
  v_opp_avg numeric;
  v_exp numeric;
  v_act numeric;
  v_sum_delta numeric;
  v_opp_count integer;
  v_old_r integer;
  v_new_r integer;
  v_delta integer;
  v_res text;
  v_placement integer;
  v_my_score integer;
  v_opp_score integer;
  v_rated_matches integer;
  v_p public.profiles;
  v_p1 uuid;
  v_p2 uuid;
  v_p1_score integer := 0;
  v_p2_score integer := 0;
  v_winner_user uuid := null;
begin
  select * into v_m from public.matches where id = p_match_id for update;
  if not found or v_m.status in ('completed','cancelled') then return; end if;

  -- Close any still-active round so match cannot linger
  update public.rounds
  set status = 'completed', completed_at = coalesce(completed_at, now())
  where match_id = p_match_id and status = 'active';

  -- Build distinct teams list
  select array_agg(distinct team order by team) into v_teams
  from public.match_players where match_id = p_match_id;

  -- Compute score per team from completed rounds
  foreach v_team in array v_teams loop
    select count(*) into v_my_score
    from public.rounds
    where match_id = p_match_id and status = 'completed' and winner_team = v_team;
    v_team_scores := v_team_scores || jsonb_build_object(v_team::text, v_my_score);
  end loop;

  if p_end_reason = 'forfeit' and p_forfeit_team is not null then
    -- Pick surviving team with highest score (or lowest team id != forfeit team)
    select t into v_winner_team
    from unnest(v_teams) t
    where t <> p_forfeit_team
    order by (v_team_scores->>t::text)::integer desc, t asc
    limit 1;
  else
    foreach v_team in array v_teams loop
      v_my_score := (v_team_scores->>v_team::text)::integer;
      if v_my_score > v_top_score then
        v_top_score := v_my_score;
        v_top_teams := array[v_team];
      elsif v_my_score = v_top_score then
        v_top_teams := v_top_teams || v_team;
      end if;
    end loop;

    if array_length(v_top_teams, 1) = 1 then
      v_winner_team := v_top_teams[1];
    else
      v_winner_team := null;
    end if;
  end if;

  -- Anti-boosting check for friend matches (max N rated matches between same pair per day)
  v_rated := (v_m.wants_rating = true and v_m.test_mode = false and array_length(v_teams, 1) >= 2);
  if v_rated and v_m.match_type = 'friend' and v_m.mode = '1v1' then
    select count(distinct m2.id) into v_pair_count
    from public.matches m2
    where m2.id <> p_match_id
      and m2.rated = true
      and m2.status = 'completed'
      and m2.completed_at > now() - interval '24 hours'
      and exists (select 1 from public.match_players a where a.match_id = m2.id and a.user_id = v_m.player_one_id)
      and exists (select 1 from public.match_players b where b.match_id = m2.id and b.user_id = v_m.player_two_id);
    if v_pair_count >= public.cfg_num('same_pair_rated_per_day')::integer then
      v_rated := false;
    end if;
  end if;

  -- Update 1v1 convenience columns
  if v_m.mode = '1v1' then
    v_p1 := v_m.player_one_id;
    v_p2 := v_m.player_two_id;
    v_p1_score := coalesce((v_team_scores->>'1')::integer, 0);
    v_p2_score := coalesce((v_team_scores->>'2')::integer, 0);
    if v_winner_team is not null then
      select user_id into v_winner_user from public.match_players where match_id = p_match_id and team = v_winner_team limit 1;
    end if;
  end if;

  -- Compute per-player results & pairwise multi-team Elo
  for v_mp in
    select mp.*, p.rating as cur_rating, p.rated_matches as cur_rated_matches
    from public.match_players mp
    join public.profiles p on p.id = mp.user_id
    where mp.match_id = p_match_id
  loop
    v_my_score := coalesce((v_team_scores->>v_mp.team::text)::integer, 0);
    v_old_r := coalesce(v_mp.start_rating, v_mp.cur_rating);

    -- Placement among teams (1 = best)
    if p_end_reason = 'forfeit' and v_mp.team = p_forfeit_team then
      v_placement := array_length(v_teams, 1);
      v_res := 'loss';
    elsif v_winner_team is not null and v_mp.team = v_winner_team then
      v_placement := 1;
      v_res := 'win';
    elsif v_winner_team is null then
      -- Check if tied for first or strictly behind
      if v_mp.team = any(v_top_teams) then
        v_placement := 1;
        v_res := 'draw';
      else
        select 1 + count(*) into v_placement
        from unnest(v_teams) t
        where (v_team_scores->>t::text)::integer > v_my_score;
        v_res := 'loss';
      end if;
    else
      select 1 + count(*) into v_placement
      from unnest(v_teams) t
      where (v_team_scores->>t::text)::integer > v_my_score;
      v_res := 'loss';
    end if;

    v_delta := 0;
    v_new_r := v_old_r;
    if v_rated then
      v_rated_matches := v_mp.cur_rated_matches;
      v_k := case when v_rated_matches < public.cfg_num('provisional_matches')::integer
        then public.cfg_num('k_factor_provisional')
        else public.cfg_num('k_factor')
      end;

      v_sum_delta := 0;
      v_opp_count := 0;
      foreach v_opp_team in array v_teams loop
        if v_opp_team = v_mp.team then continue; end if;
        select avg(coalesce(mp2.start_rating, p2.rating)) into v_opp_avg
        from public.match_players mp2
        join public.profiles p2 on p2.id = mp2.user_id
        where mp2.match_id = p_match_id and mp2.team = v_opp_team;
        if v_opp_avg is null then continue; end if;

        v_opp_score := coalesce((v_team_scores->>v_opp_team::text)::integer, 0);
        if p_end_reason = 'forfeit' and v_opp_team = p_forfeit_team then
          v_act := 1.0;
        elsif p_end_reason = 'forfeit' and v_mp.team = p_forfeit_team then
          v_act := 0.0;
        elsif v_my_score > v_opp_score then
          v_act := 1.0;
        elsif v_my_score = v_opp_score then
          v_act := 0.5;
        else
          v_act := 0.0;
        end if;

        v_exp := 1.0 / (1.0 + power(10.0, (v_opp_avg - v_old_r) / 400.0));
        v_sum_delta := v_sum_delta + (v_act - v_exp);
        v_opp_count := v_opp_count + 1;
      end loop;

      if v_opp_count > 0 then
        v_delta := round(v_k * (v_sum_delta / v_opp_count))::integer;
        v_new_r := greatest(100, v_old_r + v_delta);
        v_delta := v_new_r - v_old_r;
      end if;
    end if;

    update public.match_players
    set start_rating = v_old_r,
        end_rating = v_new_r,
        rating_change = v_delta,
        final_score = v_my_score,
        placement = v_placement,
        result = v_res,
        is_active = false
    where id = v_mp.id;

    -- Update profile aggregates
    select * into v_p from public.profiles where id = v_mp.user_id for update;
    if found then
      update public.profiles
      set rating = case when v_rated then v_new_r else rating end,
          best_rating = case when v_rated then greatest(best_rating, v_new_r) else best_rating end,
          rank_tier = case when v_rated then public.tier_for_rating(v_new_r) else rank_tier end,
          matches_played = matches_played + 1,
          rated_matches = rated_matches + (case when v_rated then 1 else 0 end),
          wins = wins + (case when v_res = 'win' then 1 else 0 end),
          losses = losses + (case when v_res = 'loss' then 1 else 0 end),
          draws = draws + (case when v_res = 'draw' then 1 else 0 end),
          current_streak = case when v_res = 'win' then current_streak + 1 else 0 end,
          best_streak = case when v_res = 'win' then greatest(best_streak, current_streak + 1) else best_streak end
      where id = v_mp.user_id;

      if v_rated then
        insert into public.rating_history (user_id, match_id, old_rating, new_rating, change_amount)
        values (v_mp.user_id, p_match_id, v_old_r, v_new_r, v_delta)
        on conflict (user_id, match_id) do nothing;
      end if;
    end if;
  end loop;

  update public.matches
  set status = 'completed',
      completed_at = now(),
      winner_team = v_winner_team,
      winner_id = v_winner_user,
      player_one_score = v_p1_score,
      player_two_score = v_p2_score,
      end_reason = p_end_reason,
      rated = v_rated
  where id = p_match_id;

  -- Evaluate achievements after stats updated
  perform public.evaluate_achievements_internal(p_match_id);

  perform public.emit_broadcast('match:' || p_match_id::text, 'state', jsonb_build_object('reason','match_completed'));
end $$;

create or replace function public.finalize_round_internal(p_round_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_r public.rounds;
  v_m public.matches;
  v_tie_ms integer := public.cfg_num('tie_threshold_ms')::integer;
  v_target integer := public.cfg_num('target_score')::integer;
  v_regular integer := public.cfg_num('regular_rounds')::integer;
  v_max_rounds integer := public.cfg_num('max_rounds')::integer;
  v_best_team integer;
  v_best_ms integer;
  v_second_ms integer;
  v_winner_team integer := null;
  v_is_draw boolean := false;
  v_winner_user uuid := null;
  v_completed_count integer;
  v_max_score integer;
  v_teams_at_max integer;
  v_p1_score integer := 0;
  v_p2_score integer := 0;
begin
  select * into v_r from public.rounds where id = p_round_id for update;
  if not found or v_r.status <> 'active' then return; end if;

  select * into v_m from public.matches where id = v_r.match_id for update;
  if not found or v_m.status in ('completed','cancelled') then return; end if;

  -- Find best accepted time per team
  with team_best as (
    select mp.team, min(s.effective_ms) as best_ms
    from public.submissions s
    join public.match_players mp on mp.match_id = v_r.match_id and mp.user_id = s.user_id
    where s.round_id = p_round_id and s.verification_status = 'accepted'
    group by mp.team
    order by best_ms asc
  ),
  ranked as (
    select team, best_ms, row_number() over (order by best_ms asc) as rn
    from team_best
  )
  select
    max(case when rn = 1 then team end),
    max(case when rn = 1 then best_ms end),
    max(case when rn = 2 then best_ms end)
  into v_best_team, v_best_ms, v_second_ms
  from ranked;

  if v_best_team is null then
    v_is_draw := true;
    v_winner_team := null;
  elsif v_second_ms is not null and (v_second_ms - v_best_ms) < v_tie_ms then
    -- Near-simultaneous finish (< 750 ms) = draw
    v_is_draw := true;
    v_winner_team := null;
  else
    v_is_draw := false;
    v_winner_team := v_best_team;
    select s.user_id into v_winner_user
    from public.submissions s
    join public.match_players mp on mp.match_id = v_r.match_id and mp.user_id = s.user_id
    where s.round_id = p_round_id and s.verification_status = 'accepted' and mp.team = v_winner_team
    order by s.effective_ms asc
    limit 1;
  end if;

  update public.rounds
  set status = 'completed',
      completed_at = now(),
      winner_team = v_winner_team,
      winner_id = v_winner_user,
      is_draw = v_is_draw
  where id = p_round_id;

  -- Increment rounds_played in player_item_stats for every participant in this round
  insert into public.player_item_stats (user_id, item_id, rounds_played)
  select mp.user_id, v_r.item_id, 1
  from public.match_players mp
  where mp.match_id = v_r.match_id and mp.user_id is not null
  on conflict (user_id, item_id) do update
    set rounds_played = public.player_item_stats.rounds_played + 1,
        updated_at = now();

  -- Credit win_count to winning team player(s) who found the item
  if v_winner_team is not null then
    update public.player_item_stats pis
    set win_count = win_count + 1, updated_at = now()
    where pis.item_id = v_r.item_id
      and pis.user_id in (
        select s.user_id
        from public.submissions s
        join public.match_players mp on mp.match_id = v_r.match_id and mp.user_id = s.user_id
        where s.round_id = p_round_id and s.verification_status = 'accepted' and mp.team = v_winner_team
      );
  end if;

  -- Update 1v1 convenience scores
  select count(*) into v_p1_score from public.rounds where match_id = v_r.match_id and status = 'completed' and winner_team = 1;
  select count(*) into v_p2_score from public.rounds where match_id = v_r.match_id and status = 'completed' and winner_team = 2;
  update public.matches set player_one_score = v_p1_score, player_two_score = v_p2_score where id = v_r.match_id;

  -- Check match completion conditions
  select count(*) into v_completed_count from public.rounds where match_id = v_r.match_id and status = 'completed';

  with scores as (
    select mp.team,
           (select count(*) from public.rounds r2 where r2.match_id = v_r.match_id and r2.status = 'completed' and r2.winner_team = mp.team) as sc
    from public.match_players mp
    where mp.match_id = v_r.match_id
    group by mp.team
  )
  select coalesce(max(sc), 0), count(*) filter (where sc = (select max(sc) from scores))
  into v_max_score, v_teams_at_max
  from scores;

  if v_max_score >= v_target
     or (v_completed_count >= v_regular and v_teams_at_max = 1)
     or v_completed_count >= v_max_rounds then
    perform public.finalize_match_internal(v_r.match_id, 'normal', null);
  else
    perform public.start_next_round_internal(v_r.match_id, public.cfg_num('between_rounds_ms')::integer, null);
  end if;

  perform public.emit_broadcast('match:' || v_r.match_id::text, 'state', jsonb_build_object('reason','round_completed','round_id',p_round_id));
end $$;

-- Called by submit-photo Edge Function (service role) to validate & persist a submission atomically.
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

  -- Check duplicate image hash for this user (reused photo)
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

  -- Validate client monotonic time against server elapsed time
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

  -- Error responses from AI provider do NOT burn an attempt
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

  -- Mock provider ALWAYS forces test_mode = true so mock wins never change ranked Elo
  if p_provider = 'mock' then
    update public.matches set test_mode = true where id = v_r.match_id;
  end if;

  -- Update profile & player_item_stats on non-error attempts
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

  -- Check if all teams are finished (either a team member found it, or every member exhausted attempts)
  select count(*) into v_teams_remaining
  from (
    select mp.team
    from public.match_players mp
    where mp.match_id = v_r.match_id and mp.status in ('joined','active')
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

-- ---------------------------------------------------------------------------
-- Matchmaking (Quick Match, ranked, atomic across 1v1 / 2v2 / ffa3 / ffa4)
-- ---------------------------------------------------------------------------
create or replace function public.try_match_queue_internal(p_mode text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_need integer := public.mode_player_count(p_mode);
  v_anchor record;
  v_window integer;
  v_picked uuid[];
  v_match_id uuid;
  v_uid uuid;
  v_idx integer := 0;
  v_team integer;
  v_p1 uuid := null;
  v_p2 uuid := null;
begin
  if v_need is null then return null; end if;

  -- Serialize matching per mode using transaction-scoped advisory lock
  perform pg_advisory_xact_lock(hashtext('rr_mm_' || p_mode));

  -- Clean stale queue entries (no heartbeat for > 2 min)
  update public.matchmaking_queue q
  set status = 'cancelled'
  where q.status = 'waiting' and q.mode = p_mode
    and exists (
      select 1 from public.profiles p
      where p.id = q.user_id and p.last_seen_at < now() - interval '2 minutes'
    );

  -- Pick oldest waiting player as anchor
  for v_anchor in
    select q.* from public.matchmaking_queue q
    where q.status = 'waiting' and q.mode = p_mode
      and not exists (select 1 from public.match_players mp where mp.user_id = q.user_id and mp.is_active)
    order by q.queued_at asc
    loop
      -- Widening window: starts at 150, +75 every 10s, caps at 2000 after ~4 min
      v_window := least(2000, 150 + floor(extract(epoch from (now() - v_anchor.queued_at)) / 10)::integer * 75);

      select array_agg(uid) into v_picked
      from (
        select q2.user_id as uid
        from public.matchmaking_queue q2
        where q2.status = 'waiting' and q2.mode = p_mode
          and abs(q2.rating - v_anchor.rating) <= v_window
          and not exists (select 1 from public.match_players mp where mp.user_id = q2.user_id and mp.is_active)
          and (q2.user_id = v_anchor.user_id or not public.are_blocked(q2.user_id, v_anchor.user_id))
        order by case when q2.user_id = v_anchor.user_id then 0 else 1 end,
                 abs(q2.rating - v_anchor.rating) asc,
                 q2.queued_at asc
        limit v_need
      ) s;

      if array_length(v_picked, 1) = v_need then
        if p_mode = '1v1' then
          v_p1 := v_picked[1];
          v_p2 := v_picked[2];
        end if;

        insert into public.matches (mode, match_type, wants_rating, status, max_players, player_one_id, player_two_id)
        values (p_mode, 'ranked', true, 'starting', v_need, v_p1, v_p2)
        returning id into v_match_id;

        -- Balance 2v2 teams by sorting by rating and alternating (1,2,2,1)
        v_idx := 0;
        for v_uid in
          select u from unnest(v_picked) u
          join public.profiles p on p.id = u
          order by p.rating desc, u asc
        loop
          if p_mode = '2v2' then
            v_team := case v_idx when 0 then 1 when 1 then 2 when 2 then 2 else 1 end;
          else
            v_team := public.assign_team_for_slot(p_mode, v_idx);
          end if;

          insert into public.match_players (match_id, user_id, team, status, is_active, start_rating, last_seen_at)
          select v_match_id, v_uid, v_team, 'active', true, p.rating, now()
          from public.profiles p where p.id = v_uid;

          update public.matchmaking_queue
          set status = 'matched', match_id = v_match_id, updated_at = now()
          where user_id = v_uid and status = 'waiting';

          perform public.emit_broadcast('user:' || v_uid::text, 'matched', jsonb_build_object('match_id', v_match_id, 'mode', p_mode));
          v_idx := v_idx + 1;
        end loop;

        perform public.start_next_round_internal(v_match_id, public.cfg_num('countdown_ms')::integer, null);
        return v_match_id;
      end if;
    end loop;

  return null;
end $$;

create or replace function public.join_queue(p_mode text default '1v1') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_p public.profiles;
  v_active uuid;
begin
  perform public.require_not_banned(v_uid);
  perform public.check_rate_limit('mm:' || v_uid::text, 60, 20);
  if public.mode_player_count(p_mode) is null then raise exception 'INVALID_MODE'; end if;

  select * into v_p from public.profiles where id = v_uid;
  if not found then raise exception 'PROFILE_INCOMPLETE'; end if;

  select match_id into v_active from public.match_players where user_id = v_uid and is_active limit 1;
  if v_active is not null then raise exception 'ALREADY_IN_MATCH'; end if;

  update public.profiles set last_seen_at = now() where id = v_uid;

  -- Cancel any previous waiting entry in another mode
  update public.matchmaking_queue set status = 'cancelled', updated_at = now()
  where user_id = v_uid and status = 'waiting' and mode <> p_mode;

  insert into public.matchmaking_queue (user_id, mode, rating, queued_at, status, match_id)
  values (v_uid, p_mode, v_p.rating, now(), 'waiting', null)
  on conflict (user_id) where status = 'waiting' do update
    set rating = excluded.rating, updated_at = now();

  perform public.try_match_queue_internal(p_mode);
  return public.queue_status();
end $$;

create or replace function public.queue_status() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_q public.matchmaking_queue;
  v_active uuid;
  v_waiting integer := 0;
  v_win integer;
begin
  -- Check if already assigned to an active match
  select match_id into v_active from public.match_players where user_id = v_uid and is_active limit 1;
  if v_active is not null then
    select mode into v_q.mode from public.matches where id = v_active;
    return jsonb_build_object(
      'status','matched','mode',v_q.mode,'queued_at',null,
      'match_id',v_active,'rating_window',null,'waiting_count',0
    );
  end if;

  select * into v_q from public.matchmaking_queue
  where user_id = v_uid and status = 'waiting'
  order by queued_at desc limit 1;

  if not found then
    return jsonb_build_object(
      'status','idle','mode',null,'queued_at',null,
      'match_id',null,'rating_window',null,'waiting_count',0
    );
  end if;

  -- Attempt matching on poll as well so widening windows trigger cleanly
  perform public.try_match_queue_internal(v_q.mode);

  select match_id into v_active from public.match_players where user_id = v_uid and is_active limit 1;
  if v_active is not null then
    return jsonb_build_object(
      'status','matched','mode',v_q.mode,'queued_at',v_q.queued_at,
      'match_id',v_active,'rating_window',null,'waiting_count',0
    );
  end if;

  select count(*) into v_waiting from public.matchmaking_queue where mode = v_q.mode and status = 'waiting';
  v_win := least(2000, 150 + floor(extract(epoch from (now() - v_q.queued_at)) / 10)::integer * 75);

  return jsonb_build_object(
    'status','waiting','mode',v_q.mode,'queued_at',v_q.queued_at,
    'match_id',null,'rating_window',v_win,'waiting_count',v_waiting
  );
end $$;

create or replace function public.cancel_queue() returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public.require_auth();
begin
  update public.matchmaking_queue set status = 'cancelled', updated_at = now()
  where user_id = v_uid and status = 'waiting';
end $$;

-- ---------------------------------------------------------------------------
-- Friend Lobbies & Invites
-- ---------------------------------------------------------------------------
create or replace function public.create_lobby(p_mode text default '1v1', p_ranked boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_need integer := public.mode_player_count(p_mode);
  v_p public.profiles;
  v_code text;
  v_match_id uuid;
begin
  perform public.require_not_banned(v_uid);
  perform public.check_rate_limit('lobby:' || v_uid::text, 60, 15);
  if v_need is null then raise exception 'INVALID_MODE'; end if;

  select * into v_p from public.profiles where id = v_uid;
  if not found then raise exception 'PROFILE_INCOMPLETE'; end if;

  if exists (select 1 from public.match_players where user_id = v_uid and is_active) then
    raise exception 'ALREADY_IN_MATCH';
  end if;

  -- Cancel queue if waiting
  update public.matchmaking_queue set status = 'cancelled', updated_at = now()
  where user_id = v_uid and status = 'waiting';

  v_code := public.gen_invite_code();
  insert into public.matches (
    mode, match_type, wants_rating, status, host_id, invite_code, max_players,
    player_one_id, lobby_expires_at
  ) values (
    p_mode, 'friend', coalesce(p_ranked, true), 'lobby', v_uid, v_code, v_need,
    case when p_mode = '1v1' then v_uid else null end,
    now() + (public.cfg_num('invite_ttl_s') || ' seconds')::interval
  ) returning id into v_match_id;

  insert into public.match_players (match_id, user_id, team, status, is_active, start_rating, last_seen_at)
  values (v_match_id, v_uid, 1, 'joined', true, v_p.rating, now());

  return jsonb_build_object('match_id', v_match_id, 'invite_code', v_code);
end $$;

create or replace function public.join_lobby_by_id_internal(p_match_id uuid, p_uid uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_m public.matches;
  v_p public.profiles;
  v_count integer;
  v_team integer;
begin
  perform public.require_not_banned(p_uid);
  select * into v_p from public.profiles where id = p_uid;
  if not found then raise exception 'PROFILE_INCOMPLETE'; end if;

  select * into v_m from public.matches where id = p_match_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  -- Already inside this lobby -> idempotent return
  if exists (select 1 from public.match_players where match_id = v_m.id and user_id = p_uid) then
    return jsonb_build_object('match_id', v_m.id);
  end if;

  if v_m.status <> 'lobby' then raise exception 'LOBBY_CLOSED'; end if;
  if v_m.lobby_expires_at is not null and v_m.lobby_expires_at < now() then
    update public.matches set status = 'cancelled' where id = v_m.id;
    update public.match_players set is_active = false where match_id = v_m.id;
    raise exception 'INVITE_EXPIRED';
  end if;

  if exists (select 1 from public.match_players where user_id = p_uid and is_active) then
    raise exception 'ALREADY_IN_MATCH';
  end if;

  select count(*) into v_count from public.match_players where match_id = v_m.id;
  if v_count >= v_m.max_players then raise exception 'LOBBY_FULL'; end if;

  -- Check blocks against existing players
  if exists (
    select 1 from public.match_players mp
    where mp.match_id = v_m.id and mp.user_id is not null and public.are_blocked(p_uid, mp.user_id)
  ) then
    raise exception 'FORBIDDEN';
  end if;

  update public.matchmaking_queue set status = 'cancelled', updated_at = now()
  where user_id = p_uid and status = 'waiting';

  v_team := public.assign_team_for_slot(v_m.mode, v_count);
  insert into public.match_players (match_id, user_id, team, status, is_active, start_rating, last_seen_at)
  values (v_m.id, p_uid, v_team, 'joined', true, v_p.rating, now());

  if v_m.mode = '1v1' and v_m.player_two_id is null then
    update public.matches set player_two_id = p_uid where id = v_m.id;
  end if;

  -- Auto-start when lobby reaches max_players
  if v_count + 1 >= v_m.max_players then
    perform public.start_next_round_internal(v_m.id, public.cfg_num('countdown_ms')::integer, null);
  else
    perform public.emit_broadcast('match:' || v_m.id::text, 'state', jsonb_build_object('reason','player_joined'));
  end if;

  return jsonb_build_object('match_id', v_m.id);
end $$;

create or replace function public.join_lobby(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_match_id uuid;
begin
  select id into v_match_id from public.matches
  where upper(invite_code) = upper(trim(p_code)) and status = 'lobby'
  order by created_at desc limit 1;
  if v_match_id is null then raise exception 'NOT_FOUND'; end if;
  return public.join_lobby_by_id_internal(v_match_id, v_uid);
end $$;

create or replace function public.invite_to_lobby(p_match_id uuid, p_user_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_m public.matches;
  v_from public.profiles;
  v_ttl integer := public.cfg_num('invite_ttl_s')::integer;
begin
  perform public.check_rate_limit('inv:' || v_uid::text, 60, 20);
  if v_uid = p_user_id then raise exception 'BAD_REQUEST'; end if;
  if public.are_blocked(v_uid, p_user_id) then raise exception 'FORBIDDEN'; end if;

  select * into v_m from public.matches where id = p_match_id;
  if not found or v_m.status <> 'lobby' then raise exception 'LOBBY_CLOSED'; end if;
  if not public.is_match_participant(p_match_id, v_uid) then raise exception 'FORBIDDEN'; end if;

  select * into v_from from public.profiles where id = v_uid;

  insert into public.match_invites (match_id, from_user, to_user, status, expires_at)
  values (p_match_id, v_uid, p_user_id, 'pending', now() + (v_ttl || ' seconds')::interval)
  on conflict (match_id, to_user) do update
    set status = 'pending', expires_at = excluded.expires_at, from_user = v_uid;

  perform public.notify_user(
    p_user_id, 'invite',
    'Match Invite (' || upper(v_m.mode) || ')',
    '@' || v_from.username || ' challenged you to ROOM RUSH!',
    jsonb_build_object('match_id', p_match_id, 'mode', v_m.mode, 'invite_code', v_m.invite_code)
  );
  perform public.emit_broadcast('user:' || p_user_id::text, 'invite', jsonb_build_object('match_id', p_match_id, 'mode', v_m.mode));
end $$;

create or replace function public.respond_invite(p_invite_id uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_inv public.match_invites;
begin
  select * into v_inv from public.match_invites where id = p_invite_id for update;
  if not found or v_inv.to_user <> v_uid then raise exception 'NOT_FOUND'; end if;
  if v_inv.status <> 'pending' then raise exception 'INVITE_EXPIRED'; end if;
  if v_inv.expires_at < now() then
    update public.match_invites set status = 'expired' where id = p_invite_id;
    raise exception 'INVITE_EXPIRED';
  end if;

  if not p_accept then
    update public.match_invites set status = 'declined' where id = p_invite_id;
    return null;
  end if;

  update public.match_invites set status = 'accepted' where id = p_invite_id;
  return public.join_lobby_by_id_internal(v_inv.match_id, v_uid);
end $$;

create or replace function public.leave_lobby(p_match_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_m public.matches;
  v_rem integer;
  v_new_host uuid;
begin
  select * into v_m from public.matches where id = p_match_id for update;
  if not found then return; end if;
  if v_m.status <> 'lobby' then raise exception 'LOBBY_CLOSED'; end if;

  delete from public.match_players where match_id = p_match_id and user_id = v_uid;
  select count(*) into v_rem from public.match_players where match_id = p_match_id;

  if v_rem = 0 then
    update public.matches set status = 'cancelled' where id = p_match_id;
    update public.match_invites set status = 'expired' where match_id = p_match_id and status = 'pending';
  elsif v_m.host_id = v_uid then
    select user_id into v_new_host from public.match_players where match_id = p_match_id order by joined_at asc limit 1;
    update public.matches set host_id = v_new_host where id = p_match_id;
  end if;

  perform public.emit_broadcast('match:' || p_match_id::text, 'state', jsonb_build_object('reason','player_left'));
end $$;

create or replace function public.start_lobby(p_match_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_m public.matches;
  v_count integer;
begin
  select * into v_m from public.matches where id = p_match_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_m.host_id <> v_uid then raise exception 'FORBIDDEN'; end if;
  if v_m.status <> 'lobby' then return; end if;
  select count(*) into v_count from public.match_players where match_id = p_match_id;
  if v_count < v_m.max_players then raise exception 'LOBBY_NOT_FULL'; end if;
  perform public.start_next_round_internal(p_match_id, public.cfg_num('countdown_ms')::integer, null);
end $$;

create or replace function public.rematch(p_match_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_old public.matches;
  v_res jsonb;
  v_new_id uuid;
  v_opp record;
begin
  select * into v_old from public.matches where id = p_match_id;
  if not found or not public.is_match_participant(p_match_id, v_uid) then raise exception 'FORBIDDEN'; end if;

  v_res := public.create_lobby(v_old.mode, v_old.wants_rating);
  v_new_id := (v_res->>'match_id')::uuid;

  for v_opp in
    select user_id from public.match_players
    where match_id = p_match_id and user_id is not null and user_id <> v_uid
  loop
    begin
      perform public.invite_to_lobby(v_new_id, v_opp.user_id);
    exception when others then null;
    end;
  end loop;

  return v_res;
end $$;

create or replace function public.get_my_invites() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id,
    'match_id', i.match_id,
    'mode', m.mode,
    'expires_at', i.expires_at,
    'from', jsonb_build_object(
      'id', p.id, 'username', p.username, 'display_name', p.display_name,
      'avatar', p.avatar, 'rating', p.rating, 'rank_tier', p.rank_tier,
      'wins', p.wins, 'is_friend', exists (
        select 1 from public.friendships f
        where f.status = 'accepted'
          and ((f.requester_id = auth.uid() and f.receiver_id = p.id) or (f.receiver_id = auth.uid() and f.requester_id = p.id))
      ),
      'online', p.last_seen_at > now() - interval '60 seconds'
    )
  ) order by i.created_at desc), '[]'::jsonb)
  from public.match_invites i
  join public.matches m on m.id = i.match_id
  join public.profiles p on p.id = i.from_user
  where i.to_user = auth.uid()
    and i.status = 'pending'
    and i.expires_at > now()
    and m.status = 'lobby'
$$;

create or replace function public.get_active_match() returns uuid
language sql stable security definer set search_path = public as $$
  select mp.match_id
  from public.match_players mp
  join public.matches m on m.id = mp.match_id
  where mp.user_id = auth.uid()
    and mp.is_active = true
    and m.status in ('lobby','starting','active')
  order by m.created_at desc
  limit 1
$$;

-- ---------------------------------------------------------------------------
-- Match Runtime RPCs
-- ---------------------------------------------------------------------------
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
    'username', p.username,
    'display_name', p.display_name,
    'avatar', p.avatar,
    'rating', p.rating,
    'rank_tier', p.rank_tier,
    'team', mp.team,
    'score', (
      select count(*) from public.rounds r2
      where r2.match_id = v_m.id and r2.status = 'completed' and r2.winner_team = mp.team
    ),
    'status', mp.status,
    'online', mp.last_seen_at > v_now - interval '15 seconds',
    'skip_used', mp.skip_used,
    'start_rating', mp.start_rating,
    'end_rating', mp.end_rating,
    'rating_change', mp.rating_change,
    'result', mp.result,
    'placement', mp.placement,
    'is_me', mp.user_id = v_uid
  ) order by mp.team asc, mp.joined_at asc), '[]'::jsonb)
  into v_players
  from public.match_players mp
  join public.profiles p on p.id = mp.user_id
  where mp.match_id = v_m.id;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', r.id,
      'round_number', r.round_number,
      'status', case when r.status = 'active' and v_now < r.started_at then 'countdown' else r.status end,
      'started_at', r.started_at,
      'deadline_at', r.deadline_at,
      'completed_at', r.completed_at,
      -- Anti-cheat: hide the target item until round.started_at has arrived!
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

  -- Current round = active round if any, otherwise last completed round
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
    -- Check active round deadline expiry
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

    -- Re-check disconnect forfeit (only if match still active and started > grace_s ago)
    select * into v_m from public.matches where id = p_match_id;
    if v_m.status = 'active' and v_m.started_at is not null and clock_timestamp() > v_m.started_at + (v_grace_s || ' seconds')::interval then
      select mp.team into v_disc_team
      from public.match_players mp
      where mp.match_id = p_match_id
      group by mp.team
      having bool_and(mp.last_seen_at < clock_timestamp() - (v_grace_s || ' seconds')::interval)
      limit 1;

      if v_disc_team is not null and exists (
        select 1 from public.match_players
        where match_id = p_match_id and team <> v_disc_team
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

create or replace function public.request_skip(p_match_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_mp public.match_players;
  v_r public.rounds;
  v_active_players integer;
  v_votes integer;
  v_old_round_num integer;
begin
  select * into v_mp from public.match_players where match_id = p_match_id and user_id = v_uid for update;
  if not found then raise exception 'FORBIDDEN'; end if;
  if v_mp.skip_used then raise exception 'SKIP_ALREADY_USED'; end if;

  select * into v_r from public.rounds where match_id = p_match_id and status = 'active' order by seq desc limit 1 for update;
  if not found then raise exception 'ROUND_CLOSED'; end if;

  if exists (
    select 1 from public.submissions
    where round_id = v_r.id and user_id = v_uid and verification_status = 'accepted'
  ) then
    raise exception 'ALREADY_FOUND';
  end if;

  if v_uid = any(v_r.skip_votes) then
    return public.get_match_state(p_match_id);
  end if;

  update public.rounds set skip_votes = array_append(skip_votes, v_uid) where id = v_r.id returning * into v_r;
  update public.match_players set skip_used = true where id = v_mp.id;

  select count(*) into v_active_players from public.match_players where match_id = p_match_id and status in ('joined','active');
  v_votes := coalesce(array_length(v_r.skip_votes, 1), 0);

  if v_votes >= v_active_players then
    v_old_round_num := v_r.round_number;
    update public.rounds set status = 'skipped', completed_at = now() where id = v_r.id;
    update public.items set skip_count = skip_count + 1 where id = v_r.item_id;
    perform public.start_next_round_internal(p_match_id, 3000, v_old_round_num);
  else
    perform public.emit_broadcast('match:' || p_match_id::text, 'state', jsonb_build_object('reason','skip_requested'));
  end if;

  return public.get_match_state(p_match_id);
end $$;

create or replace function public.forfeit_match(p_match_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_mp public.match_players;
  v_m public.matches;
  v_team_alive boolean;
begin
  select * into v_m from public.matches where id = p_match_id for update;
  if not found or v_m.status in ('completed','cancelled') then return; end if;

  if v_m.status = 'lobby' then
    perform public.leave_lobby(p_match_id);
    return;
  end if;

  select * into v_mp from public.match_players where match_id = p_match_id and user_id = v_uid for update;
  if not found then raise exception 'FORBIDDEN'; end if;

  update public.match_players set status = 'forfeited' where id = v_mp.id;

  select exists (
    select 1 from public.match_players
    where match_id = p_match_id and team = v_mp.team and status in ('joined','active')
  ) into v_team_alive;

  if not v_team_alive then
    perform public.finalize_match_internal(p_match_id, 'forfeit', v_mp.team);
  else
    perform public.emit_broadcast('match:' || p_match_id::text, 'state', jsonb_build_object('reason','player_forfeited'));
  end if;
end $$;

create or replace function public.send_reaction(p_match_id uuid, p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public.require_auth();
begin
  if p_code not in ('gg','nice_game','rematch','close_match','well_played') then
    raise exception 'BAD_REQUEST';
  end if;
  if not public.is_match_participant(p_match_id, v_uid) then raise exception 'FORBIDDEN'; end if;
  perform public.check_rate_limit('rx:' || v_uid::text, 10, 5);

  insert into public.match_reactions (match_id, user_id, code) values (p_match_id, v_uid, p_code);
  perform public.emit_broadcast('match:' || p_match_id::text, 'reaction', jsonb_build_object('user_id', v_uid, 'code', p_code));
end $$;
