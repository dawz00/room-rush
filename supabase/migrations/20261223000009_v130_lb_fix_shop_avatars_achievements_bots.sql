-- ROOM RUSH — 0009 Fix get_leaderboard record-cast bug, trim tag clutter, expand Shop (Avatars/Frames/Titles), 20 Achievements

-- 1. Minimal, clean player tags (max 1 high-priority auto badge in lists to avoid visual clutter)
create or replace function public.compute_player_tags(p public.profiles) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_rank integer;
begin
  if not p.is_test and p.banned_at is null and p.matches_played > 0 then
    select rk into v_rank from (
      select id, row_number() over (order by rating desc, wins desc, created_at asc)::integer as rk
      from public.profiles where is_test = false and banned_at is null
    ) t where t.id = p.id;

    if v_rank is not null and v_rank <= 3 then
      return jsonb_build_array(jsonb_build_object('code','top3','label','TOP ' || v_rank::text,'color','#EBB73B','icon','🏆'));
    end if;
  end if;

  if p.current_streak >= 3 then
    return jsonb_build_array(jsonb_build_object('code','streak','label',p.current_streak::text || 'W','color','#F07A82','icon','🔥'));
  end if;

  if p.player_number is not null and p.player_number <= 10 then
    return jsonb_build_array(jsonb_build_object('code','pioneer','label','OG #' || p.player_number::text,'color','#4EB8F5','icon','⭐'));
  end if;

  return '[]'::jsonb;
end $$;

-- 2. Fixed get_leaderboard (joins actual public.profiles row so compute_player_tags(pr) NEVER fails cast)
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
        'equipped_title', pr.equipped_title, 'tags', public.compute_player_tags(pr)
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
        'equipped_title', pr.equipped_title, 'tags', public.compute_player_tags(pr)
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
        'equipped_title', pr.equipped_title, 'tags', public.compute_player_tags(pr)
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

-- 3. Expand cosmetics slot check to include 'avatar'
alter table public.cosmetics drop constraint if exists cosmetics_slot_check;
alter table public.cosmetics add constraint cosmetics_slot_check check (slot in ('frame','title','avatar'));

-- Free starter avatars remain: fox, cat, dog, panda, owl, tiger (available to everyone from day 1).
-- Cool / funny premium avatars live in the Shop!
insert into public.cosmetics (code, slot, name_en, name_ru, description_en, description_ru, price_coins, required_achievement, accent_color, icon, sort) values
  -- Premium Avatars (14)
  ('avatar_frog',      'avatar', 'Lucky Frog',       'Удачливая лягушка',  'Chill green frog energy.',           'Спокойный вайб лягушки.',            40,  null,                 '#4B9B60', '🐸', 20),
  ('avatar_robot',     'avatar', 'Turbo Bot',        'Турбо-бот',          'Precision item-scanning unit.',      'Робот для поиска предметов.',        60,  null,                 '#4EB8F5', '🤖', 21),
  ('avatar_ghost',     'avatar', 'Sneaky Ghost',     'Хитрый призрак',     'Appears with the item first.',       'Появляется с предметом первым.',     70,  null,                 '#8E9AAF', '👻', 22),
  ('avatar_octopus',   'avatar', 'Eight Arms',       'Восемь рук',         'Grabs items twice as fast.',         'Ловит предметы восемью руками.',     90,  null,                 '#9D8DF5', '🐙', 23),
  ('avatar_unicorn',   'avatar', 'Rare Unicorn',     'Редкий единорог',    'Brings magic luck to rounds.',       'Магическая удача в раундах.',        120, null,                 '#E26DA5', '🦄', 24),
  ('avatar_alien',     'avatar', 'House Alien',      'Домашний пришелец',  'Studying Earth spoons.',             'Изучает земные ложки.',              130, null,                 '#46C792', '👽', 25),
  ('avatar_ninja',     'avatar', 'Room Ninja',       'Ниндзя комнат',      'Zero footsteps, fast snap.',         'Бесшумный и молниеносный.',          160, null,                 '#3D5A80', '🥷', 26),
  ('avatar_chef',      'avatar', 'Head Chef',        'Шеф-повар',          'Unstoppable in kitchen rounds.',     'Король кухонных раундов.',           170, 'kitchen_expert',     '#F07A82', '👨‍🍳', 27),
  ('avatar_detective', 'avatar', 'Detective',        'Детектив',           'Never misses a hidden item.',        'Найдёт любую спрятанную вещь.',      180, 'items_25',           '#639BF5', '🕵️', 28),
  ('avatar_dino',      'avatar', 'Tiny T-Rex',       'Мини-тирекс',        'Big stomp, fast find.',              'Шумный, но очень быстрый.',          190, null,                 '#69C974', '🦖', 29),
  ('avatar_pirate',    'avatar', 'Sofa Pirate',      'Пират дивана',       'Hunts treasure between cushions.',   'Ищет сокровища под подушками.',      210, null,                 '#D49A1A', '🏴‍☠️', 30),
  ('avatar_wizard',    'avatar', 'Item Wizard',      'Волшебник поиска',   'Summons missing remotes.',           'Призывает пропавшие пульты.',        240, 'wins_10',            '#7A68DC', '🧙', 31),
  ('avatar_astronaut', 'avatar', 'Astro Hunter',     'Астронавт',          'Out-of-this-world find speed.',      'Космическая скорость поиска.',       260, null,                 '#49C7BA', '🧑‍🚀', 32),
  ('avatar_dragon',    'avatar', 'Gold Dragon',      'Золотой дракон',     'Unlocked with 25 Wins or coins.',    'За 25 побед или монеты.',            350, 'wins_25',            '#EBB73B', '🐉', 33),

  -- Extra Frames (3 new -> 8 total)
  ('frame_aurora',     'frame',  'Aurora Glow',      'Северное сияние',    'Soft teal-blue competitive ring.',   'Мягкая бирюзовая рамка.',            180, 'daily_streak_3',     '#49C7BA', '🌌', 6),
  ('frame_frost',      'frame',  'Frost Crystal',    'Ледяной кристалл',   'Crisp silver-ice border.',           'Чистая ледяная рамка.',              200, null,                 '#94D2F5', '❄️', 7),
  ('frame_obsidian',   'frame',  'Ember Ring',       'Тлеющий уголь',      'Deep fiery crimson-gold rim.',       'Глубокая огненная рамка.',           260, 'wins_10',            '#E85D68', '🌋', 8),

  -- Extra Titles (3 new -> 8 total)
  ('title_ninja',      'title',  'Sofa Ninja',       'Диванный ниндзя',    'Fast in the living room.',           'Мастер поиска в гостиной.',          120, null,                 '#639BF5', '🥷', 15),
  ('title_sniper',     'title',  'Item Sniper',      'Снайпер вещей',      'Hits targets on the first try.',     'Снимает предмет с первой попытки.',  200, 'perfect_match',      '#46C792', '🎯', 16),
  ('title_rush',       'title',  'Rush Master',      'Мастер раша',        'True ROOM RUSH specialist.',         'Настоящий мастер ROOM RUSH.',        320, 'wins_25',            '#EBB73B', '👑', 17)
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

-- Update get_shop_items, buy_cosmetic, equip_cosmetic to support slot = 'avatar'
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
  v_c public.cosmetics;
  v_p public.profiles;
  v_owned_count integer;
begin
  select * into v_c from public.cosmetics where code = p_code;
  if not found then raise exception 'NOT_FOUND'; end if;

  select * into v_p from public.profiles where id = v_uid for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  if p_code = any(v_p.unlocked_cosmetics) then
    return jsonb_build_object('coins', v_p.coins, 'already_owned', true);
  end if;

  if v_p.coins < v_c.price_coins then raise exception 'NOT_ENOUGH_COINS'; end if;

  update public.profiles
  set coins = coins - v_c.price_coins,
      unlocked_cosmetics = array_append(unlocked_cosmetics, p_code),
      equipped_frame = case when v_c.slot = 'frame' then p_code else equipped_frame end,
      equipped_title = case when v_c.slot = 'title' then p_code else equipped_title end,
      avatar = case when v_c.slot = 'avatar' then replace(p_code, 'avatar_', '') else avatar end
  where id = v_uid
  returning * into v_p;

  v_owned_count := coalesce(array_length(v_p.unlocked_cosmetics, 1), 0);
  if v_owned_count >= 1 then perform public.unlock_achievement_internal(v_uid, 'collector_1', null); end if;
  if v_owned_count >= 3 then perform public.unlock_achievement_internal(v_uid, 'collector_3', null); end if;
  if v_p.equipped_frame is not null and v_p.equipped_title is not null then
    perform public.unlock_achievement_internal(v_uid, 'fashion_icon', null);
  end if;

  return jsonb_build_object('coins', v_p.coins, 'equipped', true);
end $$;

create or replace function public.equip_cosmetic(p_code text, p_slot text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_p public.profiles;
  v_c public.cosmetics;
  v_has_ach boolean := false;
begin
  if p_slot not in ('frame','title','avatar') then raise exception 'BAD_REQUEST'; end if;
  if p_code is null or p_code = '' then
    if p_slot = 'frame' then update public.profiles set equipped_frame = null where id = v_uid;
    elsif p_slot = 'title' then update public.profiles set equipped_title = null where id = v_uid;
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

  if not (p_code = any(v_p.unlocked_cosmetics) or v_has_ach) then
    raise exception 'NOT_OWNED';
  end if;

  if p_slot = 'frame' then
    update public.profiles set equipped_frame = p_code where id = v_uid;
  elsif p_slot = 'title' then
    update public.profiles set equipped_title = p_code where id = v_uid;
  else
    update public.profiles set avatar = replace(p_code, 'avatar_', '') where id = v_uid;
  end if;

  select * into v_p from public.profiles where id = v_uid;
  if v_p.equipped_frame is not null and v_p.equipped_title is not null then
    perform public.unlock_achievement_internal(v_uid, 'fashion_icon', null);
  end if;
end $$;

-- 4. Expand achievements from 9 -> 20 fun milestones
insert into public.achievements (code, title, title_ru, description, description_ru, icon, sort) values
  ('items_10',          'Warm Up',            'Разминка',             'Verify 10 household items.',                   'Найдите 10 предметов.',                          '🔎', 10),
  ('items_25',          'Sharp Hunter',       'Охотник',              'Verify 25 household items.',                   'Найдите 25 предметов.',                          '🎯', 11),
  ('items_50',          'Home Radar',         'Радар дома',           'Verify 50 household items.',                   'Найдите 50 предметов.',                          '📡', 12),
  ('wins_10',           '10 Wins',            '10 побед',             'Win 10 competitive matches.',                  'Выиграйте 10 матчей.',                           '🥇', 13),
  ('wins_25',           '25 Wins',            '25 побед',             'Win 25 competitive matches.',                  'Выиграйте 25 матчей.',                           '👑', 14),
  ('streak_3',          'Hat Trick',          'Хет-трик',             'Win 3 matches in a row.',                      'Выиграйте 3 матча подряд.',                      '✨', 15),
  ('daily_first',       'Daily Rookie',       'Первый дейлик',        'Finish your first Daily Rush.',                'Пройдите первый Daily Rush.',                    '📅', 16),
  ('daily_streak_3',    '3-Day Habit',        '3 дня подряд',         'Complete Daily Rush 3 days in a row.',         'Проходите Daily Rush 3 дня подряд.',             '🗓️', 17),
  ('collector_1',       'First Style',        'Первый стиль',         'Unlock your first Shop item.',                 'Откройте первый предмет в магазине.',            '🛍️', 18),
  ('collector_3',       'Collector',          'Коллекционер',         'Unlock 3 items in the Shop.',                  'Откройте 3 предмета в магазине.',                '🎁', 19),
  ('fashion_icon',      'Style Icon',         'Икона стиля',          'Equip both a frame and a title.',              'Наденьте одновременно рамку и звание.',          '🌟', 20)
on conflict (code) do nothing;

-- Keep evaluate_achievements_internal aware of new milestones
create or replace function public.evaluate_achievements_internal(p_match_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_mp record;
  v_p public.profiles;
  v_has_fast boolean;
  v_clean_win boolean;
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
    if v_p.wins >= 10 then perform public.unlock_achievement_internal(v_p.id, 'wins_10', p_match_id); end if;
    if v_p.wins >= 25 then perform public.unlock_achievement_internal(v_p.id, 'wins_25', p_match_id); end if;
    if v_p.current_streak >= 3 or v_p.best_streak >= 3 then perform public.unlock_achievement_internal(v_p.id, 'streak_3', p_match_id); end if;
    if v_p.current_streak >= 10 or v_p.best_streak >= 10 then perform public.unlock_achievement_internal(v_p.id, 'streak_10', p_match_id); end if;
    if v_p.items_found >= 10 then perform public.unlock_achievement_internal(v_p.id, 'items_10', p_match_id); end if;
    if v_p.items_found >= 25 then perform public.unlock_achievement_internal(v_p.id, 'items_25', p_match_id); end if;
    if v_p.items_found >= 50 then perform public.unlock_achievement_internal(v_p.id, 'items_50', p_match_id); end if;
    if v_p.items_found >= 100 then perform public.unlock_achievement_internal(v_p.id, 'items_100', p_match_id); end if;

    select exists (
      select 1 from public.submissions
      where match_id = p_match_id and user_id = v_p.id
        and verification_status = 'accepted' and effective_ms < 5000
    ) into v_has_fast;
    if v_has_fast then perform public.unlock_achievement_internal(v_p.id, 'fast_finder', p_match_id); end if;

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

      v_running_me := 0; v_running_opp := 0; v_trailed_0_2 := false;
      for v_r in
        select winner_team from public.rounds
        where match_id = p_match_id and status = 'completed' order by round_number asc
      loop
        if v_r.winner_team = v_mp.team then v_running_me := v_running_me + 1;
        elsif v_r.winner_team is not null then v_running_opp := v_running_opp + 1;
        end if;
        if v_running_me = 0 and v_running_opp >= 2 then v_trailed_0_2 := true; end if;
      end loop;
      if v_trailed_0_2 then perform public.unlock_achievement_internal(v_p.id, 'comeback_winner', p_match_id); end if;
    end if;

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
