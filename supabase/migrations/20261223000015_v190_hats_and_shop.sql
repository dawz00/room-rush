-- ROOM RUSH — v1.9.0 Avatar Hats & Head Accessories (14 items)

-- 1. Profile column for equipped hat / accessory
alter table public.profiles add column if not exists equipped_hat text;

-- 2. Expand cosmetics slot check to include 'hat'
alter table public.cosmetics drop constraint if exists cosmetics_slot_check;
alter table public.cosmetics add constraint cosmetics_slot_check check (slot in ('frame','title','avatar','pet','hat'));

-- 3. Seed 14 hats & head accessories
insert into public.cosmetics (code, slot, name_en, name_ru, description_en, description_ru, price_coins, required_achievement, accent_color, icon, sort) values
  ('hat_cap',        'hat', 'Blue Cap',       'Кепка',            'Classic street cap on top.',       'Классическая кепка сверху.',       35,  null, '#4EB8F5', '🧢', 60),
  ('hat_bow',        'hat', 'Cute Bow',       'Бантик',           'Playful pink ribbon bow.',         'Яркий бантик на аватарку.',        40,  null, '#F07A82', '🎀', 61),
  ('hat_leaf',       'hat', 'Sprout',         'Росточек',         'Tiny fresh green sprout.',         'Свежий зелёный росточек.',         45,  null, '#69C974', '🌱', 62),
  ('hat_flower',     'hat', 'Blossom',        'Цветочек',         'Spring cherry blossom charm.',     'Нежный весенний цветочек.',        50,  null, '#F5A3B7', '🌸', 63),
  ('hat_sunglasses', 'hat', 'Shades',         'Очки',             'Too cool for the lobby.',          'Слишком крут для этого лобби.',    50,  null, '#5E728A', '🕶️', 64),
  ('hat_party',      'hat', 'Party Cone',     'Колпак',           'Every round is a celebration.',    'Каждый раунд как праздник.',       55,  null, '#F59E56', '🥳', 65),
  ('hat_beanie',     'hat', 'Cozy Beanie',    'Шапочка',          'Warm knitted speed hat.',          'Тёплая вязаная шапочка.',          60,  null, '#E07A5F', '🧶', 66),
  ('hat_headband',   'hat', 'Pro Headset',    'Наушники',         'Focused esports headphones.',      'Киберспортивный фокус.',           65,  null, '#49C7BA', '🎧', 67),
  ('hat_beret',      'hat', 'Artist Beret',   'Берет',            'Classy creative vibe.',            'Стильный творческий берет.',       70,  null, '#9D8DF5', '🎨', 68),
  ('hat_pirate',     'hat', 'Pirate Hat',     'Треуголка',        'Captain of the sofa seas.',        'Капитан диванных морей.',          110, null, '#D49A1A', '🏴‍☠️', 69),
  ('hat_tophat',     'hat', 'Top Hat',        'Цилиндр',          'Fancy gentleman speedrunner.',     'Джентльмен скоростного поиска.',   120, null, '#8E9AAF', '🎩', 70),
  ('hat_wizard',     'hat', 'Wizard Hat',     'Колпак мага',      'Magically spots lost keys.',       'Магически находит ключи.',         160, null, '#7A68DC', '🧙', 71),
  ('hat_halo',       'hat', 'Golden Halo',    'Нимб',             'Pure zero-cheat energy.',          'Чистая энергия без читов.',        210, null, '#F4D35E', '😇', 72),
  ('hat_crown',      'hat', 'Royal Crown',    'Корона',           'Heavy rests the room king.',       'Корона короля комнаты.',           280, null, '#FFC83D', '👑', 73)
on conflict (code) do update set
  name_en = excluded.name_en,
  name_ru = excluded.name_ru,
  description_en = excluded.description_en,
  description_ru = excluded.description_ru,
  price_coins = excluded.price_coins,
  required_achievement = excluded.required_achievement,
  accent_color = excluded.accent_color,
  icon = excluded.icon,
  sort = excluded.sort;

-- 4. Update profile_to_json & public_player_json to expose equipped_hat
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
    'coins', p.coins,
    'player_number', p.player_number,
    'equipped_frame', p.equipped_frame,
    'equipped_title', p.equipped_title,
    'equipped_pet', p.equipped_pet,
    'equipped_pet_tint', p.equipped_pet_tint,
    'equipped_hat', p.equipped_hat,
    'unlocked_cosmetics', to_jsonb(p.unlocked_cosmetics),
    'tags', public.compute_player_tags(p),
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
    'player_number', p.player_number,
    'equipped_frame', p.equipped_frame,
    'equipped_title', p.equipped_title,
    'equipped_pet', p.equipped_pet,
    'equipped_pet_tint', p.equipped_pet_tint,
    'equipped_hat', p.equipped_hat,
    'tags', public.compute_player_tags(p),
    'is_friend', exists (
      select 1 from public.friendships f
      where f.status = 'accepted'
        and ((f.requester_id = p_viewer and f.receiver_id = p.id) or (f.receiver_id = p_viewer and f.requester_id = p.id))
    ),
    'online', p.last_seen_at > now() - interval '60 seconds'
  )
$$;

-- 5. Update get_leaderboard to include equipped_hat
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
          row_number() over (order by coalesce(w.wpts, 0) desc, p.rating desc, p.wins desc, p.created_at asc)::integer as rk,
          p.id as uid,
          coalesce(w.wpts, 0) as weekly_points
        from public.profiles p
        left join weekly w on w.user_id = p.id
        where p.is_test = false and p.banned_at is null
      )
      select jsonb_agg(jsonb_build_object(
        'rank', r.rk, 'user_id', pr.id, 'username', pr.username, 'display_name', pr.display_name,
        'avatar', pr.avatar, 'rank_tier', pr.rank_tier, 'rating', pr.rating, 'wins', pr.wins,
        'weekly_points', r.weekly_points, 'is_me', pr.id = v_uid, 'is_admin', public.is_admin(pr.id),
        'current_streak', pr.current_streak, 'equipped_frame', pr.equipped_frame,
        'equipped_title', pr.equipped_title, 'equipped_pet', pr.equipped_pet,
        'equipped_pet_tint', pr.equipped_pet_tint, 'equipped_hat', pr.equipped_hat,
        'tags', public.compute_player_tags(pr)
      ) order by r.rk asc)
      from (
        select r2.rk, r2.uid, r2.weekly_points
        from ranked r2
        join public.profiles p2 on p2.id = r2.uid
        where (v_q = '' or p2.username like v_q || '%' or lower(p2.display_name) like '%' || v_q || '%')
        order by r2.rk asc limit v_lim offset v_off
      ) r
      join public.profiles pr on pr.id = r.uid
    ), '[]'::jsonb);
  elsif p_scope = 'friends' then
    return coalesce((
      with allowed as (
        select v_uid as id
        union
        select case when f.requester_id = v_uid then f.receiver_id else f.requester_id end
        from public.friendships f where f.status = 'accepted' and (f.requester_id = v_uid or f.receiver_id = v_uid)
      ),
      ranked as (
        select
          row_number() over (order by p.rating desc, p.wins desc, p.created_at asc)::integer as rk,
          p.id as uid
        from public.profiles p join allowed a on a.id = p.id where p.banned_at is null
      )
      select jsonb_agg(jsonb_build_object(
        'rank', r.rk, 'user_id', pr.id, 'username', pr.username, 'display_name', pr.display_name,
        'avatar', pr.avatar, 'rank_tier', pr.rank_tier, 'rating', pr.rating, 'wins', pr.wins,
        'is_me', pr.id = v_uid, 'is_admin', public.is_admin(pr.id),
        'current_streak', pr.current_streak, 'equipped_frame', pr.equipped_frame,
        'equipped_title', pr.equipped_title, 'equipped_pet', pr.equipped_pet,
        'equipped_pet_tint', pr.equipped_pet_tint, 'equipped_hat', pr.equipped_hat,
        'tags', public.compute_player_tags(pr)
      ) order by r.rk asc)
      from (
        select r2.rk, r2.uid
        from ranked r2
        join public.profiles p2 on p2.id = r2.uid
        where (v_q = '' or p2.username like v_q || '%' or lower(p2.display_name) like '%' || v_q || '%')
        order by r2.rk asc limit v_lim offset v_off
      ) r
      join public.profiles pr on pr.id = r.uid
    ), '[]'::jsonb);
  else
    return coalesce((
      with ranked as (
        select
          row_number() over (order by p.rating desc, p.wins desc, p.created_at asc)::integer as rk,
          p.id as uid
        from public.profiles p where p.is_test = false and p.banned_at is null
      )
      select jsonb_agg(jsonb_build_object(
        'rank', r.rk, 'user_id', pr.id, 'username', pr.username, 'display_name', pr.display_name,
        'avatar', pr.avatar, 'rank_tier', pr.rank_tier, 'rating', pr.rating, 'wins', pr.wins,
        'is_me', pr.id = v_uid, 'is_admin', public.is_admin(pr.id),
        'current_streak', pr.current_streak, 'equipped_frame', pr.equipped_frame,
        'equipped_title', pr.equipped_title, 'equipped_pet', pr.equipped_pet,
        'equipped_pet_tint', pr.equipped_pet_tint, 'equipped_hat', pr.equipped_hat,
        'tags', public.compute_player_tags(pr)
      ) order by r.rk asc)
      from (
        select r2.rk, r2.uid
        from ranked r2
        join public.profiles p2 on p2.id = r2.uid
        where (v_q = '' or p2.username like v_q || '%' or lower(p2.display_name) like '%' || v_q || '%')
        order by r2.rk asc limit v_lim offset v_off
      ) r
      join public.profiles pr on pr.id = r.uid
    ), '[]'::jsonb);
  end if;
end $$;

-- 6. Update get_shop_items, buy_cosmetic, equip_cosmetic for 'hat'
create or replace function public.get_shop_items() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'code', c.code,
    'slot', c.slot,
    'name_en', c.name_en,
    'name_ru', c.name_ru,
    'description_en', c.description_en,
    'description_ru', c.description_ru,
    'price_coins', c.price_coins,
    'required_achievement', c.required_achievement,
    'accent_color', c.accent_color,
    'icon', c.icon,
    'owned', (
      c.code = any(p.unlocked_cosmetics)
      or (c.required_achievement is not null and exists (
        select 1 from public.user_achievements ua
        join public.achievements a on a.id = ua.achievement_id
        where ua.user_id = p.id and a.code = c.required_achievement
      ))
    ),
    'equipped', (
      p.equipped_frame = c.code
      or p.equipped_title = c.code
      or p.equipped_pet = c.code
      or p.equipped_hat = c.code
      or (c.slot = 'avatar' and p.avatar = replace(c.code, 'avatar_', ''))
    )
  ) order by c.sort asc), '[]'::jsonb)
  from public.cosmetics c
  cross join public.profiles p
  where p.id = auth.uid()
$$;

create or replace function public.buy_cosmetic(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_is_admin boolean := public.is_admin(v_uid);
  v_c public.cosmetics;
  v_p public.profiles;
  v_cost integer;
  v_owned_count integer;
begin
  select * into v_c from public.cosmetics where code = p_code;
  if not found then raise exception 'NOT_FOUND'; end if;

  select * into v_p from public.profiles where id = v_uid for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  if p_code = any(v_p.unlocked_cosmetics) then
    return jsonb_build_object('coins', v_p.coins, 'already_owned', true);
  end if;

  v_cost := case when v_is_admin then 0 else v_c.price_coins end;

  if v_p.coins < v_cost then raise exception 'NOT_ENOUGH_COINS'; end if;

  update public.profiles
  set coins = coins - v_cost,
      unlocked_cosmetics = array_append(unlocked_cosmetics, p_code),
      equipped_frame = case when v_c.slot = 'frame' then p_code else equipped_frame end,
      equipped_title = case when v_c.slot = 'title' then p_code else equipped_title end,
      equipped_pet = case when v_c.slot = 'pet' then p_code else equipped_pet end,
      equipped_hat = case when v_c.slot = 'hat' then p_code else equipped_hat end,
      avatar = case when v_c.slot = 'avatar' then replace(p_code, 'avatar_', '') else avatar end
  where id = v_uid
  returning * into v_p;

  v_owned_count := coalesce(array_length(v_p.unlocked_cosmetics, 1), 0);
  if v_owned_count >= 1 then perform public.unlock_achievement_internal(v_uid, 'collector_1', null); end if;
  if v_owned_count >= 3 then perform public.unlock_achievement_internal(v_uid, 'collector_3', null); end if;
  if v_owned_count >= 5 then perform public.unlock_achievement_internal(v_uid, 'collector_5', null); end if;
  if v_p.equipped_pet is not null then perform public.unlock_achievement_internal(v_uid, 'pet_owner', null); end if;
  if v_p.equipped_frame is not null and v_p.equipped_title is not null then
    perform public.unlock_achievement_internal(v_uid, 'fashion_icon', null);
  end if;

  return jsonb_build_object('coins', v_p.coins, 'equipped', true, 'admin_free', v_is_admin);
end $$;

create or replace function public.equip_cosmetic(p_code text, p_slot text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_is_admin boolean := public.is_admin(v_uid);
  v_p public.profiles;
  v_c public.cosmetics;
  v_has_ach boolean := false;
begin
  if p_slot not in ('frame','title','avatar','pet','hat') then raise exception 'BAD_REQUEST'; end if;
  if p_code is null or p_code = '' then
    if p_slot = 'frame' then update public.profiles set equipped_frame = null where id = v_uid;
    elsif p_slot = 'title' then update public.profiles set equipped_title = null where id = v_uid;
    elsif p_slot = 'pet' then update public.profiles set equipped_pet = null where id = v_uid;
    elsif p_slot = 'hat' then update public.profiles set equipped_hat = null where id = v_uid;
    else update public.profiles set avatar = 'fox' where id = v_uid;
    end if;
    return;
  end if;

  select * into v_c from public.cosmetics where code = p_code and slot = p_slot;
  if not found then raise exception 'NOT_FOUND'; end if;

  select * into v_p from public.profiles where id = v_uid;
  if v_c.required_achievement is not null then
    select exists (
      select 1 from public.user_achievements ua join public.achievements a on a.id = ua.achievement_id
      where ua.user_id = v_uid and a.code = v_c.required_achievement
    ) into v_has_ach;
  end if;

  if not (v_is_admin or p_code = any(v_p.unlocked_cosmetics) or v_has_ach) then
    raise exception 'NOT_OWNED';
  end if;

  if p_slot = 'frame' then
    update public.profiles set equipped_frame = p_code where id = v_uid;
  elsif p_slot = 'title' then
    update public.profiles set equipped_title = p_code where id = v_uid;
  elsif p_slot = 'pet' then
    update public.profiles set equipped_pet = p_code where id = v_uid;
    perform public.unlock_achievement_internal(v_uid, 'pet_owner', null);
  elsif p_slot = 'hat' then
    update public.profiles set equipped_hat = p_code where id = v_uid;
  else
    update public.profiles set avatar = replace(p_code, 'avatar_', '') where id = v_uid;
  end if;

  select * into v_p from public.profiles where id = v_uid;
  if v_p.equipped_frame is not null and v_p.equipped_title is not null then
    perform public.unlock_achievement_internal(v_uid, 'fashion_icon', null);
  end if;
end $$;
