-- ROOM RUSH — v1.8.0 Golden & Styled Frames, 5 New Achievements (25 total), Weekly Shop Support

-- 1. Add 5 new golden / yellow & multi-accent frames
insert into public.cosmetics (code, slot, name_en, name_ru, description_en, description_ru, price_coins, required_achievement, accent_color, icon, sort) values
  ('frame_honey',     'frame', 'Honey Glow',    'Медовый луч',      'Warm golden amber border.',          'Тёплая медово-золотая рамка.',     90,  null,         '#F2C14E', '🍯', 9),
  ('frame_spark',     'frame', 'Gold Pulse',    'Золотой импульс',  'Dashed electric gold ring.',         'Штриховая золотая рамка.',         140, null,         '#FFD166', '⚡', 10),
  ('frame_solar',     'frame', 'Solar Eclipse', 'Солнечный двойник','Double gold and coral rim.',         'Двойная золото-коралловая рамка.', 190, null,         '#F5B700', '☀️', 11),
  ('frame_starlight', 'frame', 'Starlight Duo', 'Звёздный контур',  'Dual gold and sky-blue glow.',       'Двойная золото-небесная рамка.',   220, null,         '#F4D35E', '✨', 12),
  ('frame_crown',     'frame', 'Champion Crown','Корона чемпиона',  'Double royal gold rim with crown.',  'Королевское золото с короной.',    340, 'wins_50',    '#FFC83D', '👑', 13)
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

-- 2. Add 5 more achievements (20 -> 25 total)
insert into public.achievements (code, title, title_ru, description, description_ru, icon, sort) values
  ('pet_owner',   'Pet Buddy',     'Первый питомец',     'Equip your first mini-pet.',          'Наденьте своего первого мини-питомца.', '🐾', 21),
  ('collector_5', 'Trendsetter',   'Модник',             'Unlock 5 items in the Shop.',         'Откройте 5 предметов в магазине.',      '💎', 22),
  ('club_member', 'Team Spirit',   'Командный игрок',    'Join or create a club.',              'Вступите в клуб или создайте свой.',    '🛡️', 23),
  ('wins_50',     'Room Legend',   'Легенда комнат',     'Win 50 competitive matches.',         'Выиграйте 50 матчей.',                  '🏆', 24),
  ('items_150',   'Master Finder', 'Сыщик экстра-класса','Verify 150 household items.',         'Найдите 150 предметов.',                '🧭', 25)
on conflict (code) do nothing;

-- 3. Update buy_cosmetic to also grant collector_5 & pet_owner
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

-- 4. Update equip_cosmetic to also grant pet_owner
create or replace function public.equip_cosmetic(p_code text, p_slot text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_is_admin boolean := public.is_admin(v_uid);
  v_p public.profiles;
  v_c public.cosmetics;
  v_has_ach boolean := false;
begin
  if p_slot not in ('frame','title','avatar','pet') then raise exception 'BAD_REQUEST'; end if;
  if p_code is null or p_code = '' then
    if p_slot = 'frame' then update public.profiles set equipped_frame = null where id = v_uid;
    elsif p_slot = 'title' then update public.profiles set equipped_title = null where id = v_uid;
    elsif p_slot = 'pet' then update public.profiles set equipped_pet = null where id = v_uid;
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
  else
    update public.profiles set avatar = replace(p_code, 'avatar_', '') where id = v_uid;
  end if;

  select * into v_p from public.profiles where id = v_uid;
  if v_p.equipped_frame is not null and v_p.equipped_title is not null then
    perform public.unlock_achievement_internal(v_uid, 'fashion_icon', null);
  end if;
end $$;

-- 5. Update evaluate_achievements_internal to also grant wins_50 & items_150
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
    if v_p.wins >= 50 then perform public.unlock_achievement_internal(v_p.id, 'wins_50', p_match_id); end if;
    if v_p.current_streak >= 3 or v_p.best_streak >= 3 then perform public.unlock_achievement_internal(v_p.id, 'streak_3', p_match_id); end if;
    if v_p.current_streak >= 10 or v_p.best_streak >= 10 then perform public.unlock_achievement_internal(v_p.id, 'streak_10', p_match_id); end if;
    if v_p.items_found >= 10 then perform public.unlock_achievement_internal(v_p.id, 'items_10', p_match_id); end if;
    if v_p.items_found >= 25 then perform public.unlock_achievement_internal(v_p.id, 'items_25', p_match_id); end if;
    if v_p.items_found >= 50 then perform public.unlock_achievement_internal(v_p.id, 'items_50', p_match_id); end if;
    if v_p.items_found >= 100 then perform public.unlock_achievement_internal(v_p.id, 'items_100', p_match_id); end if;
    if v_p.items_found >= 150 then perform public.unlock_achievement_internal(v_p.id, 'items_150', p_match_id); end if;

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
