import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import type { Category } from '@/lib/types';
import { useAppTheme } from '@/theme';

export const ALL_CATEGORIES: Category[] = [
  'kitchen',
  'living_room',
  'bedroom',
  'bathroom',
  'office',
  'cleaning',
  'electronics',
  'accessories',
  'storage',
];

const CATEGORY_ACCENTS: Record<Category, { dark: string; light: string }> = {
  kitchen: { dark: '#F59E56', light: '#D9772B' },
  living_room: { dark: '#4EB8F5', light: '#1E88D8' },
  bedroom: { dark: '#A68CF8', light: '#7A5EE0' },
  bathroom: { dark: '#46C7C7', light: '#1B9A9A' },
  office: { dark: '#6BA2F2', light: '#346FD1' },
  cleaning: { dark: '#5AC98A', light: '#2E9D60' },
  electronics: { dark: '#F2C14E', light: '#C89212' },
  accessories: { dark: '#F07A9B', light: '#D14B73' },
  storage: { dark: '#C99B6B', light: '#9E6E3E' },
};

export function getCategoryAccent(category: Category, colorMode: 'dark' | 'light'): string {
  const pair = CATEGORY_ACCENTS[category] ?? CATEGORY_ACCENTS.kitchen;
  return colorMode === 'dark' ? pair.dark : pair.light;
}

interface CategoryArtworkProps {
  category: Category;
  size?: number;
  showFrame?: boolean;
}

export function CategoryArtwork({ category, size = 44, showFrame = true }: CategoryArtworkProps) {
  const { colors, colorMode } = useAppTheme();
  const accent = getCategoryAccent(category, colorMode);
  const bgFill = colorMode === 'dark' ? `${accent}24` : `${accent}18`;
  const borderCol = colorMode === 'dark' ? `${accent}55` : `${accent}44`;
  const innerSize = showFrame ? Math.round(size * 0.62) : size;
  const strokeWidth = 2.2;

  const renderGlyph = () => {
    switch (category) {
      case 'kitchen':
        // Chef pot / pan with steam
        return (
          <>
            <Path
              d="M9 6.5c0-1.1.8-1.5.8-2.5M14 6.5c0-1.1.8-1.5.8-2.5M19 6.5c0-1.1.8-1.5.8-2.5"
              stroke={accent}
              strokeWidth={1.8}
              strokeLinecap="round"
            />
            <Path
              d="M6 12h16v6a5 5 0 0 1-5 5h-6a5 5 0 0 1-5-5v-6Z"
              fill={bgFill}
              stroke={accent}
              strokeWidth={strokeWidth}
              strokeLinejoin="round"
            />
            <Line x1="4" y1="12" x2="24" y2="12" stroke={accent} strokeWidth={strokeWidth} strokeLinecap="round" />
            <Path d="M11 10a3 3 0 0 1 6 0" stroke={accent} strokeWidth={1.8} strokeLinecap="round" />
          </>
        );
      case 'living_room':
        // Modern sofa silhouette
        return (
          <>
            <Rect
              x="6"
              y="8"
              width="16"
              height="9"
              rx="3"
              fill={bgFill}
              stroke={accent}
              strokeWidth={strokeWidth}
            />
            <Path
              d="M4 13a2 2 0 0 1 2-2h1v6h14v-6h1a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-5Z"
              fill={bgFill}
              stroke={accent}
              strokeWidth={strokeWidth}
              strokeLinejoin="round"
            />
            <Line x1="7" y1="20" x2="7" y2="23" stroke={accent} strokeWidth={strokeWidth} strokeLinecap="round" />
            <Line x1="21" y1="20" x2="21" y2="23" stroke={accent} strokeWidth={strokeWidth} strokeLinecap="round" />
          </>
        );
      case 'bedroom':
        // Bed with pillow & moon accent
        return (
          <>
            <Path
              d="M5 10v11M23 13v8M5 17h18"
              stroke={accent}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
            />
            <Rect
              x="7.5"
              y="12"
              width="5"
              height="3.5"
              rx="1.5"
              fill={accent}
            />
            <Path
              d="M13 13h7a3 3 0 0 1 3 3v1H5v-1a3 3 0 0 1 3-3"
              fill={bgFill}
              stroke={accent}
              strokeWidth={strokeWidth}
              strokeLinejoin="round"
            />
            <Path d="M20 5.5a3 3 0 1 0 3 3 2.2 2.2 0 0 1-3-3Z" fill={accent} />
          </>
        );
      case 'bathroom':
        // Shower head with water droplets
        return (
          <>
            <Path
              d="M7 22V9a5 5 0 0 1 10 0v1"
              stroke={accent}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
            />
            <Path
              d="M13 10h8a1 1 0 0 1 1 1v1.5a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2V11a1 1 0 0 1 1-1Z"
              fill={bgFill}
              stroke={accent}
              strokeWidth={strokeWidth}
            />
            <Line x1="14" y1="18" x2="14" y2="20" stroke={accent} strokeWidth={2} strokeLinecap="round" />
            <Line x1="17" y1="19" x2="17" y2="22" stroke={accent} strokeWidth={2} strokeLinecap="round" />
            <Line x1="20" y1="18" x2="20" y2="20" stroke={accent} strokeWidth={2} strokeLinecap="round" />
          </>
        );
      case 'office':
        // Laptop / desk setup
        return (
          <>
            <Rect
              x="6"
              y="6"
              width="16"
              height="11"
              rx="2"
              fill={bgFill}
              stroke={accent}
              strokeWidth={strokeWidth}
            />
            <Path
              d="M3.5 20.5h21l-1.5-3.5H5l-1.5 3.5Z"
              fill={bgFill}
              stroke={accent}
              strokeWidth={strokeWidth}
              strokeLinejoin="round"
            />
            <Line x1="11" y1="11" x2="17" y2="11" stroke={accent} strokeWidth={1.8} strokeLinecap="round" />
          </>
        );
      case 'cleaning':
        // Sparkle & spray bottle
        return (
          <>
            <Path
              d="M11 9h5l1.5 4v8a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-8L11 9Z"
              fill={bgFill}
              stroke={accent}
              strokeWidth={strokeWidth}
              strokeLinejoin="round"
            />
            <Path d="M12 9V6h5l1 2" stroke={accent} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
            <Path d="M21 6l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2Z" fill={accent} />
          </>
        );
      case 'electronics':
        // Lightning bolt + plug circuit
        return (
          <>
            <Circle
              cx="14"
              cy="14"
              r="9.5"
              fill={bgFill}
              stroke={accent}
              strokeWidth={strokeWidth}
            />
            <Path
              d="M15.2 7.5 10 15h4l-1.2 5.5L18 13h-4l1.2-5.5Z"
              fill={accent}
            />
          </>
        );
      case 'accessories':
        // Glasses / watch style accessory emblem
        return (
          <>
            <Circle cx="9" cy="15" r="4" fill={bgFill} stroke={accent} strokeWidth={strokeWidth} />
            <Circle cx="19" cy="15" r="4" fill={bgFill} stroke={accent} strokeWidth={strokeWidth} />
            <Path d="M13 15h2M5 14l2-5h2M23 14l-2-5h-2" stroke={accent} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
          </>
        );
      case 'storage':
        // Isometric storage box
        return (
          <>
            <Path
              d="M14 4.5 23 9v10l-9 4.5L5 19V9l9-4.5Z"
              fill={bgFill}
              stroke={accent}
              strokeWidth={strokeWidth}
              strokeLinejoin="round"
            />
            <Path
              d="M5 9l9 4.5L23 9M14 13.5v10"
              stroke={accent}
              strokeWidth={strokeWidth}
              strokeLinejoin="round"
            />
            <Line x1="9.5" y1="6.75" x2="18.5" y2="11.25" stroke={accent} strokeWidth={1.8} strokeLinecap="round" />
          </>
        );
    }
  };

  if (!showFrame) {
    return (
      <Svg width={size} height={size} viewBox="0 0 28 28" fill="none">
        {renderGlyph()}
      </Svg>
    );
  }

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.28),
        backgroundColor: colorMode === 'dark' ? colors.surface2 : bgFill,
        borderWidth: 1.5,
        borderColor: borderCol,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Svg width={innerSize} height={innerSize} viewBox="0 0 28 28" fill="none">
        {renderGlyph()}
      </Svg>
    </View>
  );
}
