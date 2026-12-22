import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { localizeItemName } from '@/i18n';
import type { Language, RoundItem } from '@/lib/types';
import { CATEGORY_ICONS, colors, radius, spacing } from '@/theme';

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

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 2,
    borderColor: colors.electricBlue,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  kicker: {
    color: colors.electricBlue,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  emojiRing: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.surface2,
    borderWidth: 2,
    borderColor: 'rgba(79, 124, 255, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: {
    fontSize: 48,
  },
  name: {
    color: colors.white,
    fontSize: 24,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: 0.5,
  },
  chips: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  chip: {
    backgroundColor: colors.surface2,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
});
