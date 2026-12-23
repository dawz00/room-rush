import React, { useEffect } from 'react';
import { Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { formatSeconds, isUrgentTime } from '@/lib/gameRules';
import { useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

interface TimerProps {
  remainingSeconds: number;
  totalSeconds: number;
  size?: number;
  strokeWidth?: number;
  unitLabel?: string;
}

export function Timer({
  remainingSeconds,
  totalSeconds,
  size = 112,
  strokeWidth = 9,
  unitLabel = 'SEC',
}: TimerProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const urgent = isUrgentTime(remainingSeconds, 10);
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (urgent) {
      pulse.value = withRepeat(
        withSequence(
          withTiming(1.07, { duration: 280 }),
          withTiming(1, { duration: 280 })
        ),
        -1,
        false
      );
    } else {
      pulse.value = withTiming(1, { duration: 150 });
    }
  }, [urgent, pulse]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
  }));

  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const fraction = totalSeconds > 0 ? Math.max(0, Math.min(1, remainingSeconds / totalSeconds)) : 0;
  const strokeDashoffset = circumference * (1 - fraction);
  const strokeColor = urgent
    ? colors.error
    : remainingSeconds <= 20
      ? colors.warning
      : colors.neonLime;

  return (
    <Animated.View style={[styles.wrap, { width: size, height: size }, animStyle]}>
      <Svg width={size} height={size}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={colors.surface2}
          strokeWidth={strokeWidth}
          fill={colors.surface}
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          fill="none"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View style={styles.center}>
        <Text
          allowFontScaling={false}
          style={[
            styles.value,
            { color: strokeColor, fontSize: Math.round(size * 0.31) },
          ]}
        >
          {formatSeconds(remainingSeconds)}
        </Text>
        <Text allowFontScaling={false} style={styles.unit}>
          {unitLabel}
        </Text>
      </View>
    </Animated.View>
  );
}

const makeStyles = (c: PaletteColors) => ({
  wrap: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  center: {
    position: 'absolute' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  value: {
    fontWeight: '900' as const,
    letterSpacing: -0.5,
  },
  unit: {
    color: c.textSecondary,
    fontSize: 10,
    fontWeight: '800' as const,
    letterSpacing: 1.2,
    marginTop: -2,
  },
});
