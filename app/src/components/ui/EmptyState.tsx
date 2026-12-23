import React from 'react';
import { Text, View } from 'react-native';
import { spacing, useThemedStyles, type PaletteColors } from '@/theme';
import { Button } from './Button';

interface EmptyStateProps {
  icon?: string;
  title: string;
  body?: string;
  actionTitle?: string;
  onAction?: () => void;
}

export function EmptyState({ icon = '🎯', title, body, actionTitle, onAction }: EmptyStateProps) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.wrap}>
      <Text style={styles.icon}>{icon}</Text>
      <Text allowFontScaling style={styles.title}>
        {title}
      </Text>
      {body ? (
        <Text allowFontScaling style={styles.body}>
          {body}
        </Text>
      ) : null}
      {actionTitle && onAction ? (
        <Button title={actionTitle} onPress={onAction} variant="secondary" size="sm" />
      ) : null}
    </View>
  );
}

const makeStyles = (c: PaletteColors) => ({
  wrap: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingVertical: spacing.xxxl,
    paddingHorizontal: spacing.xl,
    gap: spacing.sm,
  },
  icon: {
    fontSize: 42,
    marginBottom: spacing.xs,
  },
  title: {
    color: c.textPrimary,
    fontSize: 16,
    fontWeight: '800' as const,
    textAlign: 'center' as const,
  },
  body: {
    color: c.textSecondary,
    fontSize: 14,
    textAlign: 'center' as const,
    lineHeight: 20,
    marginBottom: spacing.sm,
  },
});
