import React from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

export function LoadingState({ label }: { label?: string }) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={colors.neonLime} />
      {label ? (
        <Text allowFontScaling style={styles.label}>
          {label}
        </Text>
      ) : null}
    </View>
  );
}

export function Skeleton({ height = 56, width = '100%' as const }: { height?: number; width?: number | `${number}%` }) {
  const styles = useThemedStyles(makeStyles);
  return <View style={[styles.skeleton, { height, width }]} />;
}

const makeStyles = (c: PaletteColors) => ({
  center: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: spacing.md,
    padding: spacing.xl,
  },
  label: {
    color: c.textSecondary,
    fontSize: 14,
    fontWeight: '700' as const,
    letterSpacing: 0.4,
  },
  skeleton: {
    backgroundColor: c.surface2,
    borderRadius: radius.md,
    opacity: 0.7,
  },
});
