import React from 'react';
import { View } from 'react-native';
import { radius, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

interface ProgressBarProps {
  value: number; // 0..1
  color?: string;
  height?: number;
}

export function ProgressBar({ value, color, height = 8 }: ProgressBarProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const fill = color ?? colors.neonLime;
  const pct = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0)) * 100;
  return (
    <View style={[styles.track, { height, borderRadius: height / 2 }]}>
      <View
        style={[
          styles.fill,
          { width: `${pct}%`, backgroundColor: fill, borderRadius: height / 2 },
        ]}
      />
    </View>
  );
}

const makeStyles = (c: PaletteColors) => ({
  track: {
    width: '100%' as const,
    backgroundColor: c.surface2,
    overflow: 'hidden' as const,
    borderRadius: radius.full,
  },
  fill: {
    height: '100%' as const,
  },
});
