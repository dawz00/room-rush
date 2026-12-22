import React from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import type { RankTier } from '@/lib/types';
import { colors, radius, spacing } from '@/theme';
import { Avatar } from './Avatar';
import { RankBadge } from './RankBadge';

interface PlayerCardProps {
  username: string;
  displayName?: string;
  avatar: string;
  rating: number;
  rankTier: RankTier;
  statusLabel?: string;
  statusColor?: string;
  accentColor?: string;
  badgeText?: string;
  compact?: boolean;
  rightSlot?: React.ReactNode;
  style?: ViewStyle;
}

export function PlayerCard({
  username,
  displayName,
  avatar,
  rating,
  rankTier,
  statusLabel,
  statusColor,
  accentColor,
  badgeText,
  compact = false,
  rightSlot,
  style,
}: PlayerCardProps) {
  return (
    <View
      style={[
        styles.card,
        compact && styles.compact,
        accentColor ? { borderColor: accentColor } : null,
        style,
      ]}
    >
      <Avatar avatarKey={avatar} size={compact ? 38 : 48} ringColor={accentColor} />
      <View style={styles.info}>
        <View style={styles.nameRow}>
          <Text allowFontScaling numberOfLines={1} style={[styles.name, compact && styles.nameCompact]}>
            {displayName || username}
          </Text>
          {badgeText ? (
            <View style={[styles.badge, accentColor ? { backgroundColor: accentColor } : null]}>
              <Text allowFontScaling style={styles.badgeText}>
                {badgeText}
              </Text>
            </View>
          ) : null}
        </View>
        <Text allowFontScaling numberOfLines={1} style={styles.handle}>
          @{username}
        </Text>
        <View style={styles.metaRow}>
          <RankBadge tier={rankTier} rating={rating} size="sm" />
          {statusLabel ? (
            <Text
              allowFontScaling
              numberOfLines={1}
              style={[styles.status, statusColor ? { color: statusColor } : null]}
            >
              {statusLabel}
            </Text>
          ) : null}
        </View>
      </View>
      {rightSlot}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    padding: spacing.md,
  },
  compact: {
    padding: spacing.sm,
    gap: spacing.sm,
  },
  info: {
    flex: 1,
    gap: 2,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  name: {
    color: colors.white,
    fontSize: 16,
    fontWeight: '800',
    flexShrink: 1,
  },
  nameCompact: {
    fontSize: 14,
  },
  handle: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: 3,
    flexWrap: 'wrap',
  },
  status: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  badge: {
    backgroundColor: colors.neonLime,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.sm,
  },
  badgeText: {
    color: colors.inkOnLime,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
});
