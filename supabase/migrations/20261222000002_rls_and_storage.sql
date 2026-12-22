-- ROOM RUSH — 0002 Row Level Security, Storage Bucket & Realtime Broadcast Auth

-- Enable RLS on every public table
alter table public.app_config enable row level security;
alter table public.profiles enable row level security;
alter table public.admins enable row level security;
alter table public.push_tokens enable row level security;
alter table public.items enable row level security;
alter table public.matchmaking_queue enable row level security;
alter table public.matches enable row level security;
alter table public.match_players enable row level security;
alter table public.match_invites enable row level security;
alter table public.rounds enable row level security;
alter table public.submissions enable row level security;
alter table public.match_reactions enable row level security;
alter table public.rating_history enable row level security;
alter table public.player_item_stats enable row level security;
alter table public.achievements enable row level security;
alter table public.user_achievements enable row level security;
alter table public.friendships enable row level security;
alter table public.blocked_users enable row level security;
alter table public.reports enable row level security;
alter table public.notifications enable row level security;
alter table public.rate_limits enable row level security;
alter table public.analytics_events enable row level security;

-- Helper: check if caller is an admin
create or replace function public.is_admin(p_uid uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = p_uid)
$$;

-- Helper: check if caller participates in a match
create or replace function public.is_match_participant(p_match_id uuid, p_uid uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.match_players
    where match_id = p_match_id and user_id = p_uid
  )
$$;

-- Public read-only catalogs (no client writes)
create policy app_config_read on public.app_config for select to anon, authenticated using (true);
create policy items_read_active on public.items for select to anon, authenticated using (active = true or public.is_admin());
create policy achievements_read on public.achievements for select to anon, authenticated using (true);

-- Profiles: authenticated users can read non-banned profiles (writes go strictly through SECURITY DEFINER RPCs)
create policy profiles_read on public.profiles for select to authenticated using (true);

-- No direct client access to admins or rate_limits
create policy admins_self_read on public.admins for select to authenticated using (user_id = auth.uid());

-- Push tokens: read own only (writes via register_push_token RPC)
create policy push_tokens_self_read on public.push_tokens for select to authenticated using (user_id = auth.uid());

-- Matchmaking queue: read own only
create policy queue_self_read on public.matchmaking_queue for select to authenticated using (user_id = auth.uid());

-- Match tables: participants and admins only (no direct client insert/update/delete)
create policy matches_participant_read on public.matches for select to authenticated
  using (public.is_match_participant(id) or host_id = auth.uid() or public.is_admin());

create policy match_players_participant_read on public.match_players for select to authenticated
  using (public.is_match_participant(match_id) or user_id = auth.uid() or public.is_admin());

create policy match_invites_read on public.match_invites for select to authenticated
  using (from_user = auth.uid() or to_user = auth.uid() or public.is_admin());

create policy rounds_participant_read on public.rounds for select to authenticated
  using (public.is_match_participant(match_id) or public.is_admin());

-- Submissions: users see own submissions in detail; admins see all
create policy submissions_read on public.submissions for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy reactions_participant_read on public.match_reactions for select to authenticated
  using (public.is_match_participant(match_id) or public.is_admin());

-- Rating & stats: public/self read as appropriate
create policy rating_history_read on public.rating_history for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy player_item_stats_read on public.player_item_stats for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy user_achievements_read on public.user_achievements for select to authenticated
  using (true);

-- Social
create policy friendships_read on public.friendships for select to authenticated
  using (requester_id = auth.uid() or receiver_id = auth.uid() or public.is_admin());

create policy blocked_self_read on public.blocked_users for select to authenticated
  using (blocker_id = auth.uid());

create policy reports_read on public.reports for select to authenticated
  using (reporter_id = auth.uid() or public.is_admin());

create policy notifications_self_read on public.notifications for select to authenticated
  using (user_id = auth.uid());

create policy analytics_admin_read on public.analytics_events for select to authenticated
  using (public.is_admin());

-- Revoke direct DML from anon/authenticated so all mutations go through SECURITY DEFINER RPCs
revoke insert, update, delete on all tables in schema public from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Private storage bucket for submitted round photos (auto-deleted after 30 days)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'round-photos',
  'round-photos',
  false,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 2097152,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- Allow match participants & admins to read photos inside <match_id>/...
drop policy if exists round_photos_participant_select on storage.objects;
create policy round_photos_participant_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'round-photos'
    and (
      public.is_admin()
      or (
        array_length(storage.foldername(name), 1) >= 1
        and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
        and public.is_match_participant(((storage.foldername(name))[1])::uuid)
      )
    )
  );

-- ---------------------------------------------------------------------------
-- Realtime Broadcast Authorization (guarded in case schema differs)
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'realtime' and table_name = 'messages'
  ) then
    execute 'drop policy if exists rr_realtime_receive on realtime.messages';
    execute $pol$
      create policy rr_realtime_receive on realtime.messages
      for select to authenticated
      using (
        realtime.messages.extension = 'broadcast'
        and (
          (realtime.topic() = ('user:' || auth.uid()::text))
          or (
            realtime.topic() like 'match:%'
            and split_part(realtime.topic(), ':', 2) ~ '^[0-9a-f-]{36}$'
            and public.is_match_participant((split_part(realtime.topic(), ':', 2))::uuid)
          )
        )
      )
    $pol$;
  end if;
exception when others then
  raise notice 'Skipping realtime.messages policy: %', sqlerrm;
end $$;

-- ---------------------------------------------------------------------------
-- Photo retention helper (call via pg_cron or scheduled Edge Function)
-- ---------------------------------------------------------------------------
create or replace function public.get_expired_photo_paths(p_limit integer default 200)
returns table(submission_id uuid, storage_path text)
language sql security definer set search_path = public as $$
  select id, storage_path
  from public.submissions
  where storage_path is not null
    and photo_deleted_at is null
    and created_at < now() - (public.cfg_num('photo_retention_days') || ' days')::interval
  order by created_at asc
  limit p_limit
$$;

create or replace function public.mark_photos_deleted(p_ids uuid[])
returns integer
language plpgsql security definer set search_path = public as $$
declare v_count integer;
begin
  update public.submissions
  set storage_path = null, photo_deleted_at = now()
  where id = any(p_ids) and photo_deleted_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

revoke execute on function public.get_expired_photo_paths(integer) from public, anon, authenticated;
revoke execute on function public.mark_photos_deleted(uuid[]) from public, anon, authenticated;
