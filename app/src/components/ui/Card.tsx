import React from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { colors, radius, spacing } from '@/theme';

interface CardProps {
  children: React.ReactNode;
  style?: ViewStyle;
  elevated?: boolean;
  accentColor?: string;
}

export function Card({ children, style, elevated = false, accentColor }: CardProps) {
  return (
    <View
      style={[
        styles.card,
        elevated && styles.elevated,
        accentColor ? { borderColor: accentColor } : null,
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    padding: spacing.lg,
  },
  elevated: {
    backgroundColor: colors.surface2,
  },
});
