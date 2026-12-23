import React from 'react';
import { Image, Text, View, type ImageSourcePropType, type ViewStyle } from 'react-native';
import { AVATAR_MAP, AVATARS, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

const AVATAR_IMAGES: Record<string, ImageSourcePropType> = {
  robot: require('../../../assets/avatars/robot.jpg'),
  ninja: require('../../../assets/avatars/ninja.jpg'),
  astronaut: require('../../../assets/avatars/astronaut.jpg'),
  dragon: require('../../../assets/avatars/dragon.jpg'),
  wizard: require('../../../assets/avatars/wizard.jpg'),
  dino: require('../../../assets/avatars/dino.jpg'),
  ghost: require('../../../assets/avatars/ghost.jpg'),
};

export function is3DAvatar(avatarKey?: string | null): boolean {
  return Boolean(avatarKey && avatarKey in AVATAR_IMAGES);
}

const FRAME_COLORS: Record<string, string> = {
  frame_sky: '#4EB8F5',
  frame_meadow: '#69C974',
  frame_coral: '#F07A82',
  frame_lavender: '#9D8DF5',
  frame_gold: '#EBB73B',
  frame_aurora: '#49C7BA',
  frame_frost: '#94D2F5',
  frame_obsidian: '#E85D68',
};

interface AvatarProps {
  avatarKey?: string | null;
  size?: number;
  ringColor?: string;
  frameCode?: string | null;
  presence?: 'online' | 'offline' | 'in_match';
  style?: ViewStyle;
}

export function Avatar({ avatarKey, size = 44, ringColor, frameCode, presence, style }: AvatarProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const resolvedKey = avatarKey ? avatarKey.replace(/^avatar_/, '') : '';
  const def = (resolvedKey && AVATAR_MAP[resolvedKey]) || AVATARS[0];
  const avatarImage = resolvedKey ? AVATAR_IMAGES[resolvedKey] : undefined;
  const dotSize = Math.max(10, Math.round(size * 0.26));
  const presenceColor =
    presence === 'online'
      ? colors.success
      : presence === 'in_match'
        ? colors.warning
        : colors.textMuted;
  const frameColor = frameCode ? FRAME_COLORS[frameCode] : undefined;
  const activeRing = frameColor ?? ringColor;
  const borderWidth = frameColor ? 3 : activeRing ? 2.5 : 1.5;
  const innerSize = Math.max(12, size - borderWidth * 2);

  return (
    <View
      style={[
        styles.wrap,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: def.bg,
          borderColor: activeRing ?? colors.surfaceBorder,
          borderWidth,
        },
        frameColor
          ? {
              shadowColor: frameColor,
              shadowOpacity: 0.55,
              shadowRadius: 8,
              shadowOffset: { width: 0, height: 0 },
              elevation: 4,
            }
          : null,
        style,
      ]}
    >
      {avatarImage ? (
        <Image
          source={avatarImage}
          style={{
            width: innerSize,
            height: innerSize,
            borderRadius: innerSize / 2,
          }}
          resizeMode="cover"
        />
      ) : (
        <Text style={{ fontSize: Math.round(size * 0.54) }}>{def.emoji}</Text>
      )}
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

const makeStyles = (c: PaletteColors) => ({
  wrap: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    position: 'relative' as const,
  },
  dot: {
    position: 'absolute' as const,
    right: -1,
    bottom: -1,
    borderWidth: 2,
    borderColor: c.bg,
  },
});
