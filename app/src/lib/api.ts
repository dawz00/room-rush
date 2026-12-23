import { translate } from '@/i18n';
import { isSupabaseConfigured, supabase } from './supabase';
import type {
  AdminConfigItem,
  AdminItem,
  AdminMetrics,
  AdminReport,
  AdminUser,
  AdminVerificationFailure,
  AppNotification,
  BlockedUser,
  Category,
  CategoryStat,
  Club,
  ClubMessage,
  CosmeticItem,
  DailyChallengeState,
  DailyGiftStatus,
  DailyQuest,
  Friend,
  FriendRequest,
  HeadToHead,
  Invite,
  ItemStat,
  Language,
  LeaderRow,
  MatchHistoryRow,
  MatchState,
  Mode,
  PlayerProfile,
  PlayerStats,
  Profile,
  ProfileSettings,
  PublicPlayer,
  QueueStatus,
  RatingPoint,
  ReactionCode,
  SubmitPhotoResult,
} from './types';

export class ApiError extends Error {
  code: string;
  constructor(code: string, message?: string) {
    super(message ?? code);
    this.name = 'ApiError';
    this.code = code;
  }
}

const KNOWN_ERROR_CODES = [
  'RATE_LIMITED',
  'ALREADY_IN_MATCH',
  'NOT_FOUND',
  'FORBIDDEN',
  'USERNAME_TAKEN',
  'INVALID_USERNAME',
  'USERNAME_COOLDOWN',
  'LOBBY_FULL',
  'INVALID_CODE',
  'SKIP_ALREADY_USED',
] as const;

export function extractErrorCode(err: unknown): string {
  const raw =
    err instanceof ApiError
      ? err.code
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message: unknown }).message)
        : String(err ?? '');
  for (const code of KNOWN_ERROR_CODES) {
    if (raw.includes(code)) return code;
  }
  if (/network|fetch|timeout|failed to fetch/i.test(raw)) return 'NETWORK';
  return raw || 'UNKNOWN';
}

export function getFriendlyError(err: unknown, lang: Language): string {
  const code = extractErrorCode(err);
  if ((KNOWN_ERROR_CODES as readonly string[]).includes(code) || code === 'NETWORK') {
    return translate(lang, `errors.${code}`);
  }
  return translate(lang, 'common.error');
}

async function callRpc<T>(fn: string, params?: Record<string, unknown>): Promise<T> {
  if (!isSupabaseConfigured) {
    throw new ApiError('NOT_CONFIGURED', 'Supabase is not configured');
  }
  const { data, error } = await supabase.rpc(fn, params ?? {});
  if (error) {
    throw new ApiError(extractErrorCode(error), error.message);
  }
  return data as T;
}

// --- Profile / Auth ---
export const getMyProfile = () => callRpc<Profile | null>('get_my_profile');

export const completeProfile = (
  username: string,
  displayName: string,
  avatar: string,
  language: Language
) =>
  callRpc<Profile>('complete_profile', {
    p_username: username.trim().toLowerCase(),
    p_display_name: displayName.trim(),
    p_avatar: avatar,
    p_language: language,
  });

export const updateProfile = (patch: {
  display_name?: string;
  avatar?: string;
  language?: Language;
  username?: string;
  settings?: ProfileSettings;
}) =>
  callRpc<Profile>('update_profile', {
    p_display_name: patch.display_name ?? null,
    p_avatar: patch.avatar ?? null,
    p_language: patch.language ?? null,
    p_username: patch.username ? patch.username.trim().toLowerCase() : null,
    p_settings: patch.settings ?? null,
  });

export const heartbeat = (matchId: string | null = null) =>
  callRpc<void>('heartbeat', { p_match_id: matchId });

export const registerPushToken = (token: string, platform: string) =>
  callRpc<void>('register_push_token', { p_token: token, p_platform: platform });

export const amIAdmin = () => callRpc<boolean>('am_i_admin');

// --- Matchmaking ---
export const joinQueue = (mode: Mode) => callRpc<QueueStatus>('join_queue', { p_mode: mode });
export const queueStatus = () => callRpc<QueueStatus>('queue_status');
export const cancelQueue = () => callRpc<void>('cancel_queue');

// --- Friend lobbies ---
export const createLobby = (mode: Mode, ranked = true, categories?: Category[]) =>
  callRpc<{ match_id: string; invite_code: string }>('create_lobby', {
    p_mode: mode,
    p_ranked: ranked,
    p_categories: categories && categories.length > 0 ? categories : null,
  });

export const joinLobby = (code: string) =>
  callRpc<{ match_id: string }>('join_lobby', { p_code: code.trim().toUpperCase() });

export const inviteToLobby = (matchId: string, userId: string) =>
  callRpc<void>('invite_to_lobby', { p_match_id: matchId, p_user_id: userId });

export const respondInvite = (inviteId: string, accept: boolean) =>
  callRpc<{ match_id: string } | null>('respond_invite', {
    p_invite_id: inviteId,
    p_accept: accept,
  });

export const leaveLobby = (matchId: string) =>
  callRpc<void>('leave_lobby', { p_match_id: matchId });

export const startLobby = (matchId: string) =>
  callRpc<void>('start_lobby', { p_match_id: matchId });

export const rematch = (matchId: string) =>
  callRpc<{ match_id: string; invite_code: string }>('rematch', { p_match_id: matchId });

export const getMyInvites = () => callRpc<Invite[]>('get_my_invites');
export const getActiveMatch = () => callRpc<string | null>('get_active_match');

// --- Match runtime ---
export const getMatchState = (matchId: string) =>
  callRpc<MatchState>('get_match_state', { p_match_id: matchId });

export const requestSkip = (matchId: string) =>
  callRpc<MatchState>('request_skip', { p_match_id: matchId });

export const concedeRound = (matchId: string) =>
  callRpc<MatchState>('concede_round', { p_match_id: matchId });

export async function getSignedRoundPhotoUrl(path: string): Promise<string | null> {
  if (!path) return null;
  const { data, error } = await supabase.storage
    .from('round-photos')
    .createSignedUrl(path, 300);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

export const tickMatch = (matchId: string) =>
  callRpc<MatchState>('tick_match', { p_match_id: matchId });


export const forfeitMatch = (matchId: string) =>
  callRpc<void>('forfeit_match', { p_match_id: matchId });

export const sendReaction = (matchId: string, code: ReactionCode) =>
  callRpc<void>('send_reaction', { p_match_id: matchId, p_code: code });

export async function submitPhoto(payload: {
  round_id: string;
  captured_elapsed_ms: number;
  image_base64: string;
}): Promise<SubmitPhotoResult> {
  if (!isSupabaseConfigured) {
    throw new ApiError('NOT_CONFIGURED', 'Supabase is not configured');
  }
  const { data, error } = await supabase.functions.invoke<SubmitPhotoResult>('submit-photo', {
    body: payload,
  });
  if (error) {
    throw new ApiError(extractErrorCode(error), error.message);
  }
  if (!data) {
    throw new ApiError('NETWORK', 'Empty verification response');
  }
  return data;
}

// --- Social ---
export const searchPlayers = (query: string, limit = 20) =>
  callRpc<PublicPlayer[]>('search_players', { p_query: query.trim(), p_limit: limit });

export const sendFriendRequest = (userId: string) =>
  callRpc<void>('send_friend_request', { p_user_id: userId });

export const addFriendByCode = (code: string) =>
  callRpc<void>('add_friend_by_code', { p_code: code.trim().toUpperCase() });

export const respondFriendRequest = (requestId: string, accept: boolean) =>
  callRpc<void>('respond_friend_request', { p_request_id: requestId, p_accept: accept });

export const removeFriend = (userId: string) =>
  callRpc<void>('remove_friend', { p_user_id: userId });

export const getFriends = () =>
  callRpc<{ friends: Friend[]; incoming: FriendRequest[]; outgoing: FriendRequest[] }>(
    'get_friends'
  );

export const blockUser = (userId: string) => callRpc<void>('block_user', { p_user_id: userId });
export const unblockUser = (userId: string) =>
  callRpc<void>('unblock_user', { p_user_id: userId });
export const getBlockedUsers = () => callRpc<BlockedUser[]>('get_blocked_users');

export const reportUser = (
  userId: string,
  matchId: string | null,
  reason: string,
  details: string
) =>
  callRpc<void>('report_user', {
    p_user_id: userId,
    p_match_id: matchId,
    p_reason: reason,
    p_details: details.trim() || null,
  });

// --- Rating / Stats ---
export const getLeaderboard = (
  scope: 'global' | 'friends' | 'weekly',
  offset = 0,
  limit = 50,
  search = ''
) =>
  callRpc<LeaderRow[]>('get_leaderboard', {
    p_scope: scope,
    p_offset: offset,
    p_limit: limit,
    p_search: search.trim() || null,
  });

export const getMyRank = (scope: 'global' | 'friends' | 'weekly') =>
  callRpc<LeaderRow | null>('get_my_rank', { p_scope: scope });

export const getPlayerProfile = (userId: string) =>
  callRpc<PlayerProfile>('get_player_profile', { p_user_id: userId });

export const getPlayerStats = (userId: string) =>
  callRpc<PlayerStats>('get_player_stats', { p_user_id: userId });

export const getItemStats = (userId: string, itemId: string | null = null) =>
  callRpc<ItemStat[]>('get_item_stats', { p_user_id: userId, p_item_id: itemId });

export const getCategoryStats = (userId: string) =>
  callRpc<CategoryStat[]>('get_category_stats', { p_user_id: userId });

export const getRatingHistory = (userId: string, days = 30) =>
  callRpc<RatingPoint[]>('get_rating_history', { p_user_id: userId, p_days: days });

export const getMatchHistory = (userId: string, offset = 0, limit = 20) =>
  callRpc<MatchHistoryRow[]>('get_match_history', {
    p_user_id: userId,
    p_offset: offset,
    p_limit: limit,
  });

export const getHeadToHead = (opponentId: string) =>
  callRpc<HeadToHead>('get_head_to_head', { p_opponent_id: opponentId });

export const getNotifications = (limit = 40) =>
  callRpc<AppNotification[]>('get_notifications', { p_limit: limit });

export const markNotificationsRead = () => callRpc<void>('mark_notifications_read');

// --- Account ---
export async function deleteAccount(): Promise<void> {
  if (!isSupabaseConfigured) {
    throw new ApiError('NOT_CONFIGURED', 'Supabase is not configured');
  }
  const { error } = await supabase.functions.invoke('delete-account', { body: {} });
  if (error) {
    throw new ApiError(extractErrorCode(error), error.message);
  }
}

// --- Admin ---
export const adminListItems = () => callRpc<AdminItem[]>('admin_list_items');
export const adminUpsertItem = (item: Partial<AdminItem>) =>
  callRpc<AdminItem>('admin_upsert_item', { p_item: item });
export const adminSetItemActive = (itemId: string, active: boolean) =>
  callRpc<void>('admin_set_item_active', { p_item_id: itemId, p_active: active });

export const adminListUsers = (search = '', offset = 0) =>
  callRpc<AdminUser[]>('admin_list_users', { p_search: search.trim() || null, p_offset: offset });
export const adminBanUser = (userId: string, banned: boolean) =>
  callRpc<void>('admin_ban_user', { p_user_id: userId, p_banned: banned });

export const adminListReports = (status = 'open') =>
  callRpc<AdminReport[]>('admin_list_reports', { p_status: status });
export const adminResolveReport = (id: string, status: string) =>
  callRpc<void>('admin_resolve_report', { p_id: id, p_status: status });

export const adminListMatches = (offset = 0) =>
  callRpc<Record<string, unknown>[]>('admin_list_matches', { p_offset: offset });
export const adminVerificationFailures = (limit = 50) =>
  callRpc<AdminVerificationFailure[]>('admin_verification_failures', { p_limit: limit });
export const adminMetrics = () => callRpc<AdminMetrics>('admin_metrics');

export const startBotMatch = (mode: Mode, categories?: Category[]) =>
  callRpc<{ match_id: string }>('start_bot_match', {
    p_mode: mode,
    p_categories: categories && categories.length > 0 ? categories : null,
  });

export const botClaimRound = (roundId: string, botTeam: number) =>
  callRpc<MatchState>('bot_claim_round', {
    p_round_id: roundId,
    p_bot_team: botTeam,
  });

export const adminCreateSandboxMatch = (mode: Mode, categories?: Category[]) =>
  callRpc<{ match_id: string }>('admin_create_sandbox_match', {
    p_mode: mode,
    p_categories: categories && categories.length > 0 ? categories : null,
  });

export const adminForceNextRound = (matchId: string) =>
  callRpc<MatchState>('admin_force_next_round', { p_match_id: matchId });

export async function adminQuickPassRound(
  roundId: string,
  elapsedMs: number
): Promise<SubmitPhotoResult> {
  if (!isSupabaseConfigured) {
    throw new ApiError('NOT_CONFIGURED', 'Supabase is not configured');
  }
  const { data, error } = await supabase.functions.invoke<SubmitPhotoResult>('submit-photo', {
    body: {
      round_id: roundId,
      captured_elapsed_ms: elapsedMs,
      admin_skip_ai: true,
    },
  });
  if (error) {
    throw new ApiError(extractErrorCode(error), error.message);
  }
  if (!data) {
    throw new ApiError('NETWORK', 'Empty verification response');
  }
  return data;
}

export const adminListConfig = () => callRpc<AdminConfigItem[]>('admin_list_config');

export const adminUpdateConfig = (key: string, value: number) =>
  callRpc<void>('admin_update_config', { p_key: key, p_value: value });

// --- Daily Challenge ---
export const getDailyChallenge = () => callRpc<DailyChallengeState>('get_daily_challenge');

export async function submitDailyPhoto(payload: {
  daily_challenge_date: string;
  daily_item_index: number;
  captured_elapsed_ms: number;
  image_base64: string;
}): Promise<SubmitPhotoResult> {
  if (!isSupabaseConfigured) {
    throw new ApiError('NOT_CONFIGURED', 'Supabase is not configured');
  }
  const { data, error } = await supabase.functions.invoke<SubmitPhotoResult>('submit-photo', {
    body: payload,
  });
  if (error) {
    throw new ApiError(extractErrorCode(error), error.message);
  }
  if (!data) {
    throw new ApiError('NETWORK', 'Empty verification response');
  }
  return data;
}

// --- Daily Quests & Cosmetics Shop ---
export const getDailyQuests = () => callRpc<DailyQuest[]>('get_daily_quests');

export const claimDailyQuest = (code: string) =>
  callRpc<{ claimed: boolean; reward_coins: number; coins: number }>('claim_daily_quest', {
    p_code: code,
  });

export const getShopItems = () => callRpc<CosmeticItem[]>('get_shop_items');

export const buyCosmetic = (code: string) =>
  callRpc<{ coins: number; equipped?: boolean; already_owned?: boolean }>('buy_cosmetic', {
    p_code: code,
  });

export const equipCosmetic = (
  code: string,
  slot: 'avatar' | 'frame' | 'title' | 'pet' | 'hat' | 'hand' | 'arena'
) => callRpc<void>('equip_cosmetic', { p_code: code, p_slot: slot });

export const setPetTint = (tint: string | null) =>
  callRpc<void>('set_pet_tint', { p_tint: tint });

export const claimWelcomePack = () =>
  callRpc<{ claimed: boolean; already_claimed?: boolean; coins: number; reward_coins: number }>(
    'claim_welcome_pack'
  );

// --- Daily Gift & Clubs (v1.6.0) ---
export const getDailyGiftStatus = () => callRpc<DailyGiftStatus>('get_daily_gift_status');

export const claimDailyGift = () =>
  callRpc<{ claimed: boolean; reward_coins: number; coins: number }>('claim_daily_gift');

export const getClubs = () => callRpc<Club[]>('get_clubs');

export const createClub = (name: string, tag: string, icon: string, description: string) =>
  callRpc<{ id: string; tag: string }>('create_club', {
    p_name: name,
    p_tag: tag,
    p_icon: icon,
    p_description: description,
  });

export const joinClub = (clubId: string) => callRpc<void>('join_club', { p_club_id: clubId });

export const leaveClub = () => callRpc<void>('leave_club');

// --- Club Chat, Daily Club Gift & Admin Economy (v2.5.0) ---
export const getClubMessages = (clubId: string, limit = 40) =>
  callRpc<ClubMessage[]>('get_club_messages', { p_club_id: clubId, p_limit: limit });

export const sendClubMessage = (clubId: string, body: string, kind: 'text' | 'emoji' = 'text') =>
  callRpc<{ id: string; body: string; kind: string }>('send_club_message', {
    p_club_id: clubId,
    p_body: body,
    p_kind: kind,
  });

export const sendClubGift = (clubId: string) =>
  callRpc<{ ok: boolean; coins_each: number; members_rewarded: number }>('send_club_gift', {
    p_club_id: clubId,
  });

export const adminGrantCoins = (userId: string, delta: number) =>
  callRpc<{ user_id: string; coins: number }>('admin_grant_coins', {
    p_user_id: userId,
    p_delta: delta,
  });

export const adminSetRating = (userId: string, rating: number) =>
  callRpc<{ user_id: string; rating: number; rank_tier: string }>('admin_set_rating', {
    p_user_id: userId,
    p_rating: rating,
  });

