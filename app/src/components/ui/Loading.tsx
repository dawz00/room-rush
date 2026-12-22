import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing } from '@/theme';

export function LoadingState({ label }: { label?: string }) {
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
  return <View style={[styles.skeleton, { height, width }]} />;
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.xl,
  },
  label: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  skeleton: {
    backgroundColor: colors.surface2,
    borderRadius: radius.md,
    opacity: 0.7,
  },
});
