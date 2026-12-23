-- v2.4.0: Quick unranked [BOT] match offer after 10s queue + fast bot round resolution

create or replace function public.start_bot_match(
  p_mode text default '1v1',
  p_categories text[] default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_need integer := public.mode_player_count(p_mode);
  v_p public.profiles;
  v_match_id uuid;
  v_cats text[];
  i integer;
  v_bot_names text[] := ARRAY[
    'Toilet Goblin', 'Spawned In Shame', 'Basement Dweller',
    'Sock Sniffer', 'RNG Victim', 'Puddle Hopper',
    'Crusty Spoon', 'Sleepy Potato', 'Lag Excuse',
    'Dust Bunny', 'Missed Again', 'Couch Goblin'
  ];
  v_bot_avatars text[] := ARRAY['robot', 'alien', 'owl', 'cat', 'ninja', 'ghost', 'dino'];
  v_used_names text[] := ARRAY[]::text[];
  v_name text;
  v_avatar text;
  v_idx integer;
begin
  if v_need is null then raise exception 'INVALID_MODE'; end if;
  select * into v_p from public.profiles where id = v_uid;
  if not found then raise exception 'PROFILE_INCOMPLETE'; end if;

  -- Leave matchmaking queue cleanly before entering bot practice
  delete from public.matchmaking_queue where user_id = v_uid;

  -- Close any previous stale bot/sandbox match for this player
  update public.matches set status = 'cancelled', completed_at = now()
  where id in (
    select mp.match_id from public.match_players mp
    join public.matches m on m.id = mp.match_id
    where mp.user_id = v_uid and mp.is_active = true and m.test_mode = true
  );
  update public.match_players set is_active = false
  where user_id = v_uid and is_active = true
    and match_id in (select id from public.matches where status = 'cancelled');

  -- Do not disrupt a real active human match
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
    v_idx := 1 + floor(random() * array_length(v_bot_names, 1))::integer;
    v_name := v_bot_names[v_idx];
    if v_name = any(v_used_names) then
      v_name := v_bot_names[1 + (i % array_length(v_bot_names, 1))];
    end if;
    v_used_names := array_append(v_used_names, v_name);
    v_avatar := v_bot_avatars[1 + floor(random() * array_length(v_bot_avatars, 1))::integer];

    insert into public.match_players (match_id, user_id, team, status, is_active, start_rating, bot_name, bot_avatar)
    values (
      v_match_id,
      null,
      public.assign_team_for_slot(p_mode, i),
      'active',
      false,
      greatest(800, v_p.rating + (floor(random() * 160)::integer - 80)),
      v_name,
      v_avatar
    );
  end loop;

  perform public.start_next_round_internal(v_match_id, 2000, null);
  return jsonb_build_object('match_id', v_match_id);
end $$;

grant execute on function public.start_bot_match(text, text[]) to authenticated;

-- Allow the bot opponent to win an active round inside a test_mode bot match
-- ONLY if the human has NOT already submitted an accepted photo for that round.
create or replace function public.bot_claim_round(
  p_round_id uuid,
  p_bot_team integer
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_r public.rounds;
  v_m public.matches;
  v_target integer := public.cfg_num('target_score')::integer;
  v_regular integer := public.cfg_num('regular_rounds')::integer;
  v_max_rounds integer := public.cfg_num('max_rounds')::integer;
  v_completed_count integer;
  v_max_score integer;
  v_teams_at_max integer;
  v_p1_score integer := 0;
  v_p2_score integer := 0;
begin
  select * into v_r from public.rounds where id = p_round_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  select * into v_m from public.matches where id = v_r.match_id for update;
  if not found or not v_m.test_mode then raise exception 'FORBIDDEN'; end if;
  if not public.is_match_participant(v_m.id, v_uid) then raise exception 'FORBIDDEN'; end if;

  if v_r.status <> 'active' or v_m.status in ('completed', 'cancelled') then
    return public.get_match_state(v_m.id);
  end if;

  -- Confirm p_bot_team actually has a bot participant
  if not exists (
    select 1 from public.match_players
    where match_id = v_m.id and team = p_bot_team and user_id is null
  ) then
    raise exception 'INVALID_BOT_TEAM';
  end if;

  -- Do not steal a round after a human already got an accepted submission
  if exists (
    select 1 from public.submissions
    where round_id = p_round_id and verification_status = 'accepted'
  ) then
    return public.get_match_state(v_m.id);
  end if;

  update public.rounds
  set status = 'completed',
      completed_at = now(),
      winner_team = p_bot_team,
      winner_id = null,
      is_draw = false
  where id = p_round_id;

  select count(*) into v_p1_score from public.rounds where match_id = v_m.id and status = 'completed' and winner_team = 1;
  select count(*) into v_p2_score from public.rounds where match_id = v_m.id and status = 'completed' and winner_team = 2;
  update public.matches set player_one_score = v_p1_score, player_two_score = v_p2_score where id = v_m.id;

  select count(*) into v_completed_count from public.rounds where match_id = v_m.id and status = 'completed';

  with scores as (
    select mp.team,
           (select count(*) from public.rounds r2 where r2.match_id = v_m.id and r2.status = 'completed' and r2.winner_team = mp.team) as sc
    from public.match_players mp
    where mp.match_id = v_m.id
    group by mp.team
  )
  select coalesce(max(sc), 0), count(*) filter (where sc = (select max(sc) from scores))
  into v_max_score, v_teams_at_max
  from scores;

  if v_max_score >= v_target
     or (v_completed_count >= v_regular and v_teams_at_max = 1)
     or v_completed_count >= v_max_rounds then
    perform public.finalize_match_internal(v_m.id, 'normal', null);
  else
    perform public.start_next_round_internal(v_m.id, public.cfg_num('between_rounds_ms')::integer, null);
  end if;

  perform public.emit_broadcast('match:' || v_m.id::text, 'state', jsonb_build_object('reason','round_completed','round_id',p_round_id));
  return public.get_match_state(v_m.id);
end $$;

grant execute on function public.bot_claim_round(uuid, integer) to authenticated;
