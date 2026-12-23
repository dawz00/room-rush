import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { ModalSheet, ProgressBar, RankBadge } from '@/components/ui';
import { useAuth } from '@/lib/authContext';
import type { RankTier } from '@/lib/types';
import { divisionColors, radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

interface RoadmapTier {
  tier: RankTier;
  min: number;
  max: number | null;
  rewardEn: string;
  rewardRu: string;
}

const ROADMAP_TIERS: RoadmapTier[] = [
  { tier: 'rookie', min: 0, max: 899, rewardEn: 'Start', rewardRu: 'Старт' },
  { tier: 'bronze', min: 900, max: 1099, rewardEn: '+50 🪙', rewardRu: '+50 🪙' },
  { tier: 'silver', min: 1100, max: 1299, rewardEn: 'Frame', rewardRu: 'Рамка' },
  { tier: 'gold', min: 1300, max: 1499, rewardEn: '+150 🪙', rewardRu: '+150 🪙' },
  { tier: 'platinum', min: 1500, max: 1699, rewardEn: 'Title', rewardRu: 'Звание' },
  { tier: 'diamond', min: 1700, max: 1899, rewardEn: '+300 🪙', rewardRu: '+300 🪙' },
  { tier: 'master', min: 1900, max: null, rewardEn: 'Crown 👑', rewardRu: 'Корона 👑' },
];

function getTierForRating(rating: number): {
  current: RoadmapTier;
  next: RoadmapTier | null;
  progress: number;
  needed: number;
} {
  const idx = ROADMAP_TIERS.findIndex((d) => d.max === null || rating <= d.max);
  const safeIdx = idx === -1 ? ROADMAP_TIERS.length - 1 : idx;
  const current = ROADMAP_TIERS[safeIdx];
  const next = ROADMAP_TIERS[safeIdx + 1] ?? null;
  if (!next || current.max === null) {
    return { current, next: null, progress: 1, needed: 0 };
  }
  const span = current.max - current.min + 1;
  const progress = Math.max(0, Math.min(1, (rating - current.min) / span));
  const needed = Math.max(0, next.min - rating);
  return { current, next, progress, needed };
}

interface RanksModalProps {
  visible: boolean;
  onClose: () => void;
  rating: number;
}

export function RanksModal({ visible, onClose, rating }: RanksModalProps) {
  const { language, t } = useAuth();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const info = getTierForRating(rating);
  const currentColor = divisionColors[info.current.tier];

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title={language === 'ru' ? 'Ранги и MMR' : 'Rank Roadmap'}
    >
      <View style={[styles.summaryCard, { borderColor: currentColor }]}>
        <View style={styles.summaryTop}>
          <RankBadge
            tier={info.current.tier}
            rating={rating}
            size="md"
            label={t(`divisions.${info.current.tier}`)}
          />
          <Text allowFontScaling={false} style={styles.summaryNeeded}>
            {info.next
              ? language === 'ru'
                ? `${info.needed} MMR до ${t(`divisions.${info.next.tier}`)}`
                : `${info.needed} MMR to ${t(`divisions.${info.next.tier}`)}`
              : language === 'ru'
                ? 'Макс. ранг'
                : 'Max rank'}
          </Text>
        </View>
        <ProgressBar value={info.progress} color={currentColor} height={8} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.list}
      >
        {ROADMAP_TIERS.map((row) => {
          const isCurrent = row.tier === info.current.tier;
          const isUnlocked = rating >= row.min;
          const color = divisionColors[row.tier];
          const rangeLabel = row.max === null ? `${row.min}+` : `${row.min}–${row.max}`;
          const rewardLabel = language === 'ru' ? row.rewardRu : row.rewardEn;
          return (
            <View
              key={row.tier}
              style={[
                styles.tierRow,
                !isUnlocked && styles.tierRowLocked,
                isCurrent && {
                  borderColor: color,
                  backgroundColor: `${color}1A`,
                },
              ]}
            >
              <View style={styles.tierLeft}>
                <RankBadge
                  tier={row.tier}
                  size="sm"
                  label={t(`divisions.${row.tier}`)}
                />
                <Text
                  allowFontScaling={false}
                  numberOfLines={1}
                  style={[
                    styles.rangeText,
                    isCurrent && { color: colors.textPrimary },
                  ]}
                >
                  {rangeLabel}
                </Text>
              </View>
              <View style={styles.tierRight}>
                <View
                  style={[
                    styles.rewardPill,
                    isUnlocked
                      ? { borderColor: color, backgroundColor: `${color}22` }
                      : styles.rewardPillLocked,
                  ]}
                >
                  <Text
                    allowFontScaling={false}
                    numberOfLines={1}
                    style={[
                      styles.rewardText,
                      isUnlocked ? { color: colors.textPrimary } : styles.rewardTextLocked,
                    ]}
                  >
                    {isUnlocked ? `✓ ${rewardLabel}` : `🔒 ${rewardLabel}`}
                  </Text>
                </View>
                {isCurrent ? (
                  <View style={[styles.youPill, { backgroundColor: color }]}>
                    <Text allowFontScaling={false} numberOfLines={1} style={styles.youText}>
                      {language === 'ru' ? 'ВЫ' : 'YOU'}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          );
        })}
      </ScrollView>

      <Text allowFontScaling style={styles.eloNote}>
        {language === 'ru'
          ? 'Старт с 1000 MMR (Бронза — классическая середина Elo, чтобы расти или падать).'
          : 'New players start at 1000 MMR (Bronze — classic Elo midpoint so you can climb or fall).'}
      </Text>
    </ModalSheet>
  );
}

const makeStyles = (c: PaletteColors) => ({
  summaryCard: {
    backgroundColor: c.surface2,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    padding: spacing.md,
    gap: spacing.sm,
  },
  summaryTop: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: spacing.sm,
    flexWrap: 'wrap' as const,
  },
  summaryNeeded: {
    color: c.textSecondary,
    fontSize: 12,
    fontWeight: '800' as const,
  },
  list: {
    gap: spacing.xs,
    paddingVertical: spacing.xs,
  },
  tierRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    backgroundColor: c.surface2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    paddingHorizontal: 8,
    paddingVertical: 10,
    gap: 6,
  },
  tierRowLocked: {
    opacity: 0.72,
  },
  tierLeft: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  tierRight: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    flexShrink: 0,
  },
  rangeText: {
    color: c.textSecondary,
    fontSize: 11,
    fontWeight: '800' as const,
    flexShrink: 0,
  },
  rewardPill: {
    borderRadius: radius.full,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 3,
    flexShrink: 0,
  },
  rewardPillLocked: {
    backgroundColor: c.surface,
    borderColor: c.surfaceBorder,
  },
  rewardText: {
    fontSize: 10,
    fontWeight: '900' as const,
  },
  rewardTextLocked: {
    color: c.textMuted,
  },
  youPill: {
    borderRadius: radius.full,
    paddingHorizontal: 6,
    paddingVertical: 2,
    flexShrink: 0,
  },
  youText: {
    color: '#0D1520',
    fontSize: 9,
    fontWeight: '900' as const,
    letterSpacing: 0.4,
  },
  eloNote: {
    color: c.textMuted,
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center' as const,
  },
});
