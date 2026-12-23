import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useId, useState } from 'react';
import { Image, Text, View, type ImageSourcePropType, type ViewStyle } from 'react-native';
import Svg, { ClipPath, Defs, Image as SvgImage, Polygon } from 'react-native-svg';
import { AVATAR_MAP, AVATARS, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

export type AvatarShape = 'circle' | 'squircle' | 'hex' | 'diamond';

export interface AvatarStylePrefs {
  shape: AvatarShape;
  bgColor: string | null;
}

export const AVATAR_STYLE_STORAGE_KEY = 'roomrush:avatar_style_v1';

export const AVATAR_SHAPES: readonly { id: AvatarShape; labelEn: string; labelRu: string }[] = [
  { id: 'circle', labelEn: 'Circle', labelRu: 'Круг' },
  { id: 'squircle', labelEn: 'Squircle', labelRu: 'Сквиркл' },
  { id: 'hex', labelEn: 'Hex', labelRu: 'Гекс' },
  { id: 'diamond', labelEn: 'Diamond', labelRu: 'Ромб' },
];

export const AVATAR_BG_PRESETS: readonly { id: string; labelEn: string; labelRu: string; color: string }[] = [
  { id: 'sky', labelEn: 'Sky', labelRu: 'Небо', color: '#4EB8F5' },
  { id: 'coral', labelEn: 'Coral', labelRu: 'Коралл', color: '#F07A82' },
  { id: 'meadow', labelEn: 'Meadow', labelRu: 'Луг', color: '#69C974' },
  { id: 'lavender', labelEn: 'Lavender', labelRu: 'Лаванда', color: '#9D8DF5' },
  { id: 'sunset', labelEn: 'Sunset', labelRu: 'Закат', color: '#F59E56' },
  { id: 'slate', labelEn: 'Slate', labelRu: 'Сланец', color: '#5E728A' },
  { id: 'mint', labelEn: 'Mint', labelRu: 'Мята', color: '#49C7BA' },
  { id: 'honey', labelEn: 'Honey', labelRu: 'Мёд', color: '#EBB73B' },
];

const DEFAULT_AVATAR_STYLE: AvatarStylePrefs = {
  shape: 'circle',
  bgColor: null,
};

let cachedAvatarStyle: AvatarStylePrefs = DEFAULT_AVATAR_STYLE;
let hydratedAvatarStyle = false;
const avatarStyleListeners = new Set<(prefs: AvatarStylePrefs) => void>();

function isValidAvatarShape(val: unknown): val is AvatarShape {
  return val === 'circle' || val === 'squircle' || val === 'hex' || val === 'diamond';
}

function notifyAvatarStyleListeners(next: AvatarStylePrefs) {
  cachedAvatarStyle = next;
  avatarStyleListeners.forEach((listener) => listener(next));
}

async function hydrateAvatarStyleOnce(): Promise<void> {
  if (hydratedAvatarStyle) return;
  hydratedAvatarStyle = true;
  try {
    const raw = await AsyncStorage.getItem(AVATAR_STYLE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<AvatarStylePrefs>;
    const shape = isValidAvatarShape(parsed.shape) ? parsed.shape : 'circle';
    const bgColor = typeof parsed.bgColor === 'string' && parsed.bgColor.trim() ? parsed.bgColor : null;
    notifyAvatarStyleListeners({ shape, bgColor });
  } catch {
    // ignore storage errors
  }
}

export async function saveAvatarStyle(partial: Partial<AvatarStylePrefs>): Promise<AvatarStylePrefs> {
  const next: AvatarStylePrefs = {
    shape: partial.shape !== undefined ? partial.shape : cachedAvatarStyle.shape,
    bgColor: partial.bgColor !== undefined ? partial.bgColor : cachedAvatarStyle.bgColor,
  };
  notifyAvatarStyleListeners(next);
  try {
    await AsyncStorage.setItem(AVATAR_STYLE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function useAvatarStyle() {
  const [stylePrefs, setStylePrefs] = useState<AvatarStylePrefs>(cachedAvatarStyle);

  useEffect(() => {
    const listener = (next: AvatarStylePrefs) => setStylePrefs(next);
    avatarStyleListeners.add(listener);
    if (!hydratedAvatarStyle) {
      void hydrateAvatarStyleOnce();
    } else {
      listener(cachedAvatarStyle);
    }
    return () => {
      avatarStyleListeners.delete(listener);
    };
  }, []);

  const setShape = useCallback((shape: AvatarShape) => {
    void saveAvatarStyle({ shape });
  }, []);

  const setBgColor = useCallback((bgColor: string | null) => {
    void saveAvatarStyle({ bgColor });
  }, []);

  return {
    shape: stylePrefs.shape,
    bgColor: stylePrefs.bgColor,
    setShape,
    setBgColor,
  };
}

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

function buildPolygonPoints(shape: 'hex' | 'diamond', size: number, pad: number): string {
  const cx = size / 2;
  const cy = size / 2;
  const r = Math.max(2, size / 2 - pad);
  if (shape === 'diamond') {
    return [
      `${cx},${cy - r}`,
      `${cx + r},${cy}`,
      `${cx},${cy + r}`,
      `${cx - r},${cy}`,
    ].join(' ');
  }
  const pts: string[] = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = ((i * 60 - 90) * Math.PI) / 180;
    pts.push(`${(cx + r * Math.cos(angle)).toFixed(2)},${(cy + r * Math.sin(angle)).toFixed(2)}`);
  }
  return pts.join(' ');
}

interface AvatarProps {
  avatarKey?: string | null;
  size?: number;
  ringColor?: string;
  frameCode?: string | null;
  shape?: AvatarShape;
  bgOverride?: string | null;
  presence?: 'online' | 'offline' | 'in_match';
  style?: ViewStyle;
}

export function Avatar({
  avatarKey,
  size = 44,
  ringColor,
  frameCode,
  shape = 'circle',
  bgOverride,
  presence,
  style,
}: AvatarProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const rawClipId = useId();
  const clipId = `av-clip-${rawClipId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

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
  const borderColor = activeRing ?? colors.surfaceBorder;
  const resolvedBg = bgOverride ?? def.bg;
  const innerSize = Math.max(12, size - borderWidth * 2);

  const glowStyle = frameColor
    ? {
        shadowColor: frameColor,
        shadowOpacity: 0.55,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 0 },
        elevation: 4,
      }
    : null;

  if (shape === 'hex' || shape === 'diamond') {
    const outerPoints = buildPolygonPoints(shape, size, borderWidth / 2);
    const innerPoints = buildPolygonPoints(shape, size, borderWidth);
    const emojiScale = shape === 'diamond' ? 0.42 : 0.48;

    return (
      <View
        style={[
          styles.wrap,
          { width: size, height: size },
          glowStyle,
          style,
        ]}
      >
        <Svg width={size} height={size}>
          <Defs>
            <ClipPath id={clipId}>
              <Polygon points={innerPoints} />
            </ClipPath>
          </Defs>
          <Polygon
            points={outerPoints}
            fill={resolvedBg}
            stroke={borderColor}
            strokeWidth={borderWidth}
            strokeLinejoin="round"
          />
          {avatarImage ? (
            <SvgImage
              href={avatarImage}
              x={0}
              y={0}
              width={size}
              height={size}
              preserveAspectRatio="xMidYMid slice"
              clipPath={`url(#${clipId})`}
            />
          ) : null}
        </Svg>
        {!avatarImage ? (
          <View style={styles.emojiOverlay} pointerEvents="none">
            <Text style={{ fontSize: Math.round(size * emojiScale) }}>{def.emoji}</Text>
          </View>
        ) : null}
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

  const outerRadius = shape === 'squircle' ? Math.round(size * 0.28) : size / 2;
  const innerRadius =
    shape === 'squircle' ? Math.max(4, outerRadius - borderWidth) : innerSize / 2;

  return (
    <View
      style={[
        styles.wrap,
        {
          width: size,
          height: size,
          borderRadius: outerRadius,
          backgroundColor: resolvedBg,
          borderColor,
          borderWidth,
        },
        glowStyle,
        style,
      ]}
    >
      {avatarImage ? (
        <Image
          source={avatarImage}
          style={{
            width: innerSize,
            height: innerSize,
            borderRadius: innerRadius,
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
  emojiOverlay: {
    position: 'absolute' as const,
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  dot: {
    position: 'absolute' as const,
    right: -1,
    bottom: -1,
    borderWidth: 2,
    borderColor: c.bg,
  },
});
