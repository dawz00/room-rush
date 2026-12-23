-- v2.5.0: Lightweight Club Chat (auto-trimmed to keep DB tiny), Daily Club Gift, and Admin economy tools

create table if not exists public.club_messages (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 200),
  kind text not null default 'text' check (kind in ('text', 'emoji', 'gift')),
  created_at timestamptz not null default now()
);

create index if not exists idx_club_messages_club_created
  on public.club_messages (club_id, created_at desc);

alter table public.club_messages enable row level security;

drop policy if exists club_messages_member_read on public.club_messages;
create policy club_messages_member_read on public.club_messages
  for select to authenticated
  using (
    exists (
      select 1 from public.club_members cm
      where cm.club_id = club_messages.club_id and cm.user_id = auth.uid()
    )
  );

revoke insert, update, delete on public.club_messages from anon, authenticated;
grant select on public.club_messages to authenticated;
grant select, insert, update, delete on public.club_messages to service_role;

-- Daily club gift log so each user can cheer/gift their club once per UTC day
create table if not exists public.club_gift_claims (
  user_id uuid not null references public.profiles(id) on delete cascade,
  gift_date date not null default (now() at time zone 'utc')::date,
  club_id uuid not null references public.clubs(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, gift_date)
);

alter table public.club_gift_claims enable row level security;
revoke all on public.club_gift_claims from anon, authenticated;
grant select, insert, update, delete on public.club_gift_claims to service_role;

-- Fetch last N messages for a club (member only)
create or replace function public.get_club_messages(
  p_club_id uuid,
  p_limit integer default 40
) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_lim integer := least(greatest(coalesce(p_limit, 40), 1), 50);
begin
  if not exists (
    select 1 from public.club_members where club_id = p_club_id and user_id = v_uid
  ) and not public.is_admin(v_uid) then
    raise exception 'FORBIDDEN';
  end if;

  return coalesce((
    select jsonb_agg(row_to_json(t) order by t.created_at asc)
    from (
      select
        m.id,
        m.club_id,
        m.user_id,
        m.body,
        m.kind,
        m.created_at,
        p.username,
        p.display_name,
        p.avatar
      from public.club_messages m
      join public.profiles p on p.id = m.user_id
      where m.club_id = p_club_id
      order by m.created_at desc
      limit v_lim
    ) t
  ), '[]'::jsonb);
end $$;

grant execute on function public.get_club_messages(uuid, integer) to authenticated;

-- Send a lightweight text or quick-emoji message to your club
create or replace function public.send_club_message(
  p_club_id uuid,
  p_body text,
  p_kind text default 'text'
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_clean text := left(btrim(coalesce(p_body, '')), 200);
  v_kind text := case when p_kind in ('text', 'emoji') then p_kind else 'text' end;
  v_msg_id uuid;
begin
  if char_length(v_clean) < 1 then raise exception 'EMPTY_MESSAGE'; end if;
  if not exists (
    select 1 from public.club_members where club_id = p_club_id and user_id = v_uid
  ) then
    raise exception 'NOT_CLUB_MEMBER';
  end if;

  -- Simple anti-spam guard: max 1 message per 1.2s per user
  if exists (
    select 1 from public.club_messages
    where user_id = v_uid and created_at > now() - interval '1200 milliseconds'
  ) then
    raise exception 'RATE_LIMITED';
  end if;

  insert into public.club_messages (club_id, user_id, body, kind)
  values (p_club_id, v_uid, v_clean, v_kind)
  returning id into v_msg_id;

  -- Auto-trim history beyond latest 100 messages per club to keep storage free forever
  delete from public.club_messages
  where club_id = p_club_id
    and id not in (
      select id from public.club_messages
      where club_id = p_club_id
      order by created_at desc
      limit 100
    );

  return jsonb_build_object('id', v_msg_id, 'body', v_clean, 'kind', v_kind);
end $$;

grant execute on function public.send_club_message(uuid, text, text) to authenticated;

-- Once per UTC day: send a free coin cheer (+25 coins to sender and clubmates!)
create or replace function public.send_club_gift(p_club_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_today date := (now() at time zone 'utc')::date;
  v_member_count integer := 0;
  v_name text;
begin
  if not exists (
    select 1 from public.club_members where club_id = p_club_id and user_id = v_uid
  ) then
    raise exception 'NOT_CLUB_MEMBER';
  end if;

  if exists (
    select 1 from public.club_gift_claims where user_id = v_uid and gift_date = v_today
  ) then
    raise exception 'ALREADY_CLAIMED_TODAY';
  end if;

  insert into public.club_gift_claims (user_id, gift_date, club_id)
  values (v_uid, v_today, p_club_id);

  update public.profiles p
  set coins = p.coins + 25
  from public.club_members cm
  where cm.club_id = p_club_id and cm.user_id = p.id;
  get diagnostics v_member_count = row_count;

  select coalesce(display_name, username, 'Member') into v_name
  from public.profiles where id = v_uid;

  insert into public.club_messages (club_id, user_id, body, kind)
  values (
    p_club_id,
    v_uid,
    left('🎁 ' || v_name || ' gifted +25 coins to the club! (' || v_member_count || ' members)', 200),
    'gift'
  );

  return jsonb_build_object('ok', true, 'coins_each', 25, 'members_rewarded', v_member_count);
end $$;

grant execute on function public.send_club_gift(uuid) to authenticated;

-- Admin tools: grant/adjust coins & rating for testing/moderation
create or replace function public.admin_grant_coins(
  p_user_id uuid,
  p_delta integer
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_new_coins integer;
begin
  perform public.require_admin();
  if p_delta is null or abs(p_delta) > 50000 then raise exception 'BAD_REQUEST'; end if;

  update public.profiles
  set coins = greatest(0, coins + p_delta)
  where id = p_user_id
  returning coins into v_new_coins;

  if not found then raise exception 'NOT_FOUND'; end if;
  return jsonb_build_object('user_id', p_user_id, 'coins', v_new_coins);
end $$;

grant execute on function public.admin_grant_coins(uuid, integer) to authenticated;

create or replace function public.admin_set_rating(
  p_user_id uuid,
  p_rating integer
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_r integer := least(greatest(coalesce(p_rating, 1000), 0), 5000);
  v_tier text;
begin
  perform public.require_admin();
  v_tier := public.rank_tier_for(v_r);
  update public.profiles
  set rating = v_r, rank_tier = v_tier
  where id = p_user_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  return jsonb_build_object('user_id', p_user_id, 'rating', v_r, 'rank_tier', v_tier);
end $$;

grant execute on function public.admin_set_rating(uuid, integer) to authenticated;

-- Upgrade admin_list_users to include coins, wins, losses for better moderation overview
create or replace function public.admin_list_users(p_search text default null, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_q text := nullif(btrim(coalesce(p_search, '')), '');
begin
  perform public.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id,
      'username', p.username,
      'display_name', p.display_name,
      'rating', p.rating,
      'rank_tier', p.rank_tier,
      'coins', p.coins,
      'wins', p.wins,
      'losses', p.losses,
      'is_banned', p.banned,
      'banned', p.banned,
      'created_at', p.created_at
    ) order by p.created_at desc)
    from (
      select * from public.profiles
      where (v_q is null or username ilike '%' || v_q || '%' or display_name ilike '%' || v_q || '%')
      order by created_at desc
      limit 50 offset greatest(0, coalesce(p_offset, 0))
    ) p
  ), '[]'::jsonb);
end $$;
