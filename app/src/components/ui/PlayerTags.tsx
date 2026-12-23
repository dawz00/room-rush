import React from 'react';
import { Text, View, type ViewStyle } from 'react-native';
import type { Language, PlayerTag } from '@/lib/types';
import { radius, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

const TITLE_LABELS: Record<string, { en: string; ru: string; color: string }> = {
  title_speedster: { en: 'Speedster', ru: 'Спринтер', color: '#4EB8F5' },
  title_seeker: { en: 'Room Seeker', ru: 'Искатель', color: '#69C974' },
  title_champion: { en: 'Champion', ru: 'Чемпион', color: '#EBB73B' },
  title_collector: { en: 'Collector', ru: 'Коллекционер', color: '#9D8DF5' },
  title_legend: { en: 'Legend', ru: 'Легенда', color: '#F07A82' },
  title_pioneer: { en: 'Pioneer', ru: 'Первопроходец', color: '#EBB73B' },
};

interface PlayerTagsProps {
  tags?: PlayerTag[] | null;
  equippedTitle?: string | null;
  language?: Language;
  compact?: boolean;
  centered?: boolean;
  maxTags?: number;
  style?: ViewStyle;
}

export function PlayerTags({
  tags,
  equippedTitle,
  language = 'en',
  compact = false,
  centered = false,
  maxTags,
  style,
}: PlayerTagsProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const rawTags = tags ?? [];
  const safeTags = typeof maxTags === 'number' ? rawTags.slice(0, maxTags) : rawTags;
  const titleMeta = equippedTitle ? TITLE_LABELS[equippedTitle] : null;
  const fallbackTitle =
    equippedTitle && !titleMeta
      ? equippedTitle.replace(/^title_/, '').replace(/_/g, ' ')
      : null;

  if (safeTags.length === 0 && !equippedTitle) {
    return null;
  }

  return (
    <View style={[styles.wrap, centered && styles.centered, style]}>
      {equippedTitle ? (
        <View
          style={[
            styles.pill,
            compact && styles.pillCompact,
            {
              borderColor: titleMeta?.color ?? colors.neonLime,
              backgroundColor: `${titleMeta?.color ?? colors.neonLime}20`,
            },
          ]}
        >
          <Text
            allowFontScaling={false}
            numberOfLines={1}
            style={[
              styles.pillText,
              compact && styles.pillTextCompact,
              { color: titleMeta?.color ?? colors.neonLime },
            ]}
          >
            ✦ {titleMeta ? (language === 'ru' ? titleMeta.ru : titleMeta.en) : fallbackTitle}
          </Text>
        </View>
      ) : null}

      {safeTags.map((tag) => {
        const tint = tag.color || colors.electricBlue;
        return (
          <View
            key={tag.code}
            style={[
              styles.pill,
              compact && styles.pillCompact,
              {
                borderColor: `${tint}AA`,
                backgroundColor: `${tint}1F`,
              },
            ]}
          >
            <Text
              allowFontScaling={false}
              numberOfLines={1}
              style={[
                styles.pillText,
                compact && styles.pillTextCompact,
                { color: tint },
              ]}
            >
              {tag.icon ? `${tag.icon} ` : ''}
              {tag.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const makeStyles = (_c: PaletteColors) => ({
  wrap: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    alignItems: 'center' as const,
    gap: 5,
    flexShrink: 1,
  },
  centered: {
    justifyContent: 'center' as const,
  },
  pill: {
    borderRadius: radius.full,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
    maxWidth: '100%' as const,
  },
  pillCompact: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  pillText: {
    fontSize: 10,
    fontWeight: '900' as const,
    letterSpacing: 0.4,
    flexShrink: 1,
  },
  pillTextCompact: {
    fontSize: 9,
    letterSpacing: 0.3,
  },
});
