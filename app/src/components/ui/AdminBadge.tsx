import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { radius, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

interface AdminBadgeProps {
  onPress?: () => void;
  compact?: boolean;
}

export function AdminBadge({ onPress, compact = false }: AdminBadgeProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);

  const content = (
    <View style={[styles.pill, compact && styles.pillCompact]}>
      <Ionicons
        name="shield-checkmark"
        size={compact ? 11 : 12}
        color={colors.neonLime}
      />
      <Text allowFontScaling={false} style={[styles.text, compact && styles.textCompact]}>
        ADMIN
      </Text>
    </View>
  );

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        hitSlop={6}
        style={({ pressed }) => pressed && styles.pressed}
        accessibilityRole="button"
        accessibilityLabel="Admin Panel"
      >
        {content}
      </Pressable>
    );
  }

  return content;
}

const makeStyles = (c: PaletteColors) => ({
  pill: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    backgroundColor: c.primarySoft,
    borderWidth: 1,
    borderColor: c.neonLime,
    borderRadius: radius.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  pillCompact: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    gap: 3,
  },
  text: {
    color: c.neonLime,
    fontSize: 10,
    fontWeight: '900' as const,
    letterSpacing: 0.7,
  },
  textCompact: {
    fontSize: 9,
    letterSpacing: 0.5,
  },
  pressed: {
    opacity: 0.78,
  },
});
