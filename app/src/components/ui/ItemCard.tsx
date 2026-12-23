import React from 'react';
import { Text, View } from 'react-native';
import { localizeItemName } from '@/i18n';
import type { Language, RoundItem } from '@/lib/types';
import { CATEGORY_ICONS, radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';
import { CategoryArtwork, getCategoryAccent } from './CategoryArtwork';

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
  const { colors, colorMode } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const name = localizeItemName(item, language);
  const catAccent = getCategoryAccent(item.category, colorMode);
  const diffColor =
    item.difficulty === 'hard'
      ? colors.error
      : item.difficulty === 'medium'
        ? colors.warning
        : colors.success;

  return (
    <View style={[styles.card, { borderColor: catAccent }]}>
      <Text allowFontScaling style={[styles.kicker, { color: catAccent }]}>
        {targetLabel}
      </Text>

      <View style={styles.emblemWrap}>
        <View
          style={[
            styles.emojiRing,
            {
              borderColor: `${catAccent}88`,
              backgroundColor: colorMode === 'dark' ? `${catAccent}1A` : `${catAccent}14`,
            },
          ]}
        >
          <Text style={styles.emoji}>{item.icon || CATEGORY_ICONS[item.category] || '🎯'}</Text>
        </View>
        <View style={[styles.catBadgeOverlay, { borderColor: catAccent }]}>
          <CategoryArtwork category={item.category} size={30} showFrame={false} />
        </View>
      </View>

      <Text allowFontScaling style={styles.name}>
        {name.toUpperCase()}
      </Text>

      <View style={styles.chips}>
        <View style={[styles.chip, { borderColor: `${catAccent}55` }]}>
          <CategoryArtwork category={item.category} size={14} showFrame={false} />
          <Text allowFontScaling style={[styles.chipText, { color: catAccent }]}>
            {categoryLabel}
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
  emblemWrap: {
    position: 'relative' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginVertical: 2,
  },
  emojiRing: {
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: c.surface2,
    borderWidth: 2.5,
    borderColor: c.accentSoft,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  catBadgeOverlay: {
    position: 'absolute' as const,
    right: -6,
    bottom: -4,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: c.surface,
    borderWidth: 1.5,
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
    maxWidth: '100%' as const,
    flexShrink: 1,
  },
  chips: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    flexWrap: 'wrap' as const,
    justifyContent: 'center' as const,
  },
  chip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    backgroundColor: c.surface2,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    paddingHorizontal: 10,
    paddingVertical: 4,
    maxWidth: '100%' as const,
  },
  chipText: {
    color: c.textSecondary,
    fontSize: 11,
    fontWeight: '800' as const,
    letterSpacing: 0.5,
    flexShrink: 1,
  },
});
