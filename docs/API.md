# ROOM RUSH — API contract (client ↔ Supabase)

Server is the single source of truth. The client only calls the RPCs/functions below
and renders whatever `get_match_state` returns. All RPCs are `SECURITY DEFINER`
Postgres functions in schema `public`, called with `supabase.rpc(name, args)`.
Errors are raised as Postgres exceptions with a short code in `message`
(e.g. `RATE_LIMITED`, `ALREADY_IN_MATCH`, `NOT_FOUND`, `FORBIDDEN`, `USERNAME_TAKEN`).

## Modes
| mode   | players | teams | label |
|--------|---------|-------|-------|
| `1v1`  | 2 | 2 × 1 | Duel |
| `2v2`  | 4 | 2 × 2 | Teams |
| `ffa3` | 3 | 3 × 1 | Free-for-all 3 |
| `ffa4` | 4 | 4 × 1 | Free-for-all 4 |

Every player belongs to a `team` (1..4). In 1v1/FFA each player is their own team.
Round winner = team with the fastest verified find (in 2v2 the faster teammate counts).
If the best and second-best times differ by < 750 ms → round draw, no point.
First team to 3 round wins takes the match. Max 5 regular rounds, +2 overtime rounds
if the top score is tied, then draw.

## Time sync
`server_time() → bigint` (epoch ms). Client does NTP-style offset:
`offset = server_ms - (t0 + t1)/2`, keeps the best (lowest RTT) of 3 samples.
All countdowns use `Date.now() + offset` against server timestamps.
Round elapsed time for submissions is measured with `performance.now()` (monotonic)
from the moment the item became visible on the client.

## Profile / auth
- `get_my_profile() → Profile | null` (null → go to profile setup)
- `complete_profile(p_username, p_display_name, p_avatar, p_language) → Profile`
- `update_profile(p_display_name?, p_avatar?, p_language?, p_username?, p_settings? jsonb) → Profile`
  (username change max once / 30 days)
- `heartbeat(p_match_id uuid default null)` — every 5 s in match, every 30 s elsewhere
- `register_push_token(p_token text, p_platform text)`
- `am_i_admin() → boolean`

## Matchmaking (Quick Match, ranked)
- `join_queue(p_mode) → QueueStatus` — atomic, may match immediately
- `queue_status() → QueueStatus` — `{status:'idle'|'waiting'|'matched', mode, queued_at, match_id, rating_window, waiting_count}`
- `cancel_queue() → void`

## Friend lobbies
- `create_lobby(p_mode, p_ranked boolean default true) → {match_id, invite_code}`
- `join_lobby(p_code text) → {match_id}`
- `invite_to_lobby(p_match_id, p_user_id)` — invite expires in 10 min
- `respond_invite(p_invite_id, p_accept boolean) → {match_id}|null`
- `leave_lobby(p_match_id)`
- `start_lobby(p_match_id)` — host only, lobby must be full (auto-starts when full anyway)
- `rematch(p_match_id) → {match_id, invite_code}` — new lobby, invites previous players
- `get_my_invites() → Invite[]`
- `get_active_match() → uuid | null` (for reconnect after app restart)

## Match runtime
- `get_match_state(p_match_id) → MatchState` (see `app/src/lib/types.ts`)
- `request_skip(p_match_id) → MatchState` — "NOT IN MY HOME", 1 per player per match
- `tick_match(p_match_id) → MatchState` — idempotent; finalizes due rounds/forfeits
- `forfeit_match(p_match_id)`
- `send_reaction(p_match_id, p_code)` — codes: `gg`, `nice_game`, `rematch`, `close_match`, `well_played`
- Edge Function `submit-photo` (POST, JWT):
  body `{round_id, captured_elapsed_ms, image_base64}` (JPEG, ≤ 1024 px, ≤ 600 KB)
  → `{status:'accepted'|'rejected'|'error', reason_code, message_key, confidence,
      detected_object, effective_ms, attempts_used, attempts_left, provider}`

Realtime: private Broadcast channels (RLS-protected):
- `match:<match_id>` events `state` (payload `{reason}`) and `reaction`
- `user:<user_id>` events `matched`, `invite`, `notification`, `friend`
Clients treat broadcasts only as "refetch now" signals; state always comes from RPCs.
A 3 s polling fallback keeps working when Realtime is unavailable.

## Social
- `search_players(p_query, p_limit) → PublicPlayer[]`
- `send_friend_request(p_user_id)` / `add_friend_by_code(p_code)`
- `respond_friend_request(p_request_id, p_accept)`
- `remove_friend(p_user_id)`
- `get_friends() → {friends: Friend[], incoming: Req[], outgoing: Req[]}`
- `block_user(p_user_id)` / `unblock_user(p_user_id)` / `get_blocked_users()`
- `report_user(p_user_id, p_match_id, p_reason, p_details)`

## Rating / stats
- `get_leaderboard(p_scope 'global'|'friends'|'weekly', p_offset, p_limit, p_search) → LeaderRow[]`
- `get_my_rank(p_scope) → LeaderRow`
- `get_player_profile(p_user_id) → PlayerProfile` (public profile + stats + achievements)
- `get_player_stats(p_user_id) → PlayerStats`
- `get_item_stats(p_user_id, p_item_id default null) → ItemStat[]`
- `get_category_stats(p_user_id) → CategoryStat[]`
- `get_rating_history(p_user_id, p_days) → RatingPoint[]`
- `get_match_history(p_user_id, p_offset, p_limit) → MatchHistoryRow[]`
- `get_notifications(p_limit)` / `mark_notifications_read()`

## Account
- Edge Function `delete-account` (POST, JWT) — deletes photos, profile, auth user.

## Admin (server-checked via `admins` table)
- `admin_list_items`, `admin_upsert_item(p_item jsonb)`, `admin_set_item_active`
- `admin_list_users(p_search, p_offset)`, `admin_ban_user(p_user_id, p_banned)`
- `admin_list_reports(p_status)`, `admin_resolve_report(p_id, p_status)`
- `admin_list_matches(p_offset)`, `admin_verification_failures(p_limit)`
- `admin_metrics() → jsonb`

## Analytics
- `track_event(p_name, p_props jsonb)` — no PII, rate limited.
