import React from 'react';
import { Text, View } from 'react-native';
import { localizeItemName } from '@/i18n';
import type { Language, RoundItem } from '@/lib/types';
import { CATEGORY_ICONS, radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

interface ItemCardProps {
  item: RoundItem;
  language: Language;
  categoryLabel: string;
  difficultyLabel: string;
  targetLabel: string;
}

export function ItemCard({
  item,
  language,
  categoryLabel,
  difficultyLabel,
  targetLabel,
}: ItemCardProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const name = localizeItemName(item, language);
  const diffColor =
    item.difficulty === 'hard'
      ? colors.error
      : item.difficulty === 'medium'
        ? colors.warning
        : colors.success;

  return (
    <View style={styles.card}>
      <Text allowFontScaling style={styles.kicker}>
        {targetLabel}
      </Text>
      <View style={styles.emojiRing}>
        <Text style={styles.emoji}>{item.icon || CATEGORY_ICONS[item.category] || '🎯'}</Text>
      </View>
      <Text allowFontScaling style={styles.name}>
        {name.toUpperCase()}
      </Text>
      <View style={styles.chips}>
        <View style={styles.chip}>
          <Text allowFontScaling style={styles.chipText}>
            {CATEGORY_ICONS[item.category]} {categoryLabel}
          </Text>
        </View>
        <View style={[styles.chip, { borderColor: diffColor, backgroundColor: `${diffColor}22` }]}>
          <Text allowFontScaling style={[styles.chipText, { color: diffColor }]}>
            {difficultyLabel}
          </Text>
        </View>
      </View>
    </View>
  );
}

const makeStyles = (c: PaletteColors) => ({
  card: {
    alignItems: 'center' as const,
    backgroundColor: c.surface,
    borderRadius: radius.xl,
    borderWidth: 2,
    borderColor: c.electricBlue,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  kicker: {
    color: c.electricBlue,
    fontSize: 11,
    fontWeight: '900' as const,
    letterSpacing: 1.4,
  },
  emojiRing: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: c.surface2,
    borderWidth: 2,
    borderColor: c.accentSoft,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  emoji: {
    fontSize: 48,
  },
  name: {
    color: c.textPrimary,
    fontSize: 24,
    fontWeight: '900' as const,
    textAlign: 'center' as const,
    letterSpacing: 0.5,
  },
  chips: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    flexWrap: 'wrap' as const,
    justifyContent: 'center' as const,
  },
  chip: {
    backgroundColor: c.surface2,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipText: {
    color: c.textSecondary,
    fontSize: 11,
    fontWeight: '800' as const,
    letterSpacing: 0.5,
  },
});
