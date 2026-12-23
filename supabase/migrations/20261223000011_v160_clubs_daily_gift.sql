-- ROOM RUSH — 0011 v1.6.0: Clash Royale-style Free Daily Gift, Micro-Clubs/Squads, and cleaner Club ranking

-- 1. Daily Free Shop Gift (Clash Royale style: +25 coins every day)
create table if not exists public.daily_gift_claims (
  user_id uuid not null references public.profiles(id) on delete cascade,
  claim_date date not null,
  reward_coins integer not null default 25,
  claimed_at timestamptz not null default now(),
  primary key (user_id, claim_date)
);
alter table public.daily_gift_claims enable row level security;
drop policy if exists daily_gift_self on public.daily_gift_claims;
create policy daily_gift_self on public.daily_gift_claims for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.daily_gift_claims from anon, authenticated;
grant select on public.daily_gift_claims to authenticated;
grant select, insert, update, delete on public.daily_gift_claims to service_role;

create or replace function public.get_daily_gift_status() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'claimed', exists (
      select 1 from public.daily_gift_claims
      where user_id = auth.uid() and claim_date = (now() at time zone 'utc')::date
    ),
    'reward_coins', 25
  )
$$;

create or replace function public.claim_daily_gift() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_today date := (now() at time zone 'utc')::date;
  v_reward integer := 25;
  v_new_coins integer;
begin
  if exists (select 1 from public.daily_gift_claims where user_id = v_uid and claim_date = v_today) then
    raise exception 'ALREADY_CLAIMED';
  end if;

  insert into public.daily_gift_claims (user_id, claim_date, reward_coins)
  values (v_uid, v_today, v_reward);

  update public.profiles set coins = coins + v_reward where id = v_uid returning coins into v_new_coins;
  return jsonb_build_object('claimed', true, 'reward_coins', v_reward, 'coins', v_new_coins);
end $$;

-- 2. Clubs / Squads (lightweight Clash Royale / Brawl Stars social club layer)
create table if not exists public.clubs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 3 and 24),
  tag text not null unique check (tag ~ '^[A-Z0-9]{2,6}$'),
  icon text not null default '⚡',
  description text not null default '',
  owner_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.club_members (
  club_id uuid not null references public.clubs(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','member')),
  joined_at timestamptz not null default now(),
  primary key (user_id)
);

alter table public.clubs enable row level security;
alter table public.club_members enable row level security;

drop policy if exists clubs_read on public.clubs;
create policy clubs_read on public.clubs for select to authenticated using (true);
drop policy if exists club_members_read on public.club_members;
create policy club_members_read on public.club_members for select to authenticated using (true);

revoke insert, update, delete on public.clubs, public.club_members from anon, authenticated;
grant select on public.clubs, public.club_members to authenticated;
grant select, insert, update, delete on public.clubs, public.club_members to service_role;

create or replace function public.get_clubs() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'tag', c.tag,
    'icon', c.icon,
    'description', c.description,
    'member_count', coalesce(stats.cnt, 0),
    'total_rating', coalesce(stats.tot_rating, 0),
    'is_member', exists (select 1 from public.club_members cm2 where cm2.club_id = c.id and cm2.user_id = auth.uid()),
    'is_owner', c.owner_id = auth.uid()
  ) order by coalesce(stats.tot_rating, 0) desc, c.created_at asc), '[]'::jsonb)
  from public.clubs c
  left join (
    select cm.club_id, count(*)::integer as cnt, sum(p.rating)::integer as tot_rating
    from public.club_members cm
    join public.profiles p on p.id = cm.user_id
    group by cm.club_id
  ) stats on stats.club_id = c.id
$$;

create or replace function public.create_club(
  p_name text, p_tag text, p_icon text default '⚡', p_description text default ''
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_name text := trim(coalesce(p_name, ''));
  v_tag text := upper(regexp_replace(trim(coalesce(p_tag, '')), '[^A-Z0-9]', '', 'g'));
  v_club_id uuid;
begin
  if char_length(v_name) < 3 or char_length(v_name) > 24 then raise exception 'INVALID_CLUB_NAME'; end if;
  if v_tag !~ '^[A-Z0-9]{2,6}$' then raise exception 'INVALID_CLUB_TAG'; end if;
  if exists (select 1 from public.clubs where tag = v_tag) then raise exception 'CLUB_TAG_TAKEN'; end if;

  insert into public.clubs (name, tag, icon, description, owner_id)
  values (v_name, v_tag, coalesce(nullif(trim(p_icon),''), '⚡'), left(trim(coalesce(p_description,'')), 120), v_uid)
  returning id into v_club_id;

  insert into public.club_members (club_id, user_id, role)
  values (v_club_id, v_uid, 'owner')
  on conflict (user_id) do update set club_id = excluded.club_id, role = 'owner', joined_at = now();

  return jsonb_build_object('id', v_club_id, 'tag', v_tag);
end $$;

create or replace function public.join_club(p_club_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public.require_auth();
begin
  if not exists (select 1 from public.clubs where id = p_club_id) then raise exception 'NOT_FOUND'; end if;
  insert into public.club_members (club_id, user_id, role)
  values (p_club_id, v_uid, 'member')
  on conflict (user_id) do update set club_id = excluded.club_id, role = 'member', joined_at = now();
end $$;

create or replace function public.leave_club() returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public.require_auth();
begin
  delete from public.club_members where user_id = v_uid;
end $$;

grant execute on function public.get_daily_gift_status() to authenticated, service_role;
grant execute on function public.claim_daily_gift() to authenticated, service_role;
grant execute on function public.get_clubs() to authenticated, service_role;
grant execute on function public.create_club(text, text, text, text) to authenticated, service_role;
grant execute on function public.join_club(uuid) to authenticated, service_role;
grant execute on function public.leave_club() to authenticated, service_role;
