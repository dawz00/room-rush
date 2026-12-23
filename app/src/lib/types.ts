// Shared types — mirror of the JSON returned by Supabase RPCs (see docs/API.md).

export type Mode = '1v1' | '2v2' | 'ffa3' | 'ffa4';
export type Language = 'en' | 'ru';
export type RankTier = 'rookie' | 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond' | 'master';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type Category =
  | 'kitchen' | 'living_room' | 'bedroom' | 'bathroom' | 'office'
  | 'cleaning' | 'electronics' | 'accessories' | 'storage';

export interface ProfileSettings {
  sound?: boolean;
  haptics?: boolean;
  private_profile?: boolean;
  notif_friend?: boolean;
  notif_invite?: boolean;
  notif_match?: boolean;
  notif_achievement?: boolean;
  onboarding_done?: boolean;
}

export interface Profile {
  id: string;
  username: string;
  display_name: string;
  avatar: string; // avatar key, e.g. "fox"
  language: Language;
  rating: number;
  best_rating: number;
  rank_tier: RankTier;
  matches_played: number;
  wins: number;
  losses: number;
  draws: number;
  current_streak: number;
  best_streak: number;
  items_found: number;
  friend_code: string;
  is_test: boolean;
  is_admin?: boolean;
  coins?: number;
  welcome_pack_claimed?: boolean;
  player_number?: number;
  equipped_frame?: string | null;
  equipped_title?: string | null;
  equipped_pet?: string | null;
  equipped_pet_tint?: string | null;
  equipped_hat?: string | null;
  equipped_hand?: string | null;
  equipped_arena?: string | null;
  unlocked_cosmetics?: string[];
  tags?: PlayerTag[];
  settings: ProfileSettings;
  username_changed_at: string | null;
  created_at: string;
}

export interface QueueStatus {
  status: 'idle' | 'waiting' | 'matched';
  mode: Mode | null;
  queued_at: string | null;
  match_id: string | null;
  rating_window: number | null;
  waiting_count: number;
}

export type MatchStatus = 'lobby' | 'starting' | 'active' | 'completed' | 'cancelled';
export type PlayerStatus = 'joined' | 'active' | 'left' | 'forfeited';

export interface MatchPlayer {
  user_id: string | null;
  username: string;
  display_name: string;
  avatar: string;
  rating: number;
  rank_tier: RankTier;
  team: number;
  score: number; // team score
  status: PlayerStatus;
  online: boolean;
  skip_used: boolean;
  concedes_used?: number;
  start_rating: number | null;

  end_rating: number | null;
  rating_change: number | null;
  result: 'win' | 'loss' | 'draw' | null;
  placement: number | null;
  is_me: boolean;
  is_admin?: boolean;
  is_bot?: boolean;
}

export type RoundPlayerState =
  | 'searching' | 'verifying' | 'found' | 'out_of_attempts' | 'missed';

export interface RoundPlayerResult {
  user_id: string;
  state: RoundPlayerState;
  attempts: number;
  /** Shown for yourself always; for others only after round completes. */
  effective_ms: number | null;
  /** Storage path inside round-photos bucket; exposed only after round/match completes. */
  photo_path?: string | null;
  photo_expired?: boolean;
  skip_requested: boolean;
}


export interface RoundItem {
  id: string;
  name_en: string;
  name_ru: string;
  icon: string; // emoji
  category: Category;
  difficulty: Difficulty;
  description: string;
}

export interface Round {
  id: string;
  round_number: number;
  status: 'countdown' | 'active' | 'completed' | 'skipped';
  started_at: string; // item becomes visible at this server time
  deadline_at: string;
  completed_at: string | null;
  /** null until started_at has passed (server hides it) */
  item: RoundItem | null;
  winner_team: number | null; // null = draw / pending
  is_draw: boolean;
  results: RoundPlayerResult[];
}

export interface MatchState {
  id: string;
  mode: Mode;
  status: MatchStatus;
  match_type: 'ranked' | 'friend';
  is_ranked: boolean;
  test_mode: boolean; // mock verification used → no rating changes
  invite_code: string | null;
  host_id: string | null;
  allowed_categories?: Category[];
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  winner_team: number | null;
  end_reason: string | null;
  max_players: number;
  target_score: number;
  round_seconds: number;
  max_attempts: number;
  players: MatchPlayer[];
  rounds: Round[];
  current_round: Round | null;
  my_team: number | null;
  server_now: string;
  reactions: { user_id: string; code: string; created_at: string }[];
}

export interface SubmitPhotoResult {
  status: 'accepted' | 'rejected' | 'error';
  reason_code:
    | 'MATCH' | 'WRONG_OBJECT' | 'LOW_IMAGE_QUALITY' | 'OBJECT_NOT_VISIBLE' | 'UNCERTAIN'
    | 'SCREEN_OR_PRINT_DETECTED' | 'REPEATED_IMAGE' | 'UNSAFE_IMAGE' | 'MULTIPLE_OBJECTS'
    | 'ROUND_CLOSED' | 'NO_ATTEMPTS_LEFT' | 'ALREADY_FOUND' | 'PROVIDER_ERROR' | 'RATE_LIMITED'
    | 'BAD_REQUEST';
  message_key: string;
  confidence: number | null;
  detected_object: string | null;
  effective_ms: number | null;
  attempts_used: number;
  attempts_left: number;
  provider: string;
}

export interface PublicPlayer {
  id: string;
  username: string;
  display_name: string;
  avatar: string;
  rating: number;
  rank_tier: RankTier;
  wins: number;
  is_admin?: boolean;
  is_friend: boolean;
  online: boolean;
  tags?: PlayerTag[];
  equipped_frame?: string | null;
  equipped_title?: string | null;
  equipped_pet?: string | null;
  equipped_pet_tint?: string | null;
  equipped_hat?: string | null;
  equipped_hand?: string | null;
  current_streak?: number;
  player_number?: number;
}

export interface Friend extends PublicPlayer {
  presence: 'online' | 'offline' | 'in_match';
}

export interface FriendRequest {
  id: string;
  user: PublicPlayer;
  created_at: string;
}

export interface Invite {
  id: string;
  match_id: string;
  mode: Mode;
  from: PublicPlayer;
  expires_at: string;
}

export interface LeaderRow {
  rank: number;
  user_id: string;
  username: string;
  display_name: string;
  avatar: string;
  rank_tier: RankTier;
  rating: number;
  wins: number;
  weekly_points?: number;
  is_me: boolean;
  is_admin?: boolean;
  tags?: PlayerTag[];
  equipped_frame?: string | null;
  equipped_title?: string | null;
  equipped_pet?: string | null;
  equipped_pet_tint?: string | null;
  equipped_hat?: string | null;
  equipped_hand?: string | null;
  current_streak?: number;
  player_number?: number;
}

export interface PlayerStats {
  total_items_found: number;
  total_attempts: number;
  accepted_attempts: number;
  accuracy: number; // 0..1
  avg_find_ms: number | null;
  fastest_find_ms: number | null;
  categories_played: number;
  best_category: Category | null;
  current_streak: number;
  best_streak: number;
  rating_change_last: number | null;
  rating_change_week: number;
}

export interface ItemStat {
  item_id: string;
  name_en: string;
  name_ru: string;
  icon: string;
  category: Category;
  found_count: number;
  win_count: number;
  attempts_count: number;
  rounds_played: number;
  avg_find_ms: number | null;
  best_find_ms: number | null;
  success_rate: number; // 0..1
}

export interface CategoryStat {
  category: Category;
  items_total: number;
  items_found_distinct: number;
  found_count: number;
  mastery: number; // 0..1
}

export interface RatingPoint {
  created_at: string;
  new_rating: number;
  change_amount: number;
}

export interface Achievement {
  code: string;
  title: string;
  description: string;
  icon: string;
  unlocked_at: string | null;
}

export interface PlayerProfile {
  profile: Omit<Profile, 'settings' | 'is_test'> & { is_private: boolean };
  stats: PlayerStats;
  achievements: Achievement[];
  is_friend: boolean;
  friend_request: 'none' | 'incoming' | 'outgoing';
  is_blocked: boolean;
  presence: 'online' | 'offline' | 'in_match';
}

export interface MatchHistoryRow {
  match_id: string;
  mode: Mode;
  completed_at: string;
  result: 'win' | 'loss' | 'draw';
  my_score: number;
  best_opponent_score: number;
  opponents: { username: string; avatar: string }[];
  rating_change: number | null;
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  payload: Record<string, unknown>;
  is_read: boolean;
  created_at: string;
}

// --- Additive client types ---

export type ReactionCode = 'gg' | 'nice_game' | 'rematch' | 'close_match' | 'well_played';

export interface BlockedUser {
  id: string;
  username: string;
  display_name: string;
  avatar: string;
  blocked_at?: string;
}

export interface AdminItem {
  id: string;
  name_en: string;
  name_ru: string;
  icon: string;
  category: Category;
  difficulty: Difficulty;
  description?: string;
  active?: boolean;
  is_active?: boolean;
}

export interface AdminReport {
  id: string;
  reporter_id?: string;
  reported_id?: string;
  reporter_username?: string;
  reported_username?: string;
  match_id?: string | null;
  reason: string;
  details?: string | null;
  status: string;
  created_at: string;
}

export interface AdminUser {
  id: string;
  username: string;
  display_name: string;
  avatar?: string;
  rating: number;
  rank_tier?: string;
  coins?: number;
  wins?: number;
  losses?: number;
  is_banned?: boolean;
  banned?: boolean;
  matches_played?: number;
  created_at?: string;
}

export interface AdminVerificationFailure {
  id: string;
  round_id?: string;
  user_id?: string;
  item_name?: string;
  reason_code: string;
  detected_object?: string | null;
  confidence?: number | null;
  provider?: string;
  created_at: string;
}

export interface AdminMetrics {
  total_users?: number;
  active_today?: number;
  total_matches?: number;
  active_matches?: number;
  open_reports?: number;
  verification_fail_rate?: number;
  [key: string]: unknown;
}

export interface DailyRun {
  found_indices: number[];
  item_times_ms: Record<string, number>;
  total_ms: number | null;
  completed_at: string | null;
}

export interface DailyLeaderRow {
  rank: number;
  user_id: string;
  username: string;
  display_name: string;
  avatar: string;
  rank_tier: RankTier;
  is_admin?: boolean;
  total_ms: number;
  is_me: boolean;
}

export interface DailyChallengeState {
  challenge_date: string;
  items: RoundItem[];
  my_run: DailyRun;
  daily_streak: number;
  leaderboard: DailyLeaderRow[];
}

export interface AdminConfigItem {
  key: string;
  value: number | string | Record<string, unknown>;
  description: string | null;
  updated_at: string;
}

export interface PlayerTag {
  code: string;
  label: string;
  color: string;
  icon: string;
}

export interface DailyQuest {
  code: string;
  title_en: string;
  title_ru: string;
  icon: string;
  reward_coins: number;
  progress: number;
  target: number;
  claimed: boolean;
}

export interface CosmeticItem {
  code: string;
  slot: 'avatar' | 'frame' | 'title' | 'pet' | 'hat' | 'hand' | 'arena';
  name_en: string;
  name_ru: string;
  description_en: string;
  description_ru: string;
  price_coins: number;
  required_achievement: string | null;
  accent_color: string;
  icon: string;
  owned: boolean;
  equipped: boolean;
}

export interface HeadToHead {
  total: number;
  my_wins: number;
  opp_wins: number;
  draws: number;
}

export interface DailyGiftStatus {
  claimed: boolean;
  reward_coins: number;
}

export interface Club {
  id: string;
  name: string;
  tag: string;
  icon: string;
  description: string;
  member_count: number;
  total_rating: number;
  is_member: boolean;
  is_owner: boolean;
}

export interface ClubMessage {
  id: string;
  club_id: string;
  user_id: string;
  body: string;
  kind: 'text' | 'emoji' | 'gift';
  created_at: string;
  username: string;
  display_name: string;
  avatar: string;
}
