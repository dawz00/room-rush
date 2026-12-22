import type { Category, RankTier } from '@/lib/types';

export const colors = {
  bg: '#0B1020',
  surface: '#111827',
  surface2: '#1A2236',
  surfaceBorder: '#26304A',
  electricBlue: '#4F7CFF',
  neonLime: '#C8F45A',
  neonLimeDark: '#9EC92E',
  white: '#FFFFFF',
  textPrimary: '#FFFFFF',
  textSecondary: '#98A2B3',
  textMuted: '#667085',
  success: '#35C889',
  error: '#F05D65',
  warning: '#FFB547',
  overlay: 'rgba(6, 9, 18, 0.82)',
  inkOnLime: '#0B1020',
} as const;

export const divisionColors: Record<RankTier, string> = {
  rookie: '#6B7280',
  bronze: '#CD7F32',
  silver: '#C0C7D1',
  gold: '#FFC83D',
  platinum: '#5FE0D2',
  diamond: '#7AA7FF',
  master: '#C77DFF',
};

export const teamColors: Record<number, string> = {
  1: '#C8F45A',
  2: '#4F7CFF',
  3: '#FFB547',
  4: '#C77DFF',
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  full: 999,
} as const;

export const typography = {
  hero: {
    fontSize: 34,
    lineHeight: 38,
    fontWeight: '900' as const,
    letterSpacing: 0.6,
  },
  h1: {
    fontSize: 26,
    lineHeight: 30,
    fontWeight: '900' as const,
    letterSpacing: 0.4,
  },
  h2: {
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '800' as const,
    letterSpacing: 0.3,
  },
  h3: {
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '800' as const,
    letterSpacing: 0.2,
  },
  body: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '500' as const,
  },
  bodyBold: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '700' as const,
  },
  caption: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '600' as const,
  },
  micro: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '800' as const,
    letterSpacing: 0.7,
  },
} as const;

export interface AvatarDef {
  key: string;
  emoji: string;
  bg: string;
}

export const AVATARS: AvatarDef[] = [
  { key: 'fox', emoji: '🦊', bg: '#7C2D12' },
  { key: 'cat', emoji: '🐱', bg: '#4C1D95' },
  { key: 'dog', emoji: '🐶', bg: '#78350F' },
  { key: 'panda', emoji: '🐼', bg: '#1F2937' },
  { key: 'owl', emoji: '🦉', bg: '#312E81' },
  { key: 'tiger', emoji: '🐯', bg: '#9A3412' },
  { key: 'frog', emoji: '🐸', bg: '#14532D' },
  { key: 'robot', emoji: '🤖', bg: '#1E3A5F' },
  { key: 'alien', emoji: '👽', bg: '#065F46' },
  { key: 'ghost', emoji: '👻', bg: '#334155' },
  { key: 'unicorn', emoji: '🦄', bg: '#831843' },
  { key: 'octopus', emoji: '🐙', bg: '#5B21B6' },
];

export const AVATAR_MAP: Record<string, AvatarDef> = Object.fromEntries(
  AVATARS.map((a) => [a.key, a])
);

export const CATEGORY_ICONS: Record<Category, string> = {
  kitchen: '🍳',
  living_room: '🛋️',
  bedroom: '🛏️',
  bathroom: '🚿',
  office: '💼',
  cleaning: '🧹',
  electronics: '🔌',
  accessories: '🧢',
  storage: '📦',
};
