import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Screen } from '@/components/ui';
import { APP_NAME } from '@/config/app';
import { useAuth } from '@/lib/authContext';
import { radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

export default function OnboardingScreen() {
  const { t, markOnboardingDone } = useAuth();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const [step, setStep] = useState(0);

  const STEPS = [
    { emoji: '☕', badge: '0:45', titleKey: 'onboarding.step1Title', bodyKey: 'onboarding.step1Body', accent: colors.electricBlue },
    { emoji: '📸', badge: 'LIVE', titleKey: 'onboarding.step2Title', bodyKey: 'onboarding.step2Body', accent: colors.neonLime },
    { emoji: '🏆', badge: '3 WINS', titleKey: 'onboarding.step3Title', bodyKey: 'onboarding.step3Body', accent: colors.warning },
  ] as const;

  const finish = async () => {
    await markOnboardingDone();
    router.replace('/auth');
  };

  const current = STEPS[step];
  const isLast = step === STEPS.length - 1;

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']} contentStyle={styles.container}>
      <View style={styles.topRow}>
        <Text allowFontScaling style={styles.brand}>
          {APP_NAME}
        </Text>
        <Pressable onPress={finish} hitSlop={12}>
          <Text allowFontScaling style={styles.skip}>
            {t('onboarding.skip')}
          </Text>
        </Pressable>
      </View>

      <View style={styles.center}>
        <View style={[styles.demoCard, { borderColor: current.accent }]}>
          <View style={[styles.badge, { backgroundColor: current.accent }]}>
            <Text allowFontScaling style={styles.badgeText}>
              {current.badge}
            </Text>
          </View>
          <View style={styles.emojiCircle}>
            <Text style={styles.emoji}>{current.emoji}</Text>
          </View>
          <View style={styles.demoLines}>
            <View style={[styles.demoBar, { width: '72%', backgroundColor: current.accent }]} />
            <View style={[styles.demoBar, { width: '48%', opacity: 0.45 }]} />
          </View>
        </View>

        <Text allowFontScaling style={styles.title}>
          {t(current.titleKey)}
        </Text>
        <Text allowFontScaling style={styles.body}>
          {t(current.bodyKey)}
        </Text>
      </View>

      <View style={styles.footer}>
        <View style={styles.dots}>
          {STEPS.map((_, idx) => (
            <View
              key={idx}
              style={[
                styles.dot,
                idx === step && styles.dotActive,
              ]}
            />
          ))}
        </View>
        <Button
          title={isLast ? t('onboarding.start') : t('onboarding.next')}
          size="lg"
          onPress={() => {
            if (isLast) {
              void finish();
            } else {
              setStep((s) => s + 1);
            }
          }}
        />
      </View>
    </Screen>
  );
}

const makeStyles = (c: PaletteColors) => ({
  container: {
    justifyContent: 'space-between' as const,
    paddingVertical: spacing.lg,
  },
  topRow: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
  },
  brand: {
    color: c.neonLime,
    fontSize: 18,
    fontWeight: '900' as const,
    letterSpacing: 1.5,
  },
  skip: {
    color: c.textSecondary,
    fontSize: 14,
    fontWeight: '700' as const,
  },
  center: {
    alignItems: 'center' as const,
    gap: spacing.lg,
    paddingHorizontal: spacing.sm,
  },
  demoCard: {
    width: 240,
    backgroundColor: c.surface,
    borderRadius: radius.xl,
    borderWidth: 2,
    padding: spacing.xl,
    alignItems: 'center' as const,
    gap: spacing.md,
    position: 'relative' as const,
  },
  badge: {
    position: 'absolute' as const,
    top: -12,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  badgeText: {
    color: c.inkOnLime,
    fontSize: 11,
    fontWeight: '900' as const,
    letterSpacing: 1,
  },
  emojiCircle: {
    width: 108,
    height: 108,
    borderRadius: 54,
    backgroundColor: c.surface2,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginTop: spacing.xs,
  },
  emoji: {
    fontSize: 56,
  },
  demoLines: {
    width: '100%' as const,
    alignItems: 'center' as const,
    gap: 8,
  },
  demoBar: {
    height: 8,
    borderRadius: 4,
    backgroundColor: c.surfaceBorder,
  },
  title: {
    color: c.textPrimary,
    fontSize: 28,
    fontWeight: '900' as const,
    textAlign: 'center' as const,
    letterSpacing: 0.6,
  },
  body: {
    color: c.textSecondary,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center' as const,
    maxWidth: 320,
  },
  footer: {
    gap: spacing.lg,
  },
  dots: {
    flexDirection: 'row' as const,
    justifyContent: 'center' as const,
    gap: spacing.sm,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: c.surfaceBorder,
  },
  dotActive: {
    width: 28,
    backgroundColor: c.neonLime,
  },
});
