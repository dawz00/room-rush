-- ROOM RUSH — 0004 Social, Leaderboards, Stats, Notifications, Admin & Analytics RPCs

-- ---------------------------------------------------------------------------
-- Social
-- ---------------------------------------------------------------------------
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
    'is_friend', exists (
      select 1 from public.friendships f
      where f.status = 'accepted'
        and ((f.requester_id = p_viewer and f.receiver_id = p.id) or (f.receiver_id = p_viewer and f.requester_id = p.id))
    ),
    'online', p.last_seen_at > now() - interval '60 seconds'
  )
$$;

create or replace function public.player_presence(p_uid uuid, p_last_seen timestamptz) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (
      select 1 from public.match_players mp
      join public.matches m on m.id = mp.match_id
      where mp.user_id = p_uid and mp.is_active = true and m.status in ('starting','active')
        and mp.last_seen_at > now() - interval '30 seconds'
    ) then 'in_match'
    when p_last_seen > now() - interval '60 seconds' then 'online'
    else 'offline'
  end
$$;

create or replace function public.search_players(p_query text, p_limit integer default 20) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_q text := lower(trim(regexp_replace(coalesce(p_query, ''), '^@', '')));
begin
  if char_length(v_q) < 1 then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(public.public_player_json(p, v_uid) order by p.rating desc)
    from (
      select * from public.profiles
      where id <> v_uid
        and banned_at is null
        and (username like v_q || '%' or lower(display_name) like '%' || v_q || '%')
        and not public.are_blocked(v_uid, id)
      order by case when username = v_q then 0 else 1 end, rating desc
      limit least(greatest(p_limit, 1), 50)
    ) p
  ), '[]'::jsonb);
end $$;

create or replace function public.send_friend_request(p_user_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_from public.profiles;
  v_existing public.friendships;
begin
  perform public.check_rate_limit('fr:' || v_uid::text, 60, 20);
  if v_uid = p_user_id then raise exception 'BAD_REQUEST'; end if;
  if public.are_blocked(v_uid, p_user_id) then raise exception 'FORBIDDEN'; end if;
  if not exists (select 1 from public.profiles where id = p_user_id and banned_at is null) then
    raise exception 'NOT_FOUND';
  end if;

  select * into v_existing from public.friendships
  where least(requester_id, receiver_id) = least(v_uid, p_user_id)
    and greatest(requester_id, receiver_id) = greatest(v_uid, p_user_id);

  if found then
    if v_existing.status = 'accepted' then return; end if;
    if v_existing.status = 'pending' and v_existing.receiver_id = v_uid then
      -- Mutual request -> accept immediately
      update public.friendships set status = 'accepted', responded_at = now() where id = v_existing.id;
      return;
    end if;
    if v_existing.status = 'pending' then return; end if;
    update public.friendships set requester_id = v_uid, receiver_id = p_user_id, status = 'pending', created_at = now(), responded_at = null
    where id = v_existing.id;
  else
    insert into public.friendships (requester_id, receiver_id, status) values (v_uid, p_user_id, 'pending');
  end if;

  select * into v_from from public.profiles where id = v_uid;
  perform public.notify_user(p_user_id, 'friend_request', 'New Friend Request', '@' || v_from.username || ' wants to be friends', jsonb_build_object('from_id', v_uid));
  perform public.emit_broadcast('user:' || p_user_id::text, 'friend', jsonb_build_object('type','request'));
end $$;

create or replace function public.add_friend_by_code(p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_target uuid;
begin
  select id into v_target from public.profiles where upper(friend_code) = upper(trim(p_code)) and banned_at is null;
  if v_target is null then raise exception 'NOT_FOUND'; end if;
  perform public.send_friend_request(v_target);
end $$;

create or replace function public.respond_friend_request(p_request_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_f public.friendships;
  v_me public.profiles;
begin
  select * into v_f from public.friendships where id = p_request_id for update;
  if not found or v_f.receiver_id <> v_uid then raise exception 'NOT_FOUND'; end if;
  if v_f.status <> 'pending' then return; end if;

  if p_accept then
    update public.friendships set status = 'accepted', responded_at = now() where id = p_request_id;
    select * into v_me from public.profiles where id = v_uid;
    perform public.notify_user(v_f.requester_id, 'friend_accepted', 'Friend Accepted', '@' || v_me.username || ' accepted your friend request', jsonb_build_object('user_id', v_uid));
    perform public.emit_broadcast('user:' || v_f.requester_id::text, 'friend', jsonb_build_object('type','accepted'));
  else
    update public.friendships set status = 'declined', responded_at = now() where id = p_request_id;
  end if;
end $$;

create or replace function public.remove_friend(p_user_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public.require_auth();
begin
  delete from public.friendships
  where least(requester_id, receiver_id) = least(v_uid, p_user_id)
    and greatest(requester_id, receiver_id) = greatest(v_uid, p_user_id);
end $$;

create or replace function public.get_friends() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_friends jsonb;
  v_incoming jsonb;
  v_outgoing jsonb;
begin
  select coalesce(jsonb_agg(
    public.public_player_json(p, v_uid) || jsonb_build_object('presence', public.player_presence(p.id, p.last_seen_at))
    order by (case public.player_presence(p.id, p.last_seen_at) when 'in_match' then 0 when 'online' then 1 else 2 end), p.rating desc
  ), '[]'::jsonb)
  into v_friends
  from public.friendships f
  join public.profiles p on p.id = case when f.requester_id = v_uid then f.receiver_id else f.requester_id end
  where f.status = 'accepted' and (f.requester_id = v_uid or f.receiver_id = v_uid) and not public.are_blocked(v_uid, p.id);

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', f.id, 'user', public.public_player_json(p, v_uid), 'created_at', f.created_at
  ) order by f.created_at desc), '[]'::jsonb)
  into v_incoming
  from public.friendships f
  join public.profiles p on p.id = f.requester_id
  where f.status = 'pending' and f.receiver_id = v_uid;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', f.id, 'user', public.public_player_json(p, v_uid), 'created_at', f.created_at
  ) order by f.created_at desc), '[]'::jsonb)
  into v_outgoing
  from public.friendships f
  join public.profiles p on p.id = f.receiver_id
  where f.status = 'pending' and f.requester_id = v_uid;

  return jsonb_build_object('friends', v_friends, 'incoming', v_incoming, 'outgoing', v_outgoing);
end $$;

create or replace function public.block_user(p_user_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public.require_auth();
begin
  if v_uid = p_user_id then raise exception 'BAD_REQUEST'; end if;
  insert into public.blocked_users (blocker_id, blocked_user_id) values (v_uid, p_user_id) on conflict do nothing;
  perform public.remove_friend(p_user_id);
end $$;

create or replace function public.unblock_user(p_user_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public.require_auth();
begin
  delete from public.blocked_users where blocker_id = v_uid and blocked_user_id = p_user_id;
end $$;

create or replace function public.get_blocked_users() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'username', p.username, 'display_name', p.display_name, 'avatar', p.avatar
  ) order by b.created_at desc), '[]'::jsonb)
  from public.blocked_users b
  join public.profiles p on p.id = b.blocked_user_id
  where b.blocker_id = auth.uid()
$$;

create or replace function public.report_user(
  p_user_id uuid, p_match_id uuid default null, p_reason text default 'other', p_details text default null
) returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public.require_auth();
begin
  perform public.check_rate_limit('rep:' || v_uid::text, 300, 10);
  if p_reason not in ('cheating','inappropriate_photo','offensive_name','harassment','other') then
    raise exception 'BAD_REQUEST';
  end if;
  insert into public.reports (reporter_id, reported_user_id, match_id, reason, details)
  values (v_uid, p_user_id, p_match_id, p_reason, left(p_details, 1000));
end $$;

-- ---------------------------------------------------------------------------
-- Leaderboards & Statistics
-- ---------------------------------------------------------------------------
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
        'weekly_points', weekly_points, 'is_me', id = v_uid
      ) order by rk asc)
      from (
        select * from ranked
        where (v_q = '' or username like v_q || '%' or lower(display_name) like '%' || v_q || '%')
        order by rk asc
        limit v_lim offset v_off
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
        from public.profiles p
        join allowed a on a.id = p.id
        where p.banned_at is null
      )
      select jsonb_agg(jsonb_build_object(
        'rank', rk, 'user_id', id, 'username', username, 'display_name', display_name,
        'avatar', avatar, 'rank_tier', rank_tier, 'rating', rating, 'wins', wins,
        'is_me', id = v_uid
      ) order by rk asc)
      from (
        select * from ranked
        where (v_q = '' or username like v_q || '%' or lower(display_name) like '%' || v_q || '%')
        order by rk asc
        limit v_lim offset v_off
      ) t
    ), '[]'::jsonb);
  else
    return coalesce((
      with ranked as (
        select
          row_number() over (order by p.rating desc, p.wins desc, p.created_at asc)::integer as rk,
          p.id, p.username, p.display_name, p.avatar, p.rank_tier, p.rating, p.wins
        from public.profiles p
        where p.is_test = false and p.banned_at is null
      )
      select jsonb_agg(jsonb_build_object(
        'rank', rk, 'user_id', id, 'username', username, 'display_name', display_name,
        'avatar', avatar, 'rank_tier', rank_tier, 'rating', rating, 'wins', wins,
        'is_me', id = v_uid
      ) order by rk asc)
      from (
        select * from ranked
        where (v_q = '' or username like v_q || '%' or lower(display_name) like '%' || v_q || '%')
        order by rk asc
        limit v_lim offset v_off
      ) t
    ), '[]'::jsonb);
  end if;
end $$;

create or replace function public.get_my_rank(p_scope text default 'global') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_row jsonb;
begin
  if p_scope = 'weekly' then
    with weekly as (
      select rh.user_id, sum(rh.change_amount)::integer as wpts
      from public.rating_history rh
      where rh.created_at >= now() - interval '7 days'
      group by rh.user_id
    ),
    ranked as (
      select row_number() over (order by coalesce(w.wpts, 0) desc, p.rating desc, p.wins desc)::integer as rk,
             p.id, p.username, p.display_name, p.avatar, p.rank_tier, p.rating, p.wins, coalesce(w.wpts, 0) as weekly_points
      from public.profiles p
      left join weekly w on w.user_id = p.id
      where (p.is_test = false or p.id = v_uid) and p.banned_at is null
    )
    select jsonb_build_object(
      'rank', rk, 'user_id', id, 'username', username, 'display_name', display_name,
      'avatar', avatar, 'rank_tier', rank_tier, 'rating', rating, 'wins', wins,
      'weekly_points', weekly_points, 'is_me', true
    ) into v_row from ranked where id = v_uid;
  elsif p_scope = 'friends' then
    with allowed as (
      select v_uid as id
      union
      select case when f.requester_id = v_uid then f.receiver_id else f.requester_id end
      from public.friendships f
      where f.status = 'accepted' and (f.requester_id = v_uid or f.receiver_id = v_uid)
    ),
    ranked as (
      select row_number() over (order by p.rating desc, p.wins desc, p.created_at asc)::integer as rk,
             p.id, p.username, p.display_name, p.avatar, p.rank_tier, p.rating, p.wins
      from public.profiles p
      join allowed a on a.id = p.id
      where p.banned_at is null
    )
    select jsonb_build_object(
      'rank', rk, 'user_id', id, 'username', username, 'display_name', display_name,
      'avatar', avatar, 'rank_tier', rank_tier, 'rating', rating, 'wins', wins, 'is_me', true
    ) into v_row from ranked where id = v_uid;
  else
    with ranked as (
      select row_number() over (order by p.rating desc, p.wins desc, p.created_at asc)::integer as rk,
             p.id, p.username, p.display_name, p.avatar, p.rank_tier, p.rating, p.wins
      from public.profiles p
      where (p.is_test = false or p.id = v_uid) and p.banned_at is null
    )
    select jsonb_build_object(
      'rank', rk, 'user_id', id, 'username', username, 'display_name', display_name,
      'avatar', avatar, 'rank_tier', rank_tier, 'rating', rating, 'wins', wins, 'is_me', true
    ) into v_row from ranked where id = v_uid;
  end if;
  return v_row;
end $$;

create or replace function public.get_player_stats(p_user_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_p public.profiles;
  v_cat_played integer;
  v_best_cat text;
  v_last_change integer;
  v_week_change integer;
begin
  select * into v_p from public.profiles where id = p_user_id;
  if not found then raise exception 'NOT_FOUND'; end if;

  select count(distinct i.category) into v_cat_played
  from public.player_item_stats pis
  join public.items i on i.id = pis.item_id
  where pis.user_id = p_user_id and pis.found_count > 0;

  select i.category into v_best_cat
  from public.player_item_stats pis
  join public.items i on i.id = pis.item_id
  where pis.user_id = p_user_id and pis.found_count > 0
  group by i.category
  order by sum(pis.found_count) desc, sum(pis.win_count) desc
  limit 1;

  select change_amount into v_last_change
  from public.rating_history where user_id = p_user_id order by created_at desc limit 1;

  select coalesce(sum(change_amount), 0)::integer into v_week_change
  from public.rating_history where user_id = p_user_id and created_at >= now() - interval '7 days';

  return jsonb_build_object(
    'total_items_found', v_p.items_found,
    'total_attempts', v_p.total_attempts,
    'accepted_attempts', v_p.accepted_attempts,
    'accuracy', case when v_p.total_attempts > 0 then round((v_p.accepted_attempts::numeric / v_p.total_attempts), 3) else 0 end,
    'avg_find_ms', case when v_p.items_found > 0 then (v_p.total_find_ms / v_p.items_found)::integer else null end,
    'fastest_find_ms', v_p.fastest_find_ms,
    'categories_played', coalesce(v_cat_played, 0),
    'best_category', v_best_cat,
    'current_streak', v_p.current_streak,
    'best_streak', v_p.best_streak,
    'rating_change_last', v_last_change,
    'rating_change_week', coalesce(v_week_change, 0)
  );
end $$;

create or replace function public.get_player_profile(p_user_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_p public.profiles;
  v_is_private boolean;
  v_is_friend boolean;
  v_fr text := 'none';
  v_ach jsonb;
begin
  select * into v_p from public.profiles where id = p_user_id;
  if not found then raise exception 'NOT_FOUND'; end if;

  v_is_private := coalesce((v_p.settings->>'private_profile')::boolean, false) and p_user_id <> v_uid;
  v_is_friend := exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.requester_id = v_uid and f.receiver_id = p_user_id) or (f.receiver_id = v_uid and f.requester_id = p_user_id))
  );

  if exists (select 1 from public.friendships where status = 'pending' and requester_id = p_user_id and receiver_id = v_uid) then
    v_fr := 'incoming';
  elsif exists (select 1 from public.friendships where status = 'pending' and requester_id = v_uid and receiver_id = p_user_id) then
    v_fr := 'outgoing';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'code', a.code,
    'title', case when v_p.language = 'ru' then a.title_ru else a.title end,
    'description', case when v_p.language = 'ru' then a.description_ru else a.description end,
    'icon', a.icon,
    'unlocked_at', ua.unlocked_at
  ) order by a.sort asc), '[]'::jsonb)
  into v_ach
  from public.achievements a
  left join public.user_achievements ua on ua.achievement_id = a.id and ua.user_id = p_user_id;

  return jsonb_build_object(
    'profile', (public.profile_to_json(v_p) - 'settings' - 'is_test') || jsonb_build_object('is_private', v_is_private),
    'stats', public.get_player_stats(p_user_id),
    'achievements', v_ach,
    'is_friend', v_is_friend,
    'friend_request', v_fr,
    'is_blocked', exists (select 1 from public.blocked_users where blocker_id = v_uid and blocked_user_id = p_user_id),
    'presence', public.player_presence(v_p.id, v_p.last_seen_at)
  );
end $$;

create or replace function public.get_item_stats(p_user_id uuid, p_item_id uuid default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'item_id', i.id,
    'name_en', i.name_en,
    'name_ru', i.name_ru,
    'icon', i.icon,
    'category', i.category,
    'found_count', pis.found_count,
    'win_count', pis.win_count,
    'attempts_count', pis.attempts_count,
    'rounds_played', pis.rounds_played,
    'avg_find_ms', pis.average_find_time,
    'best_find_ms', pis.best_find_time,
    'success_rate', case when pis.attempts_count > 0 then round((pis.found_count::numeric / pis.attempts_count), 3) else 0 end
  ) order by pis.found_count desc, pis.best_find_time asc nulls last), '[]'::jsonb)
  from public.player_item_stats pis
  join public.items i on i.id = pis.item_id
  where pis.user_id = p_user_id
    and (p_item_id is null or pis.item_id = p_item_id)
$$;

create or replace function public.get_category_stats(p_user_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with totals as (
    select category, count(*) as items_total
    from public.items where active = true group by category
  ),
  mine as (
    select i.category,
           count(*) filter (where pis.found_count > 0) as items_found_distinct,
           coalesce(sum(pis.found_count), 0)::integer as found_count
    from public.player_item_stats pis
    join public.items i on i.id = pis.item_id
    where pis.user_id = p_user_id
    group by i.category
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'category', t.category,
    'items_total', t.items_total,
    'items_found_distinct', coalesce(m.items_found_distinct, 0),
    'found_count', coalesce(m.found_count, 0),
    'mastery', case when t.items_total > 0 then round((coalesce(m.items_found_distinct, 0)::numeric / t.items_total), 3) else 0 end
  ) order by coalesce(m.found_count, 0) desc, t.category asc), '[]'::jsonb)
  from totals t
  left join mine m on m.category = t.category
$$;

create or replace function public.get_rating_history(p_user_id uuid, p_days integer default 30) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'created_at', created_at,
    'new_rating', new_rating,
    'change_amount', change_amount
  ) order by created_at asc), '[]'::jsonb)
  from public.rating_history
  where user_id = p_user_id
    and created_at >= now() - (greatest(coalesce(p_days, 30), 1) || ' days')::interval
$$;

create or replace function public.get_match_history(p_user_id uuid, p_offset integer default 0, p_limit integer default 20)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'match_id', m.id,
    'mode', m.mode,
    'completed_at', m.completed_at,
    'result', coalesce(mp.result, 'draw'),
    'my_score', mp.final_score,
    'best_opponent_score', coalesce((
      select max(mp2.final_score) from public.match_players mp2
      where mp2.match_id = m.id and mp2.team <> mp.team
    ), 0),
    'opponents', coalesce((
      select jsonb_agg(jsonb_build_object('username', p2.username, 'avatar', p2.avatar))
      from public.match_players mp2
      join public.profiles p2 on p2.id = mp2.user_id
      where mp2.match_id = m.id and mp2.team <> mp.team
    ), '[]'::jsonb),
    'rating_change', mp.rating_change
  ) order by m.completed_at desc), '[]'::jsonb)
  from (
    select m2.*, mp2.id as mp_id
    from public.matches m2
    join public.match_players mp2 on mp2.match_id = m2.id and mp2.user_id = p_user_id
    where m2.status = 'completed'
    order by m2.completed_at desc
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
    offset greatest(coalesce(p_offset, 0), 0)
  ) m
  join public.match_players mp on mp.id = m.mp_id
$$;

create or replace function public.get_notifications(p_limit integer default 40) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'type', type, 'title', title, 'body', body,
    'payload', payload, 'is_read', is_read, 'created_at', created_at
  ) order by created_at desc), '[]'::jsonb)
  from (
    select * from public.notifications
    where user_id = auth.uid()
    order by created_at desc
    limit least(greatest(coalesce(p_limit, 40), 1), 100)
  ) n
$$;

create or replace function public.mark_notifications_read() returns void
language sql security definer set search_path = public as $$
  update public.notifications set is_read = true where user_id = auth.uid() and is_read = false;
$$;

-- ---------------------------------------------------------------------------
-- Admin RPCs (server-checked via admins table)
-- ---------------------------------------------------------------------------
create or replace function public.require_admin() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := public.require_auth();
begin
  if not public.is_admin(v_uid) then raise exception 'FORBIDDEN'; end if;
  return v_uid;
end $$;

create or replace function public.admin_list_items(p_search text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_q text := lower(trim(coalesce(p_search, '')));
begin
  perform public.require_admin();
  return coalesce((
    select jsonb_agg(to_jsonb(i) order by i.category asc, i.name_en asc)
    from public.items i
    where v_q = '' or lower(i.name_en) like '%' || v_q || '%' or lower(i.name_ru) like '%' || v_q || '%' or i.slug like '%' || v_q || '%'
  ), '[]'::jsonb);
end $$;

create or replace function public.admin_upsert_item(p_item jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_row public.items;
begin
  perform public.require_admin();
  if p_item ? 'id' and nullif(p_item->>'id','') is not null then
    update public.items set
      name_en = coalesce(p_item->>'name_en', name_en),
      name_ru = coalesce(p_item->>'name_ru', name_ru),
      category = coalesce(p_item->>'category', category),
      difficulty = coalesce(p_item->>'difficulty', difficulty),
      aliases = case when p_item ? 'aliases' then array(select jsonb_array_elements_text(p_item->'aliases')) else aliases end,
      not_aliases = case when p_item ? 'not_aliases' then array(select jsonb_array_elements_text(p_item->'not_aliases')) else not_aliases end,
      description = coalesce(p_item->>'description', description),
      verification_prompt = coalesce(p_item->>'verification_prompt', verification_prompt),
      selection_weight = coalesce((p_item->>'selection_weight')::numeric, selection_weight),
      icon = coalesce(p_item->>'icon', icon),
      active = coalesce((p_item->>'active')::boolean, active)
    where id = (p_item->>'id')::uuid
    returning * into v_row;
  else
    insert into public.items (slug, name_en, name_ru, category, difficulty, aliases, not_aliases, description, verification_prompt, selection_weight, icon, active)
    values (
      lower(regexp_replace(coalesce(p_item->>'slug', p_item->>'name_en'), '[^a-z0-9]+', '_', 'g')),
      p_item->>'name_en',
      coalesce(p_item->>'name_ru', p_item->>'name_en'),
      coalesce(p_item->>'category', 'kitchen'),
      coalesce(p_item->>'difficulty', 'easy'),
      coalesce(array(select jsonb_array_elements_text(p_item->'aliases')), '{}'),
      coalesce(array(select jsonb_array_elements_text(p_item->'not_aliases')), '{}'),
      coalesce(p_item->>'description', ''),
      coalesce(p_item->>'verification_prompt', ''),
      coalesce((p_item->>'selection_weight')::numeric, 1),
      coalesce(p_item->>'icon', '📦'),
      coalesce((p_item->>'active')::boolean, true)
    ) returning * into v_row;
  end if;
  return to_jsonb(v_row);
end $$;

create or replace function public.admin_set_item_active(p_item_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  update public.items set active = p_active where id = p_item_id;
end $$;

create or replace function public.admin_list_users(p_search text default null, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_q text := lower(trim(coalesce(p_search, '')));
begin
  perform public.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', id, 'username', username, 'display_name', display_name, 'rating', rating,
      'rank_tier', rank_tier, 'matches_played', matches_played, 'wins', wins,
      'banned_at', banned_at, 'is_test', is_test, 'created_at', created_at
    ) order by created_at desc)
    from (
      select * from public.profiles
      where v_q = '' or username like '%' || v_q || '%' or lower(display_name) like '%' || v_q || '%'
      order by created_at desc limit 50 offset greatest(coalesce(p_offset, 0), 0)
    ) u
  ), '[]'::jsonb);
end $$;

create or replace function public.admin_ban_user(p_user_id uuid, p_banned boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  update public.profiles set banned_at = case when p_banned then now() else null end where id = p_user_id;
end $$;

create or replace function public.admin_list_reports(p_status text default 'open') returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', r.id, 'reason', r.reason, 'details', r.details, 'status', r.status,
      'match_id', r.match_id, 'created_at', r.created_at,
      'reporter', pr.username, 'reported', pd.username
    ) order by r.created_at desc)
    from public.reports r
    left join public.profiles pr on pr.id = r.reporter_id
    left join public.profiles pd on pd.id = r.reported_user_id
    where p_status is null or p_status = 'all' or r.status = p_status
  ), '[]'::jsonb);
end $$;

create or replace function public.admin_resolve_report(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if p_status not in ('open','reviewing','resolved','dismissed') then raise exception 'BAD_REQUEST'; end if;
  update public.reports set status = p_status where id = p_id;
end $$;

create or replace function public.admin_list_matches(p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', id, 'mode', mode, 'status', status, 'match_type', match_type,
      'rated', rated, 'test_mode', test_mode, 'end_reason', end_reason,
      'created_at', created_at, 'completed_at', completed_at
    ) order by created_at desc)
    from (select * from public.matches order by created_at desc limit 50 offset greatest(coalesce(p_offset, 0), 0)) m
  ), '[]'::jsonb);
end $$;

create or replace function public.admin_verification_failures(p_limit integer default 50) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id, 'item', i.name_en, 'reason_code', s.reason_code,
      'confidence', s.verification_confidence, 'provider', s.provider,
      'suspicious', s.suspicious, 'suspicious_reason', s.suspicious_reason,
      'latency_ms', s.provider_latency_ms, 'created_at', s.created_at
    ) order by s.created_at desc)
    from (
      select * from public.submissions
      where verification_status in ('rejected','error') or suspicious = true
      order by created_at desc limit least(greatest(coalesce(p_limit, 50), 1), 100)
    ) s
    join public.items i on i.id = s.item_id
  ), '[]'::jsonb);
end $$;

create or replace function public.admin_metrics() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_admin();
  return jsonb_build_object(
    'users_total', (select count(*) from public.profiles where is_test = false),
    'active_24h', (select count(*) from public.profiles where is_test = false and last_seen_at > now() - interval '24 hours'),
    'matches_total', (select count(*) from public.matches),
    'matches_completed', (select count(*) from public.matches where status = 'completed'),
    'items_active', (select count(*) from public.items where active = true),
    'open_reports', (select count(*) from public.reports where status = 'open'),
    'accept_rate', (select coalesce(round(avg(case when verification_status = 'accepted' then 1.0 else 0.0 end), 3), 0) from public.submissions where verification_status in ('accepted','rejected')),
    'avg_verify_ms', (select coalesce(round(avg(provider_latency_ms))::integer, 0) from public.submissions where provider_latency_ms is not null)
  );
end $$;

-- ---------------------------------------------------------------------------
-- Analytics (no PII, rate limited)
-- ---------------------------------------------------------------------------
create or replace function public.track_event(p_name text, p_props jsonb default '{}') returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is not null then
    perform public.check_rate_limit('ev:' || v_uid::text, 60, 60);
  end if;
  if p_name is null or char_length(p_name) not between 1 and 64 then return; end if;
  insert into public.analytics_events (user_id, name, props)
  values (v_uid, p_name, coalesce(p_props, '{}'::jsonb));
end $$;
