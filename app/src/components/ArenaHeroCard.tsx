import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Polygon, Rect, Stop } from 'react-native-svg';
import { ProgressBar } from '@/components/ui';
import { DIVISIONS, getDivisionProgress } from '@/lib/gameRules';
import type { Language, RankTier } from '@/lib/types';
import { radius, spacing, useThemedStyles, type PaletteColors } from '@/theme';

export interface ArenaTheme {
  tier: RankTier;
  arenaNum: number;
  icon: string;
  nameRu: string;
  nameEn: string;
  accent: string;
  accentSoft: string;
  bgStart: string;
  bgEnd: string;
  pattern: 'grid' | 'diag' | 'diamond' | 'arcs' | 'chevron' | 'rays';
}

export const ARENA_THEMES: Record<RankTier, ArenaTheme> = {
  rookie: {
    tier: 'rookie',
    arenaNum: 1,
    icon: '🧢',
    nameRu: 'Прихожая',
    nameEn: 'Entryway',
    accent: '#8FA3B8',
    accentSoft: 'rgba(143,163,184,0.16)',
    bgStart: '#1E2936',
    bgEnd: '#131B24',
    pattern: 'grid',
  },
  bronze: {
    tier: 'bronze',
    arenaNum: 2,
    icon: '🥉',
    nameRu: 'Кухня',
    nameEn: 'Kitchen Floor',
    accent: '#E09A5C',
    accentSoft: 'rgba(224,154,92,0.18)',
    bgStart: '#2D2118',
    bgEnd: '#1B1410',
    pattern: 'grid',
  },
  silver: {
    tier: 'silver',
    arenaNum: 3,
    icon: '🥈',
    nameRu: 'Гостиная',
    nameEn: 'Living Room',
    accent: '#C4D4E6',
    accentSoft: 'rgba(196,212,230,0.18)',
    bgStart: '#222D3A',
    bgEnd: '#151C25',
    pattern: 'diag',
  },
  gold: {
    tier: 'gold',
    arenaNum: 4,
    icon: '🥇',
    nameRu: 'Чердак',
    nameEn: 'Attic Rush',
    accent: '#F5C451',
    accentSoft: 'rgba(245,196,81,0.20)',
    bgStart: '#302711',
    bgEnd: '#1B160B',
    pattern: 'diamond',
  },
  platinum: {
    tier: 'platinum',
    arenaNum: 5,
    icon: '💎',
    nameRu: 'Неон-холл',
    nameEn: 'Neon Hallway',
    accent: '#4BE1EC',
    accentSoft: 'rgba(75,225,236,0.18)',
    bgStart: '#112B30',
    bgEnd: '#0D1C20',
    pattern: 'arcs',
  },
  diamond: {
    tier: 'diamond',
    arenaNum: 6,
    icon: '💠',
    nameRu: 'Студия',
    nameEn: 'Vault Studio',
    accent: '#7B93FF',
    accentSoft: 'rgba(123,147,255,0.22)',
    bgStart: '#1B203B',
    bgEnd: '#101325',
    pattern: 'chevron',
  },
  master: {
    tier: 'master',
    arenaNum: 7,
    icon: '👑',
    nameRu: 'Пентхаус',
    nameEn: 'Grand Penthouse',
    accent: '#FF9F43',
    accentSoft: 'rgba(255,159,67,0.22)',
    bgStart: '#331C23',
    bgEnd: '#190E14',
    pattern: 'rays',
  },
};

export const ARENA_ORDER: RankTier[] = [
  'rookie',
  'bronze',
  'silver',
  'gold',
  'platinum',
  'diamond',
  'master',
];

export const TRAINING_ARENA: ArenaTheme = {
  tier: 'rookie',
  arenaNum: 0,
  icon: '🧪',
  nameRu: 'Тренировочный полигон',
  nameEn: 'Training Camp',
  accent: '#A3E635',
  accentSoft: 'rgba(163,230,53,0.18)',
  bgStart: '#1D2B1E',
  bgEnd: '#101A13',
  pattern: 'grid',
};

export const CUSTOM_ARENAS: Record<string, ArenaTheme> = {
  arena_cyber: {
    tier: 'platinum',
    arenaNum: 0,
    icon: '⚡',
    nameRu: 'Кибер-сетка',
    nameEn: 'Cyber Grid',
    accent: '#22D3EE',
    accentSoft: 'rgba(34,211,238,0.20)',
    bgStart: '#0D2638',
    bgEnd: '#091522',
    pattern: 'grid',
  },
  arena_lava: {
    tier: 'gold',
    arenaNum: 0,
    icon: '🌋',
    nameRu: 'Лавовый пол',
    nameEn: 'Lava Floor',
    accent: '#FF5E3A',
    accentSoft: 'rgba(255,94,58,0.22)',
    bgStart: '#3A1712',
    bgEnd: '#1E0B0A',
    pattern: 'rays',
  },
  arena_sakura: {
    tier: 'silver',
    arenaNum: 0,
    icon: '🌸',
    nameRu: 'Сакура',
    nameEn: 'Sakura Room',
    accent: '#FF7EB6',
    accentSoft: 'rgba(255,126,182,0.20)',
    bgStart: '#351D2B',
    bgEnd: '#1E1019',
    pattern: 'arcs',
  },
  arena_galaxy: {
    tier: 'diamond',
    arenaNum: 0,
    icon: '🌌',
    nameRu: 'Галактика',
    nameEn: 'Galaxy Loft',
    accent: '#A78BFA',
    accentSoft: 'rgba(167,139,250,0.22)',
    bgStart: '#1E173B',
    bgEnd: '#0D0B1F',
    pattern: 'diamond',
  },
  arena_vault: {
    tier: 'master',
    arenaNum: 0,
    icon: '🏛️',
    nameRu: 'Золотой сейф',
    nameEn: 'Gold Vault',
    accent: '#FBBF24',
    accentSoft: 'rgba(251,191,36,0.22)',
    bgStart: '#36270B',
    bgEnd: '#1A1306',
    pattern: 'chevron',
  },
};

export function resolveArenaTheme(
  tier: RankTier,
  equippedArena?: string | null,
  isTraining = false
): { theme: ArenaTheme; isCustom: boolean; isTraining: boolean } {
  if (isTraining) return { theme: TRAINING_ARENA, isCustom: false, isTraining: true };
  if (equippedArena && CUSTOM_ARENAS[equippedArena]) {
    return { theme: CUSTOM_ARENAS[equippedArena], isCustom: true, isTraining: false };
  }
  return { theme: ARENA_THEMES[tier] ?? ARENA_THEMES.bronze, isCustom: false, isTraining: false };
}

function ArenaBackdrop({ arena }: { arena: ArenaTheme }) {
  const stroke = arena.accent;
  return (
    <Svg
      width="100%"
      height="100%"
      viewBox="0 0 360 120"
      preserveAspectRatio="xMidYMid slice"
      style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
    >
      <Defs>
        <LinearGradient id={`arena-bg-${arena.tier}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={arena.accent} stopOpacity="0.20" />
          <Stop offset="1" stopColor={arena.accent} stopOpacity="0.04" />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="360" height="120" fill={`url(#arena-bg-${arena.tier})`} />


      {arena.pattern === 'grid' ? (
        <>
          {[60, 120, 180, 240, 300].map((x) => (
            <Line key={x} x1={x} y1={0} x2={x} y2={120} stroke={stroke} strokeOpacity="0.10" strokeWidth="1" />
          ))}
          {[40, 80].map((y) => (
            <Line key={y} x1={0} y1={y} x2={360} y2={y} stroke={stroke} strokeOpacity="0.10" strokeWidth="1" />
          ))}
        </>
      ) : null}

      {arena.pattern === 'diag' ? (
        <>
          {[-40, 20, 80, 140, 200, 260, 320].map((x) => (
            <Line key={x} x1={x} y1={120} x2={x + 90} y2={0} stroke={stroke} strokeOpacity="0.11" strokeWidth="1.5" />
          ))}
        </>
      ) : null}

      {arena.pattern === 'diamond' ? (
        <>
          <Polygon points="180,8 232,60 180,112 128,60" fill="none" stroke={stroke} strokeOpacity="0.16" strokeWidth="1.5" />
          <Polygon points="180,22 214,60 180,98 146,60" fill={stroke} fillOpacity="0.06" stroke={stroke} strokeOpacity="0.12" strokeWidth="1" />
        </>
      ) : null}

      {arena.pattern === 'arcs' ? (
        <>
          <Circle cx="305" cy="60" r="34" fill="none" stroke={stroke} strokeOpacity="0.16" strokeWidth="1.5" />
          <Circle cx="305" cy="60" r="58" fill="none" stroke={stroke} strokeOpacity="0.10" strokeWidth="1.5" />
          <Circle cx="305" cy="60" r="84" fill="none" stroke={stroke} strokeOpacity="0.06" strokeWidth="1.5" />
        </>
      ) : null}

      {arena.pattern === 'chevron' ? (
        <>
          {[0, 44, 88].map((dx) => (
            <Polygon
              key={dx}
              points={`${220 + dx},0 ${252 + dx},60 ${220 + dx},120 ${236 + dx},120 ${268 + dx},60 ${236 + dx},0`}
              fill={stroke}
              fillOpacity="0.08"
            />
          ))}
        </>
      ) : null}

      {arena.pattern === 'rays' ? (
        <>
          {[0, 60, 120, 180, 240, 300, 360].map((x) => (
            <Line key={x} x1={180} y1={120} x2={x} y2={0} stroke={stroke} strokeOpacity="0.11" strokeWidth="1.5" />
          ))}
        </>
      ) : null}

      {/* Soft spotlight orb on the right */}
      <Circle cx="300" cy="58" r="46" fill={stroke} fillOpacity="0.10" />
    </Svg>
  );
}

interface ArenaHeroCardProps {
  rating: number;
  language: Language;
  equippedArena?: string | null;
  isTraining?: boolean;
  previewTier?: RankTier | null;
  showAdminSwitcher?: boolean;
  onStepPreview?: (delta: -1 | 1) => void;
  onPress: () => void;
}

export const ArenaHeroCard = React.memo(function ArenaHeroCard({
  rating,
  language,
  equippedArena,
  isTraining = false,
  previewTier,
  showAdminSwitcher = false,
  onStepPreview,
  onPress,
}: ArenaHeroCardProps) {
  const styles = useThemedStyles(makeStyles);
  const prog = getDivisionProgress(rating);
  const activeTier = previewTier ?? prog.tier;
  const resolved = resolveArenaTheme(
    activeTier,
    previewTier ? null : equippedArena,
    isTraining && !previewTier
  );
  const arena = resolved.theme;
  const isRu = language === 'ru';
  const nextDiv = prog.nextTier ? DIVISIONS.find((d) => d.tier === prog.nextTier) : null;
  const nextArena = prog.nextTier ? ARENA_THEMES[prog.nextTier] : null;
  const remaining = nextDiv ? Math.max(0, nextDiv.minRating - rating) : 0;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.wrap,
        { borderColor: arena.accent },
        pressed && { opacity: 0.9, transform: [{ scale: 0.99 }] },
      ]}
    >
      <ArenaBackdrop arena={arena} />

      <View style={styles.content}>
        <View style={[styles.emblem, { borderColor: arena.accent, backgroundColor: arena.accentSoft }]}>
          <Text style={styles.emblemEmoji}>{arena.icon}</Text>
        </View>

        <View style={styles.textCol}>
          <View style={styles.kickerRow}>
            <Text allowFontScaling={false} style={[styles.kicker, { color: arena.accent }]}>
              {resolved.isTraining
                ? isRu ? 'ТРЕНИРОВКА' : 'TRAINING'
                : resolved.isCustom
                  ? isRu ? 'КАСТОМ' : 'CUSTOM'
                  : isRu ? `АРЕНА ${arena.arenaNum}` : `ARENA ${arena.arenaNum}`}
              {previewTier ? (isRu ? ' · ПРЕВЬЮ' : ' · PREVIEW') : ''}
            </Text>
            <Text allowFontScaling={false} style={styles.ratingText}>
              {resolved.isTraining ? (isRu ? '1 МАТЧ' : '1 MATCH') : `${rating} MMR`}
            </Text>
          </View>

          <Text allowFontScaling numberOfLines={1} style={styles.title}>
            {isRu ? arena.nameRu : arena.nameEn}
          </Text>

          <View style={styles.progBarWrap}>
            <ProgressBar value={prog.progress} color={arena.accent} height={6} />
          </View>

          <View style={styles.nextRow}>
            {nextArena ? (
              <>
                <Text allowFontScaling={false} numberOfLines={1} style={styles.nextLabel}>
                  {isRu ? 'Дальше:' : 'Next:'} {nextArena.icon}{' '}
                  {isRu ? nextArena.nameRu : nextArena.nameEn}
                </Text>
                <Text allowFontScaling={false} style={[styles.nextRemaining, { color: arena.accent }]}>
                  +{remaining} MMR
                </Text>
              </>
            ) : (
              <Text allowFontScaling={false} style={[styles.nextRemaining, { color: arena.accent }]}>
                {isRu ? '★ МАКС. АРЕНА' : '★ MAX ARENA'}
              </Text>
            )}
          </View>
        </View>

        {showAdminSwitcher && onStepPreview ? (
          <View style={styles.adminArrows}>
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                onStepPreview(-1);
              }}
              hitSlop={8}
              style={[styles.arrowBtn, { borderColor: arena.accent }]}
            >
              <Ionicons name="chevron-back" size={14} color={arena.accent} />
            </Pressable>
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                onStepPreview(1);
              }}
              hitSlop={8}
              style={[styles.arrowBtn, { borderColor: arena.accent }]}
            >
              <Ionicons name="chevron-forward" size={14} color={arena.accent} />
            </Pressable>
          </View>
        ) : (
          <Ionicons name="chevron-forward" size={18} color={arena.accent} />
        )}
      </View>
    </Pressable>
  );
});

const makeStyles = (c: PaletteColors) => ({
  wrap: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderBottomWidth: 2.5,
    overflow: 'hidden' as const,
    position: 'relative' as const,
    backgroundColor: c.surface,
  },
  content: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    paddingVertical: 11,
    paddingHorizontal: spacing.md,
  },
  emblem: {
    width: 46,
    height: 46,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  emblemEmoji: {
    fontSize: 24,
  },
  textCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  kickerRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
  },
  kicker: {
    fontSize: 10,
    fontWeight: '900' as const,
    letterSpacing: 1.1,
  },
  ratingText: {
    color: c.textSecondary,
    fontSize: 11,
    fontWeight: '800' as const,
  },
  title: {
    color: c.textPrimary,
    fontSize: 16,
    fontWeight: '900' as const,
  },
  progBarWrap: {
    marginTop: 2,
  },
  nextRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: 6,
    marginTop: 2,
  },
  nextLabel: {
    color: c.textSecondary,
    fontSize: 11,
    fontWeight: '700' as const,
    flex: 1,
  },
  nextRemaining: {
    fontSize: 10,
    fontWeight: '900' as const,
  },
  adminArrows: {
    flexDirection: 'row' as const,
    gap: 4,
  },
  arrowBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    backgroundColor: 'rgba(0,0,0,0.28)',
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
});

