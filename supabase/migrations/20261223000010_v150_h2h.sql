-- ROOM RUSH — 0010 Additive Head-to-Head RPC for match result rivalry card

create or replace function public.get_head_to_head(p_opponent_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := public.require_auth();
  v_my_wins integer := 0;
  v_opp_wins integer := 0;
  v_draws integer := 0;
  v_total integer := 0;
begin
  select
    count(*)::integer,
    count(*) filter (where mp_me.result = 'win')::integer,
    count(*) filter (where mp_me.result = 'loss')::integer,
    count(*) filter (where mp_me.result = 'draw')::integer
  into v_total, v_my_wins, v_opp_wins, v_draws
  from public.matches m
  join public.match_players mp_me on mp_me.match_id = m.id and mp_me.user_id = v_uid
  join public.match_players mp_opp on mp_opp.match_id = m.id and mp_opp.user_id = p_opponent_id
  where m.status = 'completed'
    and m.test_mode = false
    and mp_me.team <> mp_opp.team;

  return jsonb_build_object(
    'total', v_total,
    'my_wins', v_my_wins,
    'opp_wins', v_opp_wins,
    'draws', v_draws
  );
end $$;

grant execute on function public.get_head_to_head(uuid) to authenticated, service_role;
