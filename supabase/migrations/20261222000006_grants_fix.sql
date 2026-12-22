-- ROOM RUSH — 0006 Fix schema/table grants for service_role (Edge Functions) and authenticated/anon reads (RLS-protected)
-- All writes by anon/authenticated remain strictly blocked (only SECURITY DEFINER RPCs and service_role can mutate).

grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Read grants for clients (strictly scoped by RLS policies defined in 0002_rls_and_storage.sql)
grant select on all tables in schema public to authenticated;
grant select on public.app_config, public.items, public.achievements to anon;

-- Ensure future tables/sequences created by postgres also grant service_role full access
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
