import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import type { Category, RankTier } from '@/lib/types';

export type ThemeId = 'sky' | 'coral' | 'meadow' | 'lavender';
export type ColorMode = 'dark' | 'light';

export interface PaletteColors {
  bg: string;
  surface: string;
  surface2: string;
  surfaceBorder: string;
  /** Primary accent (replaces harsh legacy neonLime) */
  neonLime: string;
  neonLimeDark: string;
  /** Secondary harmonious accent (replaces legacy electricBlue) */
  electricBlue: string;
  /** Main readable text on bg/surface (adapts dark in light mode!) */
  white: string;
  /** Always pure white for icons/text on solid dark/colored badges */
  pureWhite: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  success: string;
  error: string;
  warning: string;
  overlay: string;
  inkOnLime: string;
  /** Subtle tinted pill background for hero accents */
  primarySoft: string;
  accentSoft: string;
}

export interface ThemeMeta {
  id: ThemeId;
  nameEn: string;
  nameRu: string;
  swatchDark: string;
  swatchLight: string;
  accentSwatch: string;
}

export const THEME_LIST: ThemeMeta[] = [
  {
    id: 'sky',
    nameEn: 'Sky Blue',
    nameRu: 'Небесно-синий',
    swatchDark: '#4EB8F5',
    swatchLight: '#1E96E8',
    accentSwatch: '#F2A93B',
  },
  {
    id: 'coral',
    nameEn: 'Soft Coral',
    nameRu: 'Коралловый',
    swatchDark: '#F07A82',
    swatchLight: '#DC5B66',
    accentSwatch: '#F2B077',
  },
  {
    id: 'meadow',
    nameEn: 'Sunny Meadow',
    nameRu: 'Солнечный луг',
    swatchDark: '#69C974',
    swatchLight: '#49B058',
    accentSwatch: '#F0BC42',
  },
  {
    id: 'lavender',
    nameEn: 'Soft Lavender',
    nameRu: 'Лаванда',
    swatchDark: '#9D8DF5',
    swatchLight: '#7A68DC',
    accentSwatch: '#4BC0B0',
  },
];

const DARK_BASE = {
  white: '#F1F5F9',
  pureWhite: '#FFFFFF',
  textPrimary: '#F1F5F9',
  success: '#46C792',
  error: '#EF7076',
  warning: '#F2B55A',
  overlay: 'rgba(8, 14, 26, 0.72)',
};

const LIGHT_BASE = {
  white: '#162436',
  pureWhite: '#FFFFFF',
  textPrimary: '#162436',
  success: '#269B6C',
  error: '#D64D57',
  warning: '#CE8A1E',
  overlay: 'rgba(18, 30, 48, 0.45)',
};

export const PALETTES: Record<ThemeId, Record<ColorMode, PaletteColors>> = {
  sky: {
    dark: {
      ...DARK_BASE,
      bg: '#0E1624',
      surface: '#162235',
      surface2: '#1F2F48',
      surfaceBorder: '#2D4263',
      neonLime: '#4EB8F5',
      neonLimeDark: '#2698DB',
      electricBlue: '#F2A93B',
      textSecondary: '#9AB0CA',
      textMuted: '#6D84A1',
      inkOnLime: '#092033',
      primarySoft: 'rgba(78, 184, 245, 0.16)',
      accentSoft: 'rgba(242, 169, 59, 0.16)',
    },
    light: {
      ...LIGHT_BASE,
      bg: '#EEF6FC',
      surface: '#FFFFFF',
      surface2: '#E1EEF9',
      surfaceBorder: '#C6DCF0',
      neonLime: '#1E96E8',
      neonLimeDark: '#127BC4',
      electricBlue: '#E09120',
      textSecondary: '#516982',
      textMuted: '#7890A8',
      inkOnLime: '#FFFFFF',
      primarySoft: 'rgba(30, 150, 232, 0.12)',
      accentSoft: 'rgba(224, 145, 32, 0.14)',
    },
  },
  coral: {
    dark: {
      ...DARK_BASE,
      bg: '#1A1317',
      surface: '#261C22',
      surface2: '#33262E',
      surfaceBorder: '#4A3742',
      neonLime: '#F07A82',
      neonLimeDark: '#D85862',
      electricBlue: '#F2B077',
      textSecondary: '#BDA3AE',
      textMuted: '#8D737E',
      inkOnLime: '#2B0E12',
      primarySoft: 'rgba(240, 122, 130, 0.16)',
      accentSoft: 'rgba(242, 176, 119, 0.16)',
    },
    light: {
      ...LIGHT_BASE,
      bg: '#FDF3F3',
      surface: '#FFFFFF',
      surface2: '#F8E5E6',
      surfaceBorder: '#ECC9CC',
      neonLime: '#DC5B66',
      neonLimeDark: '#BE424D',
      electricBlue: '#D68945',
      textSecondary: '#73575D',
      textMuted: '#997C82',
      inkOnLime: '#FFFFFF',
      primarySoft: 'rgba(220, 91, 102, 0.12)',
      accentSoft: 'rgba(214, 137, 69, 0.14)',
    },
  },
  meadow: {
    dark: {
      ...DARK_BASE,
      bg: '#101A14',
      surface: '#18261D',
      surface2: '#213428',
      surfaceBorder: '#314C3B',
      neonLime: '#69C974',
      neonLimeDark: '#47AE54',
      electricBlue: '#F0BC42',
      textSecondary: '#9AB8A2',
      textMuted: '#6D8C75',
      inkOnLime: '#0C2912',
      primarySoft: 'rgba(105, 201, 116, 0.16)',
      accentSoft: 'rgba(240, 188, 66, 0.16)',
    },
    light: {
      ...LIGHT_BASE,
      bg: '#F2F9F2',
      surface: '#FFFFFF',
      surface2: '#E3F2E4',
      surfaceBorder: '#C5E0C7',
      neonLime: '#49B058',
      neonLimeDark: '#369144',
      electricBlue: '#D49A1A',
      textSecondary: '#4E6B55',
      textMuted: '#75937C',
      inkOnLime: '#FFFFFF',
      primarySoft: 'rgba(73, 176, 88, 0.12)',
      accentSoft: 'rgba(212, 154, 26, 0.14)',
    },
  },
  lavender: {
    dark: {
      ...DARK_BASE,
      bg: '#151424',
      surface: '#1F1E34',
      surface2: '#2A2845',
      surfaceBorder: '#3E3B61',
      neonLime: '#9D8DF5',
      neonLimeDark: '#7C6ADF',
      electricBlue: '#4BC0B0',
      textSecondary: '#A8A5C9',
      textMuted: '#78759C',
      inkOnLime: '#161133',
      primarySoft: 'rgba(157, 141, 245, 0.16)',
      accentSoft: 'rgba(75, 192, 176, 0.16)',
    },
    light: {
      ...LIGHT_BASE,
      bg: '#F4F2FC',
      surface: '#FFFFFF',
      surface2: '#E8E4F8',
      surfaceBorder: '#CFC8EB',
      neonLime: '#7A68DC',
      neonLimeDark: '#5E4CBE',
      electricBlue: '#279B8C',
      textSecondary: '#5D587D',
      textMuted: '#837FA3',
      inkOnLime: '#FFFFFF',
      primarySoft: 'rgba(122, 104, 220, 0.12)',
      accentSoft: 'rgba(39, 155, 140, 0.14)',
    },
  },
};

/** Default exported palette (Sky Blue Dark) kept mutable for instant fallback compatibility. */
export const colors: PaletteColors = { ...PALETTES.sky.dark };

export const divisionColors: Record<RankTier, string> = {
  rookie: '#7C8798',
  bronze: '#CC8245',
  silver: '#AEB8C5',
  gold: '#EBB73B',
  platinum: '#49C7BA',
  diamond: '#639BF5',
  master: '#B07BF0',
};

export const teamColors: Record<number, string> = {
  1: PALETTES.sky.dark.neonLime,
  2: PALETTES.sky.dark.electricBlue,
  3: '#46C792',
  4: '#B07BF0',
};

export function getTeamColors(c: PaletteColors): Record<number, string> {
  return {
    1: c.neonLime,
    2: c.electricBlue,
    3: c.success,
    4: '#B07BF0',
  };
}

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
    letterSpacing: 0.5,
  },
  h1: {
    fontSize: 26,
    lineHeight: 30,
    fontWeight: '900' as const,
    letterSpacing: 0.3,
  },
  h2: {
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '800' as const,
    letterSpacing: 0.25,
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
    letterSpacing: 0.6,
  },
} as const;

export interface AvatarDef {
  key: string;
  emoji: string;
  bg: string;
}

export const STARTER_AVATARS: AvatarDef[] = [
  { key: 'fox', emoji: '🦊', bg: '#C2652E' },
  { key: 'cat', emoji: '🐱', bg: '#7D5BA6' },
  { key: 'dog', emoji: '🐶', bg: '#B07D4F' },
  { key: 'panda', emoji: '🐼', bg: '#4E5D6C' },
  { key: 'owl', emoji: '🦉', bg: '#5560A3' },
  { key: 'tiger', emoji: '🐯', bg: '#CC7032' },
];

export const AVATARS: AvatarDef[] = [
  ...STARTER_AVATARS,
  { key: 'frog', emoji: '🐸', bg: '#4B9B60' },
  { key: 'robot', emoji: '🤖', bg: '#3E7CB1' },
  { key: 'ghost', emoji: '👻', bg: '#66758A' },
  { key: 'octopus', emoji: '🐙', bg: '#845EC2' },
  { key: 'unicorn', emoji: '🦄', bg: '#C05A8D' },
  { key: 'alien', emoji: '👽', bg: '#3B9A83' },
  { key: 'ninja', emoji: '🥷', bg: '#3D5A80' },
  { key: 'chef', emoji: '👨‍🍳', bg: '#D96870' },
  { key: 'detective', emoji: '🕵️', bg: '#4B79B8' },
  { key: 'dino', emoji: '🦖', bg: '#4FA85A' },
  { key: 'pirate', emoji: '🏴‍☠️', bg: '#B8861A' },
  { key: 'wizard', emoji: '🧙', bg: '#6C5BC4' },
  { key: 'astronaut', emoji: '🧑‍🚀', bg: '#3D9E94' },
  { key: 'dragon', emoji: '🐉', bg: '#C99220' },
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

// ---------------------------------------------------------------------------
// Dynamic Theme Context (instant Light/Dark + 4 color palettes)
// ---------------------------------------------------------------------------
const THEME_STORAGE_KEY = 'roomrush:theme_v1';

interface AppThemeContextValue {
  themeId: ThemeId;
  colorMode: ColorMode;
  colors: PaletteColors;
  teamColors: Record<number, string>;
  setThemeId: (id: ThemeId) => void;
  setColorMode: (mode: ColorMode) => void;
  toggleColorMode: () => void;
  themeReady: boolean;
}

const AppThemeContext = createContext<AppThemeContextValue>({
  themeId: 'sky',
  colorMode: 'dark',
  colors: PALETTES.sky.dark,
  teamColors: getTeamColors(PALETTES.sky.dark),
  setThemeId: () => {},
  setColorMode: () => {},
  toggleColorMode: () => {},
  themeReady: true,
});

function syncMutableColors(palette: PaletteColors) {
  Object.assign(colors, palette);
  Object.assign(teamColors, getTeamColors(palette));
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    document.body.style.backgroundColor = palette.bg;
    document.documentElement.style.backgroundColor = palette.bg;
  }
}

export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeId, setThemeIdState] = useState<ThemeId>('sky');
  const [colorMode, setColorModeState] = useState<ColorMode>('dark');
  const [themeReady, setThemeReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((raw) => {
        if (!mounted || !raw) return;
        const parsed = JSON.parse(raw) as { themeId?: ThemeId; colorMode?: ColorMode };
        if (parsed.themeId && parsed.themeId in PALETTES) {
          setThemeIdState(parsed.themeId);
        }
        if (parsed.colorMode === 'dark' || parsed.colorMode === 'light') {
          setColorModeState(parsed.colorMode);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setThemeReady(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const persist = useCallback((id: ThemeId, mode: ColorMode) => {
    void AsyncStorage.setItem(THEME_STORAGE_KEY, JSON.stringify({ themeId: id, colorMode: mode })).catch(() => {});
  }, []);

  const setThemeId = useCallback(
    (id: ThemeId) => {
      setThemeIdState(id);
      persist(id, colorMode);
    },
    [colorMode, persist]
  );

  const setColorMode = useCallback(
    (mode: ColorMode) => {
      setColorModeState(mode);
      persist(themeId, mode);
    },
    [themeId, persist]
  );

  const toggleColorMode = useCallback(() => {
    const next: ColorMode = colorMode === 'dark' ? 'light' : 'dark';
    setColorModeState(next);
    persist(themeId, next);
  }, [colorMode, themeId, persist]);

  const activeColors = PALETTES[themeId][colorMode];
  const activeTeamColors = useMemo(() => getTeamColors(activeColors), [activeColors]);

  useEffect(() => {
    syncMutableColors(activeColors);
  }, [activeColors]);

  const value = useMemo<AppThemeContextValue>(
    () => ({
      themeId,
      colorMode,
      colors: activeColors,
      teamColors: activeTeamColors,
      setThemeId,
      setColorMode,
      toggleColorMode,
      themeReady,
    }),
    [themeId, colorMode, activeColors, activeTeamColors, setThemeId, setColorMode, toggleColorMode, themeReady]
  );

  return React.createElement(AppThemeContext.Provider, { value }, children);
}

export function useAppTheme() {
  return useContext(AppThemeContext);
}

export function useThemedStyles<T extends Record<string, any>>(
  factory: (c: PaletteColors) => T
): T {
  const { colors: activeColors } = useAppTheme();
  return useMemo(() => StyleSheet.create(factory(activeColors)) as unknown as T, [activeColors, factory]);
}
