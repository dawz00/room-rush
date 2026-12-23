import type { Mode } from '@/lib/types';

export const APP_NAME = 'ROOM RUSH';
export const APP_VERSION = '2.11.0';
export const APP_SCHEME = 'roomrush';
export const SUPPORT_EMAIL = 'support@roomrush.app';

export const GAME_CONFIG = {
  roundSeconds: 45,
  maxAttempts: 3,
  targetScore: 3,
  maxRegularRounds: 5,
  maxOvertimeRounds: 2,
  drawThresholdMs: 750,
  heartbeatMatchMs: 5000,
  heartbeatIdleMs: 30000,
  pollFallbackMs: 3000,
  timeSyncIntervalMs: 60000,
  imageMaxWidth: 768,
  imageQuality: 0.55,
  verifyingSlowMs: 8000,
  longQueueHintSec: 10,
} as const;

export interface ModeMeta {
  id: Mode;
  playerCount: number;
  teamCount: number;
  teamSize: number;
  labelKey: 'modes.1v1' | 'modes.2v2' | 'modes.ffa3' | 'modes.ffa4';
  shortKey: 'modes.1v1Short' | 'modes.2v2Short' | 'modes.ffa3Short' | 'modes.ffa4Short';
  descKey: 'modes.1v1Desc' | 'modes.2v2Desc' | 'modes.ffa3Desc' | 'modes.ffa4Desc';
  icon: string;
}

export const MODE_LIST: ModeMeta[] = [
  {
    id: '1v1',
    playerCount: 2,
    teamCount: 2,
    teamSize: 1,
    labelKey: 'modes.1v1',
    shortKey: 'modes.1v1Short',
    descKey: 'modes.1v1Desc',
    icon: '⚔️',
  },
  {
    id: '2v2',
    playerCount: 4,
    teamCount: 2,
    teamSize: 2,
    labelKey: 'modes.2v2',
    shortKey: 'modes.2v2Short',
    descKey: 'modes.2v2Desc',
    icon: '🤝',
  },
  {
    id: 'ffa3',
    playerCount: 3,
    teamCount: 3,
    teamSize: 1,
    labelKey: 'modes.ffa3',
    shortKey: 'modes.ffa3Short',
    descKey: 'modes.ffa3Desc',
    icon: '🔥',
  },
  {
    id: 'ffa4',
    playerCount: 4,
    teamCount: 4,
    teamSize: 1,
    labelKey: 'modes.ffa4',
    shortKey: 'modes.ffa4Short',
    descKey: 'modes.ffa4Desc',
    icon: '👑',
  },
];

export const SUPABASE_URL = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').trim();
export const SUPABASE_ANON_KEY = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '').trim();

export const isSupabaseConfigured =
  SUPABASE_URL.length > 0 &&
  SUPABASE_ANON_KEY.length > 0 &&
  !SUPABASE_URL.includes('YOUR_PROJECT_REF') &&
  !SUPABASE_ANON_KEY.includes('YOUR_SUPABASE_ANON_KEY');
