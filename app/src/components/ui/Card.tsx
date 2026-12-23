import React from 'react';
import { View, type ViewStyle } from 'react-native';
import { radius, spacing, useThemedStyles, type PaletteColors } from '@/theme';

interface CardProps {
  children: React.ReactNode;
  style?: ViewStyle;
  elevated?: boolean;
  accentColor?: string;
}

export function Card({ children, style, elevated = false, accentColor }: CardProps) {
  const styles = useThemedStyles(makeStyles);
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

const makeStyles = (c: PaletteColors) => ({
  card: {
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    padding: spacing.lg,
  },
  elevated: {
    backgroundColor: c.surface2,
  },
});
