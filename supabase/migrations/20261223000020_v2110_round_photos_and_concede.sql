-- v2.11.0: 3-day photo retention, round concede (max 2/match when opponent already found),
-- and photo_path exposure in get_match_state ONLY after a round/match is completed.

update public.app_config
set value = '3'::jsonb,
    description = 'Raw photos are deleted after 3 days'
where key = 'photo_retention_days';

alter table public.match_players
  add column if not exists concedes_used integer not null default 0;

create or replace function public.concede_round(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := public.require_auth();
  v_mp public.match_players;
  v_r public.rounds;
begin
  select * into v_mp
  from public.match_players
  where match_id = p_match_id and user_id = v_uid
  for update;

  if not found then
    raise exception 'FORBIDDEN';
  end if;

  if v_mp.concedes_used >= 2 then
    raise exception 'CONCEDE_LIMIT_REACHED';
  end if;

  select * into v_r
  from public.rounds
  where match_id = p_match_id and status = 'active'
  order by seq desc
  limit 1
  for update;

  if not found then
    raise exception 'ROUND_CLOSED';
  end if;

  if exists (
    select 1 from public.submissions
    where round_id = v_r.id and user_id = v_uid and verification_status = 'accepted'
  ) then
    raise exception 'ALREADY_FOUND';
  end if;

  if not exists (
    select 1
    from public.submissions s
    join public.match_players mp2 on mp2.match_id = v_r.match_id and mp2.user_id = s.user_id
    where s.round_id = v_r.id
      and s.verification_status = 'accepted'
      and mp2.team <> v_mp.team
  ) then
    raise exception 'OPPONENT_NOT_FOUND_YET';
  end if;

  update public.match_players
  set concedes_used = concedes_used + 1
  where id = v_mp.id;

  perform public.finalize_round_internal(v_r.id);

  return public.get_match_state(p_match_id);
end $$;

grant execute on function public.concede_round(uuid) to authenticated;

-- Update get_match_state to return concedes_used and photo_path/photo_expired for completed rounds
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
    'concedes_used', mp.concedes_used,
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
          'photo_path', case when r.status = 'completed' or v_m.status = 'completed' then
            (select s.storage_path from public.submissions s
             where s.round_id = r.id and s.user_id = mp2.user_id and s.verification_status = 'accepted'
               and s.storage_path is not null and s.photo_deleted_at is null
             order by s.created_at desc limit 1)
          else null end,
          'photo_expired', case when r.status = 'completed' or v_m.status = 'completed' then
            exists (select 1 from public.submissions s
                    where s.round_id = r.id and s.user_id = mp2.user_id and s.verification_status = 'accepted'
                      and s.photo_deleted_at is not null)
          else false end,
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
    'reactions', v_reactions,
    'server_time', v_now
  );
end $$;
