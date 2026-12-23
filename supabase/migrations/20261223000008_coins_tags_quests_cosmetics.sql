-- ROOM RUSH — 0008 Coins, Player Tags (OG/Top/Streak), Daily Quests, Cosmetics Shop, Item Polish

-- 1. Profile progression columns
alter table public.profiles add column if not exists coins integer not null default 0 check (coins >= 0);
alter table public.profiles add column if not exists player_number integer;
alter table public.profiles add column if not exists equipped_frame text;
alter table public.profiles add column if not exists equipped_title text;
alter table public.profiles add column if not exists unlocked_cosmetics text[] not null default '{}';

-- Backfill sequential player_number by registration order
with numbered as (
  select id, row_number() over (order by created_at asc, id asc)::integer as rn
  from public.profiles
  where player_number is null
)
update public.profiles p
set player_number = n.rn
from numbered n
where p.id = n.id;

-- Give existing players a small welcome starter gift if coins = 0
update public.profiles set coins = 50 where coins = 0;

create or replace function public.assign_player_number() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.player_number is null then
    select coalesce(max(player_number), 0) + 1 into new.player_number from public.profiles;
  end if;
  if new.coins is null then
    new.coins := 50;
  end if;
  return new;
end $$;

drop trigger if exists profiles_assign_number on public.profiles;
create trigger profiles_assign_number
  before insert on public.profiles
  for each row execute function public.assign_player_number();

-- 2. Cosmetics catalog (unlockable by coins OR achievements)
create table if not exists public.cosmetics (
  code text primary key,
  slot text not null check (slot in ('frame','title')),
  name_en text not null,
  name_ru text not null,
  description_en text not null default '',
  description_ru text not null default '',
  price_coins integer not null default 0,
  required_achievement text,
  accent_color text not null default '#4EB8F5',
  icon text not null default '✨',
  sort integer not null default 0
);
alter table public.cosmetics enable row level security;
drop policy if exists cosmetics_read on public.cosmetics;
create policy cosmetics_read on public.cosmetics for select to anon, authenticated using (true);
revoke insert, update, delete on public.cosmetics from anon, authenticated;
grant select on public.cosmetics to anon, authenticated;
grant select, insert, update, delete on public.cosmetics to service_role;

insert into public.cosmetics (code, slot, name_en, name_ru, description_en, description_ru, price_coins, required_achievement, accent_color, icon, sort) values
  -- Frames
  ('frame_sky',       'frame', 'Sky Ring',        'Небесное кольцо',   'Clean sky-blue avatar ring.',            'Свежее небесно-синее кольцо.',             80,  null,             '#4EB8F5', '💠', 1),
  ('frame_meadow',    'frame', 'Sunny Leaf',      'Солнечный лист',    'Fresh sunlit green frame.',              'Свежая салатовая рамка.',                 100,  null,             '#69C974', '🌿', 2),
  ('frame_coral',     'frame', 'Coral Glow',      'Коралловый свет',   'Warm coral competitive ring.',           'Тёплое коралловое кольцо.',               120,  null,             '#F07A82', '🔥', 3),
  ('frame_lavender',  'frame', 'Lavender Halo',   'Лавандовый ореол',  'Calm violet halo frame.',                'Спокойная лавандовая рамка.',             150,  null,             '#9D8DF5', '🔮', 4),
  ('frame_gold',      'frame', 'Champion Gold',   'Золото чемпиона',   'Unlocked with 5 Wins or 300 coins.',     'За 5 побед или 300 монет.',               300,  'wins_5',         '#EBB73B', '👑', 5),
  -- Titles (Tags shown under profile / leaderboard)
  ('title_seeker',    'title', 'Room Seeker',     'Искатель',          'A fresh home-hunt title.',               'Звание начинающего искателя.',             60,  null,             '#4EB8F5', '🔍', 10),
  ('title_eagle',     'title', 'Sharp Eye',       'Зоркий глаз',       'Spots household items fast.',            'Мгновенно находит любой предмет.',        140,  null,             '#46C792', '👁️', 11),
  ('title_flash',     'title', 'Speedrunner',     'Спидраннер',        'Unlocked with Fast Finder (<5s) or coins.','За ачивку «Молния» или 250 монет.',    250,  'fast_finder',    '#F2A93B', '⚡', 12),
  ('title_chef',      'title', 'Kitchen Boss',    'Шеф кухни',         'Unlocked with Kitchen Expert.',          'За ачивку «Эксперт кухни».',              280,  'kitchen_expert', '#F07A82', '🍳', 13),
  ('title_legend',    'title', 'Home Legend',     'Легенда дома',      'Unlocked with 100 Items Found.',         'За ачивку «100 предметов».',              500,  'items_100',      '#B07BF0', '💎', 14)
on conflict (code) do update set
  name_en = excluded.name_en,
  name_ru = excluded.name_ru,
  price_coins = excluded.price_coins,
  required_achievement = excluded.required_achievement,
  accent_color = excluded.accent_color,
  icon = excluded.icon,
  sort = excluded.sort;

-- 3. Daily Quest Claims table
create table if not exists public.daily_quest_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  quest_date date not null,
  quest_code text not null,
  reward_coins integer not null,
  claimed_at timestamptz not null default now(),
  unique (user_id, quest_date, quest_code)
);
alter table public.daily_quest_claims enable row level security;
drop policy if exists daily_quest_claims_self on public.daily_quest_claims;
create policy daily_quest_claims_self on public.daily_quest_claims for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.daily_quest_claims from anon, authenticated;
grant select on public.daily_quest_claims to authenticated;
grant select, insert, update, delete on public.daily_quest_claims to service_role;

-- 4. Server-computed earned tags helper (OG / Top 3 / Top 10 / On Fire / Winner)
create or replace function public.compute_player_tags(p public.profiles) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_tags jsonb := '[]'::jsonb;
  v_rank integer;
begin
  if p.player_number is not null and p.player_number <= 10 then
    v_tags := v_tags || jsonb_build_object('code','pioneer','label','OG #' || p.player_number::text,'color','#F2A93B','icon','⭐');
  elsif p.player_number is not null and p.player_number <= 100 then
    v_tags := v_tags || jsonb_build_object('code','founder','label','#' || p.player_number::text,'color','#4EB8F5','icon','✨');
  end if;

  if not p.is_test and p.banned_at is null and p.matches_played > 0 then
    select rk into v_rank from (
      select id, row_number() over (order by rating desc, wins desc, created_at asc)::integer as rk
      from public.profiles where is_test = false and banned_at is null
    ) t where t.id = p.id;

    if v_rank is not null and v_rank <= 3 then
      v_tags := v_tags || jsonb_build_object('code','top3','label','TOP ' || v_rank::text,'color','#EBB73B','icon','🏆');
    elsif v_rank is not null and v_rank <= 10 then
      v_tags := v_tags || jsonb_build_object('code','top10','label','TOP 10','color','#46C792','icon','🔥');
    end if;
  end if;

  if p.current_streak >= 3 then
    v_tags := v_tags || jsonb_build_object('code','streak','label',p.current_streak::text || 'W','color','#F07A82','icon','🔥');
  end if;

  return v_tags;
end $$;

-- Update profile_to_json, public_player_json, get_leaderboard to include coins, player_number, tags, equipped cosmetics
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
    'tags', public.compute_player_tags(p),
    'is_friend', exists (
      select 1 from public.friendships f
      where f.status = 'accepted'
        and ((f.requester_id = p_viewer and f.receiver_id = p.id) or (f.receiver_id = p_viewer and f.requester_id = p.id))
    ),
    'online', p.last_seen_at > now() - interval '60 seconds'
  )
$$;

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
        select row_number() over (order by coalesce(w.wpts, 0) desc, p.rating desc, p.wins desc)::integer as rk,
               p.*, coalesce(w.wpts, 0) as weekly_points
        from public.profiles p join weekly w on w.user_id = p.id
        where p.is_test = false and p.banned_at is null
      )
      select jsonb_agg(jsonb_build_object(
        'rank', rk, 'user_id', id, 'username', username, 'display_name', display_name,
        'avatar', avatar, 'rank_tier', rank_tier, 'rating', rating, 'wins', wins,
        'weekly_points', weekly_points, 'is_me', id = v_uid, 'is_admin', public.is_admin(id),
        'current_streak', current_streak, 'equipped_frame', equipped_frame,
        'equipped_title', equipped_title, 'tags', public.compute_player_tags(r)
      ) order by rk asc)
      from (
        select * from ranked
        where (v_q = '' or username like v_q || '%' or lower(display_name) like '%' || v_q || '%')
        order by rk asc limit v_lim offset v_off
      ) r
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
        select row_number() over (order by p.rating desc, p.wins desc, p.created_at asc)::integer as rk, p.*
        from public.profiles p join allowed a on a.id = p.id where p.banned_at is null
      )
      select jsonb_agg(jsonb_build_object(
        'rank', rk, 'user_id', id, 'username', username, 'display_name', display_name,
        'avatar', avatar, 'rank_tier', rank_tier, 'rating', rating, 'wins', wins,
        'is_me', id = v_uid, 'is_admin', public.is_admin(id),
        'current_streak', current_streak, 'equipped_frame', equipped_frame,
        'equipped_title', equipped_title, 'tags', public.compute_player_tags(r)
      ) order by rk asc)
      from (
        select * from ranked
        where (v_q = '' or username like v_q || '%' or lower(display_name) like '%' || v_q || '%')
        order by rk asc limit v_lim offset v_off
      ) r
    ), '[]'::jsonb);
  else
    return coalesce((
      with ranked as (
        select row_number() over (order by p.rating desc, p.wins desc, p.created_at asc)::integer as rk, p.*
        from public.profiles p where p.is_test = false and p.banned_at is null
      )
      select jsonb_agg(jsonb_build_object(
        'rank', rk, 'user_id', id, 'username', username, 'display_name', display_name,
        'avatar', avatar, 'rank_tier', rank_tier, 'rating', rating, 'wins', wins,
        'is_me', id = v_uid, 'is_admin', public.is_admin(id),
        'current_streak', current_streak, 'equipped_frame', equipped_frame,
        'equipped_title', equipped_title, 'tags', public.compute_player_tags(r)
      ) order by rk asc)
      from (
        select * from ranked
        where (v_q = '' or username like v_q || '%' or lower(display_name) like '%' || v_q || '%')
        order by rk asc limit v_lim offset v_off
      ) r
    ), '[]'::jsonb);
  end if;
end $$;

-- 5. Daily Quests RPCs
create or replace function public.get_daily_quests() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_today date := (now() at time zone 'utc')::date;
  v_matches_today integer;
  v_wins_today integer;
  v_items_today integer;
  v_daily_done integer;
begin
  select count(*) into v_matches_today
  from public.match_players mp join public.matches m on m.id = mp.match_id
  where mp.user_id = v_uid and m.status = 'completed' and m.test_mode = false
    and (m.completed_at at time zone 'utc')::date = v_today;

  select count(*) into v_wins_today
  from public.match_players mp join public.matches m on m.id = mp.match_id
  where mp.user_id = v_uid and m.status = 'completed' and m.test_mode = false
    and mp.result = 'win' and (m.completed_at at time zone 'utc')::date = v_today;

  select count(*) into v_items_today
  from public.submissions
  where user_id = v_uid and verification_status = 'accepted'
    and (created_at at time zone 'utc')::date = v_today;

  select count(*) into v_daily_done
  from public.daily_runs
  where user_id = v_uid and challenge_date = v_today and completed_at is not null;

  return jsonb_build_array(
    jsonb_build_object(
      'code', 'play_1', 'title_en', 'Play 1 Match', 'title_ru', 'Сыграй 1 матч',
      'icon', '🎮', 'reward_coins', 50, 'progress', least(1, v_matches_today), 'target', 1,
      'claimed', exists (select 1 from public.daily_quest_claims where user_id = v_uid and quest_date = v_today and quest_code = 'play_1')
    ),
    jsonb_build_object(
      'code', 'find_3', 'title_en', 'Verify 3 Items', 'title_ru', 'Найди 3 предмета',
      'icon', '📸', 'reward_coins', 60, 'progress', least(3, v_items_today), 'target', 3,
      'claimed', exists (select 1 from public.daily_quest_claims where user_id = v_uid and quest_date = v_today and quest_code = 'find_3')
    ),
    jsonb_build_object(
      'code', 'win_1', 'title_en', 'Win 1 Match', 'title_ru', 'Выиграй 1 матч',
      'icon', '🏆', 'reward_coins', 80, 'progress', least(1, v_wins_today), 'target', 1,
      'claimed', exists (select 1 from public.daily_quest_claims where user_id = v_uid and quest_date = v_today and quest_code = 'win_1')
    ),
    jsonb_build_object(
      'code', 'daily_rush', 'title_en', 'Finish Daily Rush', 'title_ru', 'Пройди Daily Rush',
      'icon', '🔥', 'reward_coins', 120, 'progress', least(1, v_daily_done), 'target', 1,
      'claimed', exists (select 1 from public.daily_quest_claims where user_id = v_uid and quest_date = v_today and quest_code = 'daily_rush')
    )
  );
end $$;

create or replace function public.claim_daily_quest(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_today date := (now() at time zone 'utc')::date;
  v_q jsonb;
  v_reward integer;
  v_new_coins integer;
begin
  select elem into v_q
  from jsonb_array_elements(public.get_daily_quests()) elem
  where elem->>'code' = p_code;

  if v_q is null then raise exception 'NOT_FOUND'; end if;
  if (v_q->>'claimed')::boolean then raise exception 'ALREADY_CLAIMED'; end if;
  if (v_q->>'progress')::integer < (v_q->>'target')::integer then raise exception 'QUEST_INCOMPLETE'; end if;

  v_reward := (v_q->>'reward_coins')::integer;
  insert into public.daily_quest_claims (user_id, quest_date, quest_code, reward_coins)
  values (v_uid, v_today, p_code, v_reward);

  update public.profiles set coins = coins + v_reward where id = v_uid returning coins into v_new_coins;
  return jsonb_build_object('claimed', true, 'reward_coins', v_reward, 'coins', v_new_coins);
end $$;

-- 6. Cosmetics Shop RPCs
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
    'equipped', (p.equipped_frame = c.code or p.equipped_title = c.code)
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
      equipped_title = case when v_c.slot = 'title' then p_code else equipped_title end
  where id = v_uid
  returning * into v_p;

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
  if p_slot not in ('frame','title') then raise exception 'BAD_REQUEST'; end if;
  if p_code is null or p_code = '' then
    if p_slot = 'frame' then update public.profiles set equipped_frame = null where id = v_uid;
    else update public.profiles set equipped_title = null where id = v_uid;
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

  if p_slot = 'frame' then update public.profiles set equipped_frame = p_code where id = v_uid;
  else update public.profiles set equipped_title = p_code where id = v_uid;
  end if;
end $$;

-- 7. Award match coins automatically via trigger when match_players.result is finalized (non-test matches)
create or replace function public.award_match_coins() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_is_test boolean;
begin
  if old.result is null and new.result is not null and new.user_id is not null then
    select test_mode into v_is_test from public.matches where id = new.match_id;
    if not coalesce(v_is_test, false) then
      update public.profiles
      set coins = coins + case new.result when 'win' then 30 when 'draw' then 15 else 10 end
      where id = new.user_id;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists match_players_award_coins on public.match_players;
create trigger match_players_award_coins
  after update of result on public.match_players
  for each row execute function public.award_match_coins();

-- 8. Item catalog polish (+6 everyday items for balanced bedroom & electronics categories -> 114 total!)
insert into public.items (slug, name_en, name_ru, category, difficulty, aliases, not_aliases, description, verification_prompt, selection_weight, icon) values
  ('bedside_lamp',    'Lamp',               'Настольная лампа',      'bedroom', 'easy',
    ARRAY['desk lamp','table lamp','night lamp','bedside lamp'],
    ARRAY['flashlight','candle','phone'],
    'A table, desk, or bedside lamp.', 'Verify a physical lamp (desk, table, or bedside). Reject candles and flashlights.', 1.1, '💡'),
  ('bed_sheet',       'Blanket / Throw',    'Покрывало',             'bedroom', 'easy',
    ARRAY['bedspread','coverlet','throw','bed cover'],
    ARRAY['towel','shirt'],
    'A bed cover or bedspread.', 'Verify a bedspread/blanket covering a bed or folded.', 1.0, '🛌'),
  ('hoodie',          'Hoodie / Sweater',   'Толстовка / кофта',     'bedroom', 'easy',
    ARRAY['hoodie','sweatshirt','sweater','jumper','pullover'],
    ARRAY['t-shirt','towel','jacket'],
    'A long-sleeve hoodie or sweater.', 'Verify a hoodie, sweatshirt, or sweater. Reject short-sleeve t-shirts and towels.', 1.1, '🧥'),
  ('laptop',          'Laptop',             'Ноутбук',               'electronics', 'easy',
    ARRAY['notebook computer','macbook','chromebook'],
    ARRAY['tablet','tv','book','keyboard'],
    'A folding laptop computer.', 'Verify a physical laptop computer. Reject tablets without attached keyboard and desktop monitors.', 1.1, '💻'),
  ('power_bank',      'Power Bank',         'Повербанк',             'electronics', 'medium',
    ARRAY['portable charger','battery pack','powerbank'],
    ARRAY['phone','wall charger','wallet'],
    'A portable battery pack for charging phones.', 'Verify a power bank/portable charger. Reject smartphones and wall bricks.', 0.85, '🔋'),
  ('hdmi_cable',      'Earbuds Case',       'Кейс от наушников',     'electronics', 'medium',
    ARRAY['airpods case','earphone case','wireless earbuds case'],
    ARRAY['glasses case','soap bar','wallet'],
    'A charging case for wireless earbuds.', 'Verify a wireless earbuds charging case (open or closed). Reject glasses cases.', 0.85, '🎧')
on conflict (slug) do nothing;

-- Polish Russian label for clarity
update public.items set name_en = 'Charger Adapter', name_ru = 'Переходник питания' where slug = 'extension_cord';
update public.items set name_ru = 'Канцелярский зажим' where slug = 'coathook_clip';
