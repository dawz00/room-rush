import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Polygon } from 'react-native-svg';
import type { RankTier } from '@/lib/types';
import { divisionColors, radius, spacing } from '@/theme';

interface RankBadgeProps {
  tier: RankTier;
  rating?: number;
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
  label?: string;
}

function EmblemShape({ tier, color, size }: { tier: RankTier; color: string; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      {tier === 'rookie' && (
        <Circle cx={16} cy={16} r={11} fill={color} fillOpacity={0.28} stroke={color} strokeWidth={2.5} />
      )}
      {tier === 'bronze' && (
        <Polygon points="16,3 28,16 16,29 4,16" fill={color} fillOpacity={0.28} stroke={color} strokeWidth={2.5} />
      )}
      {tier === 'silver' && (
        <Polygon points="16,3 28,10 28,22 16,29 4,22 4,10" fill={color} fillOpacity={0.28} stroke={color} strokeWidth={2.5} />
      )}
      {tier === 'gold' && (
        <Polygon points="16,2 28,7 25,22 16,30 7,22 4,7" fill={color} fillOpacity={0.32} stroke={color} strokeWidth={2.5} />
      )}
      {tier === 'platinum' && (
        <>
          <Polygon points="16,2 29,11 24,28 8,28 3,11" fill={color} fillOpacity={0.3} stroke={color} strokeWidth={2.5} />
          <Polygon points="16,8 22,15 16,23 10,15" fill={color} />
        </>
      )}
      {tier === 'diamond' && (
        <>
          <Polygon points="16,2 30,12 16,30 2,12" fill={color} fillOpacity={0.32} stroke={color} strokeWidth={2.5} />
          <Polygon points="16,8 23,13 16,22 9,13" fill={color} />
        </>
      )}
      {tier === 'master' && (
        <>
          <Polygon
            points="16,2 20,11 30,11 22,18 25,29 16,23 7,29 10,18 2,11 12,11"
            fill={color}
            fillOpacity={0.35}
            stroke={color}
            strokeWidth={2}
          />
          <Circle cx={16} cy={16} r={4} fill={color} />
        </>
      )}
    </Svg>
  );
}

export function RankBadge({ tier, rating, size = 'md', showLabel = true, label }: RankBadgeProps) {
  const color = divisionColors[tier] ?? divisionColors.rookie;
  const iconSize = size === 'lg' ? 28 : size === 'sm' ? 16 : 20;
  const text = label ?? tier.toUpperCase();

  return (
    <View
      style={[
        styles.pill,
        {
          borderColor: color,
          backgroundColor: `${color}22`,
          paddingVertical: size === 'sm' ? 2 : 4,
          paddingHorizontal: size === 'sm' ? 7 : 10,
        },
      ]}
    >
      <EmblemShape tier={tier} color={color} size={iconSize} />
      {showLabel ? (
        <Text
          allowFontScaling
          style={[
            styles.label,
            { color, fontSize: size === 'lg' ? 13 : size === 'sm' ? 10 : 11 },
          ]}
        >
          {text}
          {rating !== undefined ? ` · ${rating}` : ''}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderRadius: radius.full,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  label: {
    fontWeight: '900',
    letterSpacing: 0.6,
  },
});
