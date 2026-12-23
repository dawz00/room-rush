import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';
import type { RatingPoint } from '@/lib/types';
import { spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

interface RatingChartProps {
  points: RatingPoint[];
  height?: number;
  emptyLabel: string;
}

export function RatingChart({ points, height = 140, emptyLabel }: RatingChartProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const width = 320;
  const padX = 12;
  const padY = 16;

  if (points.length < 2) {
    return (
      <View style={[styles.empty, { height }]}>
        <Text allowFontScaling style={styles.emptyText}>
          {emptyLabel}
        </Text>
      </View>
    );
  }

  const values = points.map((p) => p.new_rating);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const range = Math.max(20, maxVal - minVal);

  const coords = points.map((p, idx) => {
    const x = padX + (idx / (points.length - 1)) * (width - padX * 2);
    const y = padY + (1 - (p.new_rating - minVal) / range) * (height - padY * 2);
    return { x, y, value: p.new_rating };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(height - padY).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(height - padY).toFixed(1)} Z`;

  const last = coords[coords.length - 1];

  return (
    <View style={styles.wrap}>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        <Defs>
          <LinearGradient id="ratingFill" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.electricBlue} stopOpacity={0.35} />
            <Stop offset="1" stopColor={colors.electricBlue} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Line
          x1={padX}
          y1={padY}
          x2={width - padX}
          y2={padY}
          stroke={colors.surfaceBorder}
          strokeDasharray="4 4"
          strokeWidth={1}
        />
        <Line
          x1={padX}
          y1={height / 2}
          x2={width - padX}
          y2={height / 2}
          stroke={colors.surfaceBorder}
          strokeDasharray="4 4"
          strokeWidth={1}
        />
        <Line
          x1={padX}
          y1={height - padY}
          x2={width - padX}
          y2={height - padY}
          stroke={colors.surfaceBorder}
          strokeWidth={1}
        />
        <Path d={areaPath} fill="url(#ratingFill)" />
        <Path
          d={linePath}
          fill="none"
          stroke={colors.neonLime}
          strokeWidth={3}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <Circle cx={last.x} cy={last.y} r={5} fill={colors.neonLime} stroke={colors.bg} strokeWidth={2} />
      </Svg>
      <View style={styles.axis}>
        <Text allowFontScaling style={styles.axisText}>
          {minVal}
        </Text>
        <Text allowFontScaling style={styles.axisText}>
          {maxVal}
        </Text>
      </View>
    </View>
  );
}

const makeStyles = (c: PaletteColors) => ({
  wrap: {
    width: '100%' as const,
    gap: 2,
  },
  axis: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: spacing.xs,
  },
  axisText: {
    color: c.textMuted,
    fontSize: 11,
    fontWeight: '700' as const,
  },
  empty: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: spacing.lg,
  },
  emptyText: {
    color: c.textSecondary,
    fontSize: 13,
    textAlign: 'center' as const,
  },
});
