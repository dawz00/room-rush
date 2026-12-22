import React from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { AVATAR_MAP, AVATARS, colors } from '@/theme';

interface AvatarProps {
  avatarKey?: string | null;
  size?: number;
  ringColor?: string;
  presence?: 'online' | 'offline' | 'in_match';
  style?: ViewStyle;
}

export function Avatar({ avatarKey, size = 44, ringColor, presence, style }: AvatarProps) {
  const def = (avatarKey && AVATAR_MAP[avatarKey]) || AVATARS[0];
  const dotSize = Math.max(10, Math.round(size * 0.26));
  const presenceColor =
    presence === 'online'
      ? colors.success
      : presence === 'in_match'
        ? colors.warning
        : colors.textMuted;

  return (
    <View
      style={[
        styles.wrap,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: def.bg,
          borderColor: ringColor ?? 'rgba(255,255,255,0.16)',
          borderWidth: ringColor ? 2.5 : 1.5,
        },
        style,
      ]}
    >
      <Text style={{ fontSize: Math.round(size * 0.54) }}>{def.emoji}</Text>
      {presence ? (
        <View
          style={[
            styles.dot,
            {
              width: dotSize,
              height: dotSize,
              borderRadius: dotSize / 2,
              backgroundColor: presenceColor,
            },
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  dot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    borderWidth: 2,
    borderColor: colors.bg,
  },
});
