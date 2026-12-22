import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, radius } from '@/theme';

interface ProgressBarProps {
  value: number; // 0..1
  color?: string;
  height?: number;
}

export function ProgressBar({ value, color = colors.neonLime, height = 8 }: ProgressBarProps) {
  const pct = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0)) * 100;
  return (
    <View style={[styles.track, { height, borderRadius: height / 2 }]}>
      <View
        style={[
          styles.fill,
          { width: `${pct}%`, backgroundColor: color, borderRadius: height / 2 },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    width: '100%',
    backgroundColor: colors.surface2,
    overflow: 'hidden',
    borderRadius: radius.full,
  },
  fill: {
    height: '100%',
  },
});
