import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useId, useState } from 'react';
import { Image, Text, View, type ImageSourcePropType, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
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

export interface PetMeta {
  code: string;
  emoji: string;
  defaultTint: string;
  nameEn: string;
  nameRu: string;
}

export const PET_MAP: Record<string, PetMeta> = {
  pet_shiba: { code: 'pet_shiba', emoji: '🐕', defaultTint: '#EBB73B', nameEn: 'Mini Shiba', nameRu: 'Мини-сиба' },
  pet_cat: { code: 'pet_cat', emoji: '🐈', defaultTint: '#F07A82', nameEn: 'Pocket Cat', nameRu: 'Карманный кот' },
  pet_duck: { code: 'pet_duck', emoji: '🐥', defaultTint: '#E8C547', nameEn: 'Sunny Duck', nameRu: 'Солнечный утёнок' },
  pet_penguin: { code: 'pet_penguin', emoji: '🐧', defaultTint: '#4EB8F5', nameEn: 'Ice Penguin', nameRu: 'Пингвинёнок' },
  pet_fox: { code: 'pet_fox', emoji: '🦊', defaultTint: '#F59E56', nameEn: 'Tiny Fox', nameRu: 'Лисёнок' },
  pet_turtle: { code: 'pet_turtle', emoji: '🐢', defaultTint: '#69C974', nameEn: 'Zen Turtle', nameRu: 'Черепашка' },
  pet_slime: { code: 'pet_slime', emoji: '🫧', defaultTint: '#49C7BA', nameEn: 'Bubbly Slime', nameRu: 'Слаймик' },
  pet_star: { code: 'pet_star', emoji: '⭐', defaultTint: '#F4D35E', nameEn: 'Glow Star', nameRu: 'Звёздочка' },
  pet_blob: { code: 'pet_blob', emoji: '👾', defaultTint: '#9D8DF5', nameEn: 'Pixel Gremlin', nameRu: 'Пиксель-монстр' },
  pet_koi: { code: 'pet_koi', emoji: '🐟', defaultTint: '#FF8C61', nameEn: 'Lucky Koi', nameRu: 'Карп удачи' },
  pet_phoenix: { code: 'pet_phoenix', emoji: '🔥', defaultTint: '#E85D68', nameEn: 'Ember Chick', nameRu: 'Птенец феникса' },
  pet_dragon: { code: 'pet_dragon', emoji: '🐲', defaultTint: '#D49A1A', nameEn: 'Mini Dragon', nameRu: 'Мини-дракончик' },
};

export const PET_TINT_PRESETS: readonly { id: string; color: string; labelEn: string; labelRu: string }[] = [
  { id: 'sky', color: '#4EB8F5', labelEn: 'Sky', labelRu: 'Небо' },
  { id: 'gold', color: '#EBB73B', labelEn: 'Gold', labelRu: 'Золото' },
  { id: 'coral', color: '#F07A82', labelEn: 'Coral', labelRu: 'Коралл' },
  { id: 'meadow', color: '#69C974', labelEn: 'Meadow', labelRu: 'Луг' },
  { id: 'lavender', color: '#9D8DF5', labelEn: 'Lavender', labelRu: 'Лаванда' },
  { id: 'mint', color: '#49C7BA', labelEn: 'Mint', labelRu: 'Мята' },
  { id: 'sunset', color: '#F59E56', labelEn: 'Sunset', labelRu: 'Закат' },
  { id: 'ember', color: '#E85D68', labelEn: 'Ember', labelRu: 'Уголь' },
];

export interface HatMeta {
  code: string;
  emoji: string;
  nameEn: string;
  nameRu: string;
  /** 'top' sits on the crown of the avatar; 'face' sits slightly lower (e.g. shades/headset). */
  placement?: 'top' | 'face' | 'side';
  tiltDeg?: number;
}

export const HAT_MAP: Record<string, HatMeta> = {
  hat_cap: { code: 'hat_cap', emoji: '🧢', nameEn: 'Blue Cap', nameRu: 'Кепка', placement: 'top', tiltDeg: -10 },
  hat_bow: { code: 'hat_bow', emoji: '🎀', nameEn: 'Cute Bow', nameRu: 'Бантик', placement: 'side', tiltDeg: 14 },
  hat_leaf: { code: 'hat_leaf', emoji: '🌱', nameEn: 'Sprout', nameRu: 'Росточек', placement: 'top', tiltDeg: 4 },
  hat_flower: { code: 'hat_flower', emoji: '🌸', nameEn: 'Blossom', nameRu: 'Цветочек', placement: 'side', tiltDeg: 10 },
  hat_sunglasses: { code: 'hat_sunglasses', emoji: '🕶️', nameEn: 'Shades', nameRu: 'Очки', placement: 'face', tiltDeg: 0 },
  hat_party: { code: 'hat_party', emoji: '🥳', nameEn: 'Party Cone', nameRu: 'Колпак', placement: 'top', tiltDeg: 8 },
  hat_beanie: { code: 'hat_beanie', emoji: '🧶', nameEn: 'Cozy Beanie', nameRu: 'Шапочка', placement: 'top', tiltDeg: -6 },
  hat_headband: { code: 'hat_headband', emoji: '🎧', nameEn: 'Pro Headset', nameRu: 'Наушники', placement: 'top', tiltDeg: 0 },
  hat_beret: { code: 'hat_beret', emoji: '🎨', nameEn: 'Artist Beret', nameRu: 'Берет', placement: 'side', tiltDeg: -12 },
  hat_pirate: { code: 'hat_pirate', emoji: '⚓', nameEn: 'Captain Crest', nameRu: 'Знак капитана', placement: 'top', tiltDeg: -8 },
  hat_tophat: { code: 'hat_tophat', emoji: '🎩', nameEn: 'Top Hat', nameRu: 'Цилиндр', placement: 'top', tiltDeg: 6 },
  hat_wizard: { code: 'hat_wizard', emoji: '🌙', nameEn: 'Moon Charm', nameRu: 'Лунный знак', placement: 'top', tiltDeg: -4 },
  hat_halo: { code: 'hat_halo', emoji: '😇', nameEn: 'Golden Halo', nameRu: 'Нимб', placement: 'top', tiltDeg: 0 },
  hat_crown: { code: 'hat_crown', emoji: '👑', nameEn: 'Royal Crown', nameRu: 'Корона', placement: 'top', tiltDeg: -5 },
};

export interface HandMeta {
  code: string;
  emoji: string;
  accent: string;
  nameEn: string;
  nameRu: string;
}

export const HAND_MAP: Record<string, HandMeta> = {
  hand_spoon: { code: 'hand_spoon', emoji: '🥄', accent: '#9AB0CA', nameEn: 'Battle Spoon', nameRu: 'Боевая ложка' },
  hand_plunger: { code: 'hand_plunger', emoji: '🪠', accent: '#E07A5F', nameEn: 'Justice Plunger', nameRu: 'Вантуз правосудия' },
  hand_broom: { code: 'hand_broom', emoji: '🧹', accent: '#D49A1A', nameEn: 'Speed Broom', nameRu: 'Метла скорости' },
  hand_flashlight: { code: 'hand_flashlight', emoji: '🔦', accent: '#F4D35E', nameEn: 'Room Torch', nameRu: 'Фонарик' },
  hand_pan: { code: 'hand_pan', emoji: '🍳', accent: '#5E728A', nameEn: 'Golden Pan', nameRu: 'Сковорода' },
  hand_magnifier: { code: 'hand_magnifier', emoji: '🔎', accent: '#4EB8F5', nameEn: 'Spy Glass', nameRu: 'Лупа сыщика' },
  hand_shield: { code: 'hand_shield', emoji: '🛡️', accent: '#639BF5', nameEn: 'Rival Shield', nameRu: 'Щит' },
  hand_sword: { code: 'hand_sword', emoji: '⚔️', accent: '#49C7BA', nameEn: 'Rush Blade', nameRu: 'Меч раша' },
  hand_wand: { code: 'hand_wand', emoji: '🪄', accent: '#9D8DF5', nameEn: 'Magic Wand', nameRu: 'Палочка' },
  hand_trident: { code: 'hand_trident', emoji: '🔱', accent: '#46C792', nameEn: 'Sea Trident', nameRu: 'Трезубец' },
  hand_trophy: { code: 'hand_trophy', emoji: '🏆', accent: '#EBB73B', nameEn: 'Rush Cup', nameRu: 'Кубок' },
  hand_lightning: { code: 'hand_lightning', emoji: '⚡', accent: '#FFD166', nameEn: 'Bolt Staff', nameRu: 'Жезл молнии' },
};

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

interface FrameMeta {
  color: string;
  secondary?: string;
  style?: 'solid' | 'double' | 'dashed';
  crown?: boolean;
}

const FRAME_META: Record<string, FrameMeta> = {
  frame_sky: { color: '#4EB8F5' },
  frame_meadow: { color: '#69C974' },
  frame_coral: { color: '#F07A82' },
  frame_lavender: { color: '#9D8DF5' },
  frame_honey: { color: '#F2C14E' },
  frame_gold: { color: '#EBB73B', secondary: '#FFE082', style: 'double' },
  frame_spark: { color: '#FFD166', style: 'dashed' },
  frame_solar: { color: '#F5B700', secondary: '#F07A82', style: 'double' },
  frame_starlight: { color: '#F4D35E', secondary: '#4EB8F5', style: 'double' },
  frame_crown: { color: '#FFC83D', secondary: '#FFF1A8', style: 'double', crown: true },
  frame_aurora: { color: '#49C7BA', secondary: '#4EB8F5', style: 'dashed' },
  frame_frost: { color: '#94D2F5', secondary: '#E6F4FF', style: 'double' },
  frame_obsidian: { color: '#E85D68', secondary: '#F5B700', style: 'double' },
};

function buildPolygonPoints(shape: 'hex' | 'diamond', canvasSize: number, radius: number): string {
  const cx = canvasSize / 2;
  const cy = canvasSize / 2;
  const r = Math.max(2, radius);
  if (shape === 'diamond') {
    return [
      `${cx.toFixed(2)},${(cy - r).toFixed(2)}`,
      `${(cx + r).toFixed(2)},${cy.toFixed(2)}`,
      `${cx.toFixed(2)},${(cy + r).toFixed(2)}`,
      `${(cx - r).toFixed(2)},${cy.toFixed(2)}`,
    ].join(' ');
  }
  const pts: string[] = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = ((i * 60 - 90) * Math.PI) / 180;
    pts.push(`${(cx + r * Math.cos(angle)).toFixed(2)},${(cy + r * Math.sin(angle)).toFixed(2)}`);
  }
  return pts.join(' ');
}

function PetCompanionBadge({
  pet,
  tint,
  avatarSize,
  bgColor,
}: {
  pet: PetMeta;
  tint: string;
  avatarSize: number;
  bgColor: string;
}) {
  const shouldFloat = avatarSize >= 52;
  const petBadgeSize = Math.max(18, Math.round(avatarSize * 0.42));
  const emojiSize = Math.max(11, Math.round(petBadgeSize * 0.62));
  const offset = -Math.round(petBadgeSize * 0.24);
  const floatY = useSharedValue(0);

  useEffect(() => {
    if (!shouldFloat) {
      floatY.value = 0;
      return;
    }
    floatY.value = withRepeat(
      withSequence(
        withTiming(-2.5, { duration: 1100, easing: Easing.inOut(Easing.ease) }),
        withTiming(1.5, { duration: 1100, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );
  }, [shouldFloat, floatY]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: floatY.value }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          right: offset,
          bottom: offset,
          width: petBadgeSize,
          height: petBadgeSize,
          borderRadius: petBadgeSize / 2,
          backgroundColor: bgColor,
          borderWidth: 2,
          borderColor: tint,
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 4,
          shadowColor: tint,
          shadowOpacity: 0.45,
          shadowRadius: 4,
          shadowOffset: { width: 0, height: 1 },
          elevation: 3,
        },
        animStyle,
      ]}
    >
      <View
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          borderRadius: petBadgeSize / 2,
          backgroundColor: `${tint}28`,
        }}
      />
      <Text allowFontScaling={false} style={{ fontSize: emojiSize, lineHeight: emojiSize + 2 }}>
        {pet.emoji}
      </Text>
    </Animated.View>
  );
}

function HandItemBadge({
  hand,
  avatarSize,
  bgColor,
}: {
  hand: HandMeta;
  avatarSize: number;
  bgColor: string;
}) {
  const shouldSway = avatarSize >= 52;
  const badgeSize = Math.max(18, Math.round(avatarSize * 0.40));
  const emojiSize = Math.max(11, Math.round(badgeSize * 0.62));
  const offset = -Math.round(badgeSize * 0.28);
  const rot = useSharedValue(-8);

  useEffect(() => {
    if (!shouldSway) {
      rot.value = -8;
      return;
    }
    rot.value = withRepeat(
      withSequence(
        withTiming(10, { duration: 1300, easing: Easing.inOut(Easing.ease) }),
        withTiming(-12, { duration: 1300, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );
  }, [shouldSway, rot]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rot.value}deg` }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          left: offset,
          bottom: offset,
          width: badgeSize,
          height: badgeSize,
          borderRadius: badgeSize / 2,
          backgroundColor: bgColor,
          borderWidth: 2,
          borderColor: hand.accent,
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 4,
          shadowColor: hand.accent,
          shadowOpacity: 0.45,
          shadowRadius: 4,
          shadowOffset: { width: 0, height: 1 },
          elevation: 3,
        },
        animStyle,
      ]}
    >
      <View
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          borderRadius: badgeSize / 2,
          backgroundColor: `${hand.accent}26`,
        }}
      />
      <Text allowFontScaling={false} style={{ fontSize: emojiSize, lineHeight: emojiSize + 2 }}>
        {hand.emoji}
      </Text>
    </Animated.View>
  );
}

interface AvatarProps {
  avatarKey?: string | null;
  size?: number;
  ringColor?: string;
  frameCode?: string | null;
  petCode?: string | null;
  petTint?: string | null;
  hatCode?: string | null;
  handCode?: string | null;
  shape?: AvatarShape;
  bgOverride?: string | null;
  presence?: 'online' | 'offline' | 'in_match';
  style?: ViewStyle;
}

export const Avatar = React.memo(function Avatar({
  avatarKey,
  size = 44,
  ringColor,
  frameCode,
  petCode,
  petTint,
  hatCode,
  handCode,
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
  const pet = petCode ? PET_MAP[petCode] : undefined;
  const hat = hatCode ? HAT_MAP[hatCode] : undefined;
  const hand = handCode ? HAND_MAP[handCode] : undefined;
  const resolvedPetTint = petTint || pet?.defaultTint || colors.electricBlue;

  const dotSize = Math.max(10, Math.round(size * 0.26));
  const presenceColor =
    presence === 'online'
      ? colors.success
      : presence === 'in_match'
        ? colors.warning
        : colors.textMuted;
  const frameMeta = frameCode ? FRAME_META[frameCode] : undefined;
  const frameColor = frameMeta?.color;
  const activeRing = frameColor ?? ringColor;
  const borderWidth = frameColor ? 3 : activeRing ? 2.5 : 1.5;
  const borderColor = activeRing ?? colors.surfaceBorder;
  const resolvedBg = bgOverride ?? def.bg;
  const innerSize = Math.max(12, size - borderWidth * 2);

  const glowStyle = frameColor
    ? {
        shadowColor: frameColor,
        shadowOpacity: 0.52,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 0 },
        elevation: 4,
      }
    : null;

  const renderCrown = () => {
    if (hat) {
      const placement = hat.placement ?? 'top';
      const fontSize =
        placement === 'face'
          ? Math.max(15, Math.round(size * 0.44))
          : Math.max(15, Math.round(size * 0.42));
      const tilt = hat.tiltDeg ? `${hat.tiltDeg}deg` : '0deg';
      const posStyle =
        placement === 'face'
          ? { top: Math.round(size * 0.20), alignSelf: 'center' as const }
          : placement === 'side'
            ? { top: -Math.round(size * 0.14), left: -Math.round(size * 0.06) }
            : { top: -Math.round(size * 0.28), alignSelf: 'center' as const };
      return (
        <Text
          pointerEvents="none"
          allowFontScaling={false}
          style={[
            {
              position: 'absolute',
              fontSize,
              zIndex: 6,
              transform: [{ rotate: tilt }],
            },
            posStyle,
          ]}
        >
          {hat.emoji}
        </Text>
      );
    }
    return frameMeta?.crown ? (
      <Text
        pointerEvents="none"
        allowFontScaling={false}
        style={{
          position: 'absolute',
          top: -Math.round(size * 0.24),
          alignSelf: 'center',
          fontSize: Math.max(14, Math.round(size * 0.34)),
          zIndex: 6,
        }}
      >
        👑
      </Text>
    ) : null;
  };

  const renderPresence = () =>
    presence ? (
      <View
        style={[
          styles.dot,
          {
            width: dotSize,
            height: dotSize,
            borderRadius: dotSize / 2,
            backgroundColor: presenceColor,
            top: pet ? -1 : undefined,
            bottom: pet ? undefined : -1,
            right: -1,
          },
        ]}
      />
    ) : null;

  if (shape === 'hex' || shape === 'diamond') {
    const haloPad = frameColor ? 5 : 0;
    const svgSize = size + haloPad * 2;
    const baseRadius = size / 2 - borderWidth / 2;
    const innerRadius = Math.max(4, size / 2 - borderWidth + 0.5);
    const outerPoints = buildPolygonPoints(shape, svgSize, baseRadius);
    const innerPoints = buildPolygonPoints(shape, svgSize, innerRadius);
    const haloPoints = buildPolygonPoints(shape, svgSize, baseRadius + 2);
    const emojiScale = shape === 'diamond' ? 0.38 : 0.46;

    return (
      <View
        style={[
          styles.wrap,
          { width: size, height: size },
          style,
        ]}
      >
        <Svg
          width={svgSize}
          height={svgSize}
          style={haloPad ? { position: 'absolute', top: -haloPad, left: -haloPad } : undefined}
        >
          <Defs>
            <ClipPath id={clipId}>
              <Polygon points={innerPoints} />
            </ClipPath>
          </Defs>

          {frameColor ? (
            <Polygon
              points={haloPoints}
              fill="none"
              stroke={frameMeta?.secondary ?? frameColor}
              strokeOpacity={0.34}
              strokeWidth={borderWidth + 4}
              strokeLinejoin="round"
            />
          ) : null}

          <Polygon points={innerPoints} fill={resolvedBg} />

          {avatarImage ? (
            <SvgImage
              href={avatarImage}
              x={haloPad}
              y={haloPad}
              width={size}
              height={size}
              preserveAspectRatio="xMidYMid slice"
              clipPath={`url(#${clipId})`}
            />
          ) : null}

          <Polygon
            points={outerPoints}
            fill="none"
            stroke={borderColor}
            strokeWidth={borderWidth}
            strokeLinejoin="round"
            strokeDasharray={frameMeta?.style === 'dashed' ? '7,4' : undefined}
          />
          {frameMeta?.style === 'double' && frameMeta.secondary ? (
            <Polygon
              points={innerPoints}
              fill="none"
              stroke={frameMeta.secondary}
              strokeWidth={1.5}
              strokeLinejoin="round"
            />
          ) : null}
        </Svg>
        {!avatarImage ? (
          <View style={styles.emojiOverlay} pointerEvents="none">
            <Text style={{ fontSize: Math.round(size * emojiScale) }}>{def.emoji}</Text>
          </View>
        ) : null}
        {renderCrown()}
        {renderPresence()}
        {pet ? (
          <PetCompanionBadge
            pet={pet}
            tint={resolvedPetTint}
            avatarSize={size}
            bgColor={colors.surface}
          />
        ) : null}
        {hand ? (
          <HandItemBadge
            hand={hand}
            avatarSize={size}
            bgColor={colors.surface}
          />
        ) : null}
      </View>
    );
  }

  const outerRadius = shape === 'squircle' ? Math.round(size * 0.28) : size / 2;
  const innerRadius =
    shape === 'squircle' ? Math.max(4, outerRadius - borderWidth) : innerSize / 2;
  const isDashed = frameMeta?.style === 'dashed';
  const isDouble = frameMeta?.style === 'double' && Boolean(frameMeta.secondary);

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
          borderStyle: isDashed ? 'dashed' : 'solid',
        },
        glowStyle,
        style,
      ]}
    >
      {isDouble ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: -5,
            right: -5,
            bottom: -5,
            left: -5,
            borderRadius: outerRadius + 5,
            borderWidth: 2,
            borderColor: frameMeta?.secondary,
            opacity: 0.9,
          }}
        />
      ) : null}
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
      {renderCrown()}
      {renderPresence()}
      {pet ? (
        <PetCompanionBadge
          pet={pet}
          tint={resolvedPetTint}
          avatarSize={size}
          bgColor={colors.surface}
        />
      ) : null}
      {hand ? (
        <HandItemBadge
          hand={hand}
          avatarSize={size}
          bgColor={colors.surface}
        />
      ) : null}
    </View>
  );
});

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
    borderWidth: 2,
    borderColor: c.bg,
    zIndex: 5,
  },
});
