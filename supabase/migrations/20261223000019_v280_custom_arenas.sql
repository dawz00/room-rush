-- v2.8.0: Purchasable custom Arena skins (slot = 'arena') + equipped_arena profile field

alter table public.profiles add column if not exists equipped_arena text;

alter table public.cosmetics drop constraint if exists cosmetics_slot_check;
alter table public.cosmetics add constraint cosmetics_slot_check
  check (slot in ('frame','title','avatar','pet','hat','hand','arena'));

insert into public.cosmetics (code, slot, name_en, name_ru, description_en, description_ru, price_coins, required_achievement, accent_color, icon, sort) values
  ('arena_cyber',  'arena', 'Cyber Grid',   'Кибер-сетка',  'Neon cyan floor grid arena.',      'Неоновая кибер-арена.',           250, null, '#22D3EE', '⚡', 110),
  ('arena_lava',   'arena', 'Lava Floor',   'Лавовый пол',  'Volcanic ember arena stage.',      'Раскалённая лавовая арена.',      450, null, '#FF5E3A', '🌋', 111),
  ('arena_sakura', 'arena', 'Sakura Room',  'Сакура',       'Calm pink blossom arena.',         'Уютная арена с сакурой.',         450, null, '#FF7EB6', '🌸', 112),
  ('arena_galaxy', 'arena', 'Galaxy Loft',  'Галактика',    'Deep cosmic indigo arena.',        'Космическая ночная арена.',       750, null, '#A78BFA', '🌌', 113),
  ('arena_vault',  'arena', 'Gold Vault',   'Золотой сейф', 'Pure luxury golden champion hall.','Роскошный золотой зал.',          950, null, '#FBBF24', '🏛️', 114)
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
    'welcome_pack_claimed', p.welcome_pack_claimed,
    'player_number', p.player_number,
    'equipped_frame', p.equipped_frame,
    'equipped_title', p.equipped_title,
    'equipped_pet', p.equipped_pet,
    'equipped_pet_tint', p.equipped_pet_tint,
    'equipped_hat', p.equipped_hat,
    'equipped_hand', p.equipped_hand,
    'equipped_arena', p.equipped_arena,
    'unlocked_cosmetics', to_jsonb(p.unlocked_cosmetics),
    'tags', public.compute_player_tags(p),
    'settings', p.settings,
    'username_changed_at', p.username_changed_at,
    'created_at', p.created_at
  )
$$;

create or replace function public.buy_cosmetic(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_is_admin boolean := public.is_admin(v_uid);
  v_p public.profiles;
  v_c public.cosmetics;
  v_cost integer;
  v_owned_count integer;
begin
  select * into v_c from public.cosmetics where code = p_code;
  if not found then raise exception 'NOT_FOUND'; end if;

  select * into v_p from public.profiles where id = v_uid for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  if p_code = any(v_p.unlocked_cosmetics) then
    update public.profiles
    set equipped_frame = case when v_c.slot = 'frame' then p_code else equipped_frame end,
        equipped_title = case when v_c.slot = 'title' then p_code else equipped_title end,
        equipped_pet = case when v_c.slot = 'pet' then p_code else equipped_pet end,
        equipped_hat = case when v_c.slot = 'hat' then p_code else equipped_hat end,
        equipped_hand = case when v_c.slot = 'hand' then p_code else equipped_hand end,
        equipped_arena = case when v_c.slot = 'arena' then p_code else equipped_arena end,
        avatar = case when v_c.slot = 'avatar' then replace(p_code, 'avatar_', '') else avatar end
    where id = v_uid
    returning * into v_p;
    return jsonb_build_object('coins', v_p.coins, 'equipped', true, 'already_owned', true);
  end if;

  if v_c.required_achievement is not null and not v_is_admin then
    if not exists (
      select 1 from public.user_achievements ua join public.achievements a on a.id = ua.achievement_id
      where ua.user_id = v_uid and a.code = v_c.required_achievement
    ) then
      raise exception 'ACHIEVEMENT_REQUIRED';
    end if;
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
      equipped_hand = case when v_c.slot = 'hand' then p_code else equipped_hand end,
      equipped_arena = case when v_c.slot = 'arena' then p_code else equipped_arena end,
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
  if p_slot not in ('frame','title','avatar','pet','hat','hand','arena') then raise exception 'BAD_REQUEST'; end if;
  if p_code is null or p_code = '' then
    if p_slot = 'frame' then update public.profiles set equipped_frame = null where id = v_uid;
    elsif p_slot = 'title' then update public.profiles set equipped_title = null where id = v_uid;
    elsif p_slot = 'pet' then update public.profiles set equipped_pet = null where id = v_uid;
    elsif p_slot = 'hat' then update public.profiles set equipped_hat = null where id = v_uid;
    elsif p_slot = 'hand' then update public.profiles set equipped_hand = null where id = v_uid;
    elsif p_slot = 'arena' then update public.profiles set equipped_arena = null where id = v_uid;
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
  elsif p_slot = 'hand' then
    update public.profiles set equipped_hand = p_code where id = v_uid;
  elsif p_slot = 'arena' then
    update public.profiles set equipped_arena = p_code where id = v_uid;
  else
    update public.profiles set avatar = replace(p_code, 'avatar_', '') where id = v_uid;
  end if;

  select * into v_p from public.profiles where id = v_uid;
  if v_p.equipped_frame is not null and v_p.equipped_title is not null then
    perform public.unlock_achievement_internal(v_uid, 'fashion_icon', null);
  end if;
end $$;
