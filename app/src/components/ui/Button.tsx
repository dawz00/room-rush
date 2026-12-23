import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  Text,
  View,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { triggerHaptic } from '@/lib/feedback';
import { radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'blue';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'xl';

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  leftIcon?: React.ReactNode;
  subtitle?: string;
  style?: ViewStyle;
  textStyle?: TextStyle;
  haptic?: boolean;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  disabled = false,
  loading = false,
  leftIcon,
  subtitle,
  style,
  textStyle,
  haptic = true,
}: ButtonProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const scale = useSharedValue(1);
  const isDisabled = disabled || loading;

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = () => {
    if (!isDisabled) {
      scale.set(withSpring(0.96, { damping: 16, stiffness: 320 }));
    }
  };

  const handlePressOut = () => {
    scale.set(withSpring(1, { damping: 16, stiffness: 320 }));
  };

  const handlePress = () => {
    if (isDisabled) return;
    if (haptic) triggerHaptic(variant === 'primary' ? 'medium' : 'light');
    onPress();
  };

  const variantStyle = styles[`variant_${variant}`];
  const labelStyle = styles[`label_${variant}`];
  const sizeStyle = styles[`size_${size}`];
  const textSizeStyle = styles[`textSize_${size}`];
  const spinnerColor =
    variant === 'primary' ? colors.inkOnLime : variant === 'blue' ? colors.pureWhite : colors.textPrimary;

  return (
    <AnimatedPressable
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={[
        styles.base,
        variantStyle,
        sizeStyle,
        isDisabled && styles.disabled,
        animatedStyle,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={spinnerColor} size="small" />
      ) : (
        <View style={styles.content}>
          {leftIcon}
          <View style={styles.textWrap}>
            <Text
              allowFontScaling
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              style={[styles.labelBase, labelStyle, textSizeStyle, textStyle]}
            >
              {title}
            </Text>
            {subtitle ? (
              <Text
                allowFontScaling
                numberOfLines={1}
                style={[
                  styles.subtitle,
                  variant === 'primary' && styles.subtitleOnLime,
                ]}
              >
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>
      )}
    </AnimatedPressable>
  );
}

const makeStyles = (c: PaletteColors) => ({
  base: {
    borderRadius: radius.lg,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    flexDirection: 'row' as const,
    borderWidth: 1,
    borderColor: 'transparent',
    overflow: 'hidden' as const,
  },
  content: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: spacing.sm,
    flexShrink: 1,
    maxWidth: '100%' as const,
  },
  textWrap: {
    alignItems: 'center' as const,
    flexShrink: 1,
  },
  disabled: {
    opacity: 0.45,
  },
  variant_primary: {
    backgroundColor: c.neonLime,
    borderColor: c.neonLimeDark,
    borderBottomWidth: 4,
    borderBottomColor: c.neonLimeDark,
  },
  variant_blue: {
    backgroundColor: c.electricBlue,
    borderColor: c.electricBlue,
  },
  variant_secondary: {
    backgroundColor: c.surface2,
    borderColor: c.surfaceBorder,
  },
  variant_ghost: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
  },
  variant_danger: {
    backgroundColor: 'rgba(239, 112, 118, 0.16)',
    borderColor: c.error,
  },
  size_sm: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    minHeight: 36,
    borderRadius: radius.md,
  },
  size_md: {
    paddingVertical: 12,
    paddingHorizontal: 18,
    minHeight: 48,
  },
  size_lg: {
    paddingVertical: 15,
    paddingHorizontal: 22,
    minHeight: 56,
  },
  size_xl: {
    paddingVertical: 20,
    paddingHorizontal: 24,
    minHeight: 74,
    borderRadius: radius.xl,
  },
  labelBase: {
    fontWeight: '900' as const,
    letterSpacing: 0.6,
    textTransform: 'uppercase' as const,
  },
  label_primary: {
    color: c.inkOnLime,
  },
  label_blue: {
    color: c.pureWhite,
  },
  label_secondary: {
    color: c.textPrimary,
  },
  label_ghost: {
    color: c.textSecondary,
  },
  label_danger: {
    color: c.error,
  },
  textSize_sm: {
    fontSize: 12,
  },
  textSize_md: {
    fontSize: 14,
  },
  textSize_lg: {
    fontSize: 16,
  },
  textSize_xl: {
    fontSize: 22,
    letterSpacing: 1.1,
  },
  subtitle: {
    fontSize: 11,
    fontWeight: '700' as const,
    color: c.textSecondary,
    marginTop: 2,
    letterSpacing: 0.4,
  },
  subtitleOnLime: {
    color: c.inkOnLime,
    opacity: 0.8,
  },
});
