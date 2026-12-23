import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, ModalSheet } from '@/components/ui';
import { useAuth } from '@/lib/authContext';
import { radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

export const HOW_TO_PLAY_KEY = 'roomrush:how_to_play_seen_v1';

interface HowToPlayModalProps {
  visible: boolean;
  onClose: () => void;
  onOpenInstallGuide?: () => void;
}

interface Slide {
  emoji: string;
  titleRu: string;
  titleEn: string;
  bodyRu: string;
  bodyEn: string;
  chipsRu: string[];
  chipsEn: string[];
}

const SLIDES: Slide[] = [
  {
    emoji: '🎯',
    titleRu: 'Получи один предмет',
    titleEn: 'Get a target item',
    bodyRu: 'Оба игрока одновременно видят одинаковый предмет. Время пошло!',
    bodyEn: 'Both players see the exact same household item at the same time.',
    chipsRu: ['🥄 ЛОЖКА', '⏱️ 45 СЕК', '⚔️ 1 на 1'],
    chipsEn: ['🥄 SPOON', '⏱️ 45 SEC', '⚔️ 1v1'],
  },
  {
    emoji: '📸',
    titleRu: 'Найди дома и сфоткай',
    titleEn: 'Find it & snap a photo',
    bodyRu: 'Беги по комнате, найди предмет и сфотографируй прямо через камеру приложения.',
    bodyEn: 'Race around your home and take a live photo inside the app camera.',
    chipsRu: ['🏃 По дому', '📷 Живая камера', '🚫 Без галереи'],
    chipsEn: ['🏃 Around home', '📷 Live camera', '🚫 No gallery'],
  },
  {
    emoji: '🤖',
    titleRu: 'ИИ проверит за секунды',
    titleEn: 'AI verifies in seconds',
    bodyRu: 'Камера сразу подтверждает предмет и фиксирует время. Побеждает самый быстрый!',
    bodyEn: 'Our vision AI checks your photo and records your exact time. Fastest wins!',
    chipsRu: ['✅ Принято', '⚡ 12.4с', '🔁 До 3 попыток'],
    chipsEn: ['✅ Verified', '⚡ 12.4s', '🔁 Up to 3 tries'],
  },
  {
    emoji: '🏆',
    titleRu: 'Побеждай и качай профиль',
    titleEn: 'Win matches & level up',
    bodyRu: 'Забери 3 раунда — получи рейтинг, монеты, шапки, питомцев и место в топе!',
    bodyEn: 'Win 3 rounds to earn MMR, coins, hats, pets, and climb the leaderboard!',
    chipsRu: ['🥇 3 раунда', '🪙 Монеты', '🐾 Питомцы'],
    chipsEn: ['🥇 3 rounds', '🪙 Coins', '🐾 Pets'],
  },
];

export function markHowToPlaySeen() {
  void AsyncStorage.setItem(HOW_TO_PLAY_KEY, 'true');
}

export function HowToPlayModal({
  visible,
  onClose,
  onOpenInstallGuide,
}: HowToPlayModalProps) {
  const { language } = useAuth();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const [step, setStep] = useState(0);

  const isRu = language === 'ru';
  const isLast = step === SLIDES.length - 1;
  const current = SLIDES[step] ?? SLIDES[0];

  const handleFinish = () => {
    markHowToPlaySeen();
    setStep(0);
    onClose();
  };

  const handleNext = () => {
    if (isLast) {
      handleFinish();
    } else {
      setStep((s) => Math.min(SLIDES.length - 1, s + 1));
    }
  };

  return (
    <ModalSheet
      visible={visible}
      onClose={handleFinish}
      title={isRu ? 'Как играть в ROOM RUSH' : 'How to Play ROOM RUSH'}
    >
      <View style={styles.container}>
        <View style={styles.heroBubble}>
          <Text style={styles.heroEmoji}>{current.emoji}</Text>
        </View>

        <Text allowFontScaling style={styles.stepLabel}>
          {isRu ? `ШАГ ${step + 1} ИЗ ${SLIDES.length}` : `STEP ${step + 1} OF ${SLIDES.length}`}
        </Text>

        <Text allowFontScaling style={styles.title}>
          {isRu ? current.titleRu : current.titleEn}
        </Text>

        <Text allowFontScaling style={styles.body}>
          {isRu ? current.bodyRu : current.bodyEn}
        </Text>

        <View style={styles.chipsRow}>
          {(isRu ? current.chipsRu : current.chipsEn).map((chip) => (
            <View key={chip} style={styles.chip}>
              <Text allowFontScaling={false} style={styles.chipText}>
                {chip}
              </Text>
            </View>
          ))}
        </View>

        <View style={styles.dotsRow}>
          {SLIDES.map((_, idx) => (
            <Pressable
              key={idx}
              onPress={() => setStep(idx)}
              hitSlop={8}
              style={[
                styles.dot,
                idx === step && { width: 22, backgroundColor: colors.neonLime },
              ]}
            />
          ))}
        </View>

        <View style={styles.actions}>
          <Button
            title={
              isLast
                ? isRu ? '🚀 ПОГНАЛИ!' : '🚀 LET\'S PLAY!'
                : isRu ? 'ДАЛЬШЕ →' : 'NEXT →'
            }
            size="md"
            onPress={handleNext}
          />
          {isLast && onOpenInstallGuide ? (
            <Button
              title={isRu ? '📲 Поставить на экран «Домой»' : '📲 Add to Home Screen'}
              variant="secondary"
              size="sm"
              onPress={() => {
                handleFinish();
                onOpenInstallGuide();
              }}
            />
          ) : !isLast ? (
            <Button
              title={isRu ? 'Пропустить' : 'Skip'}
              variant="ghost"
              size="sm"
              onPress={handleFinish}
            />
          ) : null}
        </View>
      </View>
    </ModalSheet>
  );
}

const makeStyles = (c: PaletteColors) => ({
  container: {
    alignItems: 'center' as const,
    gap: spacing.sm,
    paddingBottom: spacing.sm,
  },
  heroBubble: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: c.primarySoft,
    borderWidth: 2,
    borderColor: c.neonLime,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginTop: spacing.xs,
  },
  heroEmoji: {
    fontSize: 42,
  },
  stepLabel: {
    color: c.neonLime,
    fontSize: 11,
    fontWeight: '900' as const,
    letterSpacing: 1.4,
  },
  title: {
    color: c.textPrimary,
    fontSize: 20,
    fontWeight: '900' as const,
    textAlign: 'center' as const,
  },
  body: {
    color: c.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center' as const,
    paddingHorizontal: spacing.sm,
  },
  chipsRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    justifyContent: 'center' as const,
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  chip: {
    backgroundColor: c.surface2,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: radius.full,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  chipText: {
    color: c.textPrimary,
    fontSize: 12,
    fontWeight: '800' as const,
  },
  dotsRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    marginTop: spacing.sm,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: c.surfaceBorder,
  },
  actions: {
    width: '100%' as const,
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
});
