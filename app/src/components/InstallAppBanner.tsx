import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { Button, Card, ModalSheet } from '@/components/ui';
import { useAuth } from '@/lib/authContext';
import { radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

const DISMISS_KEY = 'roomrush:install_hint_dismissed_v1';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function isStandaloneMode(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return true;
  const mq = window.matchMedia?.('(display-mode: standalone)')?.matches;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return Boolean(mq || nav.standalone);
}

function detectIosWeb(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent || '';
  return /iphone|ipad|ipod/i.test(ua);
}

export function InstallAppBanner() {
  const { language } = useAuth();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);

  const [visible, setVisible] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [isIos] = useState(() => detectIosWeb());
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'web' || isStandaloneMode()) return;

    let mounted = true;

    void AsyncStorage.getItem(DISMISS_KEY).then((val) => {
      if (mounted && val !== 'true') {
        setVisible(true);
      }
    });

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      if (mounted) {
        setDeferredPrompt(e as BeforeInstallPromptEvent);
      }
    };

    const handleInstalled = () => {
      if (mounted) {
        setVisible(false);
        setGuideOpen(false);
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      mounted = false;
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const handleDismiss = () => {
    setVisible(false);
    void AsyncStorage.setItem(DISMISS_KEY, 'true');
  };

  const handlePrimaryAction = async () => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          handleDismiss();
        }
      } catch {
        setGuideOpen(true);
      } finally {
        setDeferredPrompt(null);
      }
      return;
    }
    setGuideOpen(true);
  };

  if (Platform.OS !== 'web' || !visible) return null;

  const isRu = language === 'ru';

  return (
    <>
      <Card accentColor={colors.electricBlue} style={styles.banner}>
        <View style={styles.iconBox}>
          <Ionicons name="phone-portrait-outline" size={18} color={colors.electricBlue} />
        </View>
        <View style={styles.textWrap}>
          <Text allowFontScaling numberOfLines={1} style={styles.title}>
            {isRu ? 'Поставить как приложение' : 'Install as an app'}
          </Text>
          <Text allowFontScaling numberOfLines={1} style={styles.sub}>
            {isIos
              ? isRu
                ? 'Без кнопок Safari — на весь экран'
                : 'Full screen, no Safari bars'
              : isRu
                ? 'Запуск с иконки в один тап'
                : 'Launch straight from your home screen'}
          </Text>
        </View>
        <Pressable
          onPress={() => void handlePrimaryAction()}
          style={({ pressed }) => [styles.actionBtn, pressed && { opacity: 0.85 }]}
        >
          <Text allowFontScaling={false} style={styles.actionText}>
            {deferredPrompt
              ? isRu ? 'Установить' : 'Install'
              : isRu ? 'Как?' : 'How?'}
          </Text>
        </Pressable>
        <Pressable
          onPress={handleDismiss}
          hitSlop={10}
          accessibilityLabel={isRu ? 'Скрыть' : 'Dismiss'}
          style={styles.closeBtn}
        >
          <Ionicons name="close" size={16} color={colors.textMuted} />
        </Pressable>
      </Card>

      <InstallGuideModal
        visible={guideOpen}
        onClose={() => setGuideOpen(false)}
        onDismissBanner={handleDismiss}
      />
    </>
  );
}

interface InstallGuideModalProps {
  visible: boolean;
  onClose: () => void;
  onDismissBanner?: () => void;
}

export function InstallGuideModal({
  visible,
  onClose,
  onDismissBanner,
}: InstallGuideModalProps) {
  const { language } = useAuth();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const [isIos] = useState(() => detectIosWeb());
  const isRu = language === 'ru';

  const steps = isIos
    ? [
        {
          num: '1',
          icon: 'compass-outline' as const,
          title: isRu ? 'Откройте в Safari' : 'Open in Safari',
          sub: isRu
            ? 'Если открыто внутри Telegram или другого браузера — нажмите «Открыть в Safari».'
            : 'If opened inside Telegram or another in-app browser, open in Safari first.',
        },
        {
          num: '2',
          icon: 'share-outline' as const,
          title: isRu ? 'Нажмите «Поделиться»' : 'Tap the Share icon',
          sub: isRu
            ? 'Иконка квадрата со стрелкой вверх внизу экрана Safari.'
            : 'The square with an upward arrow at the bottom of Safari.',
        },
        {
          num: '3',
          icon: 'add-circle-outline' as const,
          title: isRu ? 'Выберите «На экран «Домой»»' : 'Tap "Add to Home Screen"',
          sub: isRu
            ? 'Потом запускайте игру с новой иконки ROOM RUSH.'
            : 'Then always launch from the new ROOM RUSH icon.',
        },
      ]
    : [
        {
          num: '1',
          icon: 'ellipsis-vertical' as const,
          title: isRu ? 'Откройте меню браузера' : 'Open the browser menu',
          sub: isRu
            ? 'Нажмите на три точки (⋮) в правом верхнем углу Chrome.'
            : 'Tap the three dots (⋮) in the top-right corner of Chrome.',
        },
        {
          num: '2',
          icon: 'download-outline' as const,
          title: isRu ? '«Установить приложение»' : 'Tap "Install app"',
          sub: isRu
            ? 'Или «Добавить на главный экран», если такого пункта нет.'
            : 'Or "Add to Home screen" depending on your browser.',
        },
        {
          num: '3',
          icon: 'checkmark-circle-outline' as const,
          title: isRu ? 'Готово!' : 'Done!',
          sub: isRu
            ? 'Запускайте ROOM RUSH с экрана телефона как обычную игру.'
            : 'Launch ROOM RUSH from your home screen like a regular game.',
        },
      ];

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title={isRu ? 'Как добавить на экран' : 'Add to Home Screen'}
    >
      <View style={styles.guideBody}>
        <Text allowFontScaling style={styles.guideLead}>
          {isRu
            ? 'Игра откроется как обычное приложение — на весь экран, без адресной строки и нижних кнопок браузера.'
            : 'The game will open like a native app — full screen with no browser bars.'}
        </Text>

        {steps.map((step) => (
          <View key={step.num} style={styles.stepRow}>
            <View style={styles.stepBadge}>
              <Text allowFontScaling={false} style={styles.stepNum}>
                {step.num}
              </Text>
            </View>
            <Ionicons name={step.icon} size={20} color={colors.electricBlue} />
            <View style={styles.stepText}>
              <Text allowFontScaling style={styles.stepTitle}>
                {step.title}
              </Text>
              <Text allowFontScaling style={styles.stepSub}>
                {step.sub}
              </Text>
            </View>
          </View>
        ))}

        <View style={styles.guideActions}>
          <Button
            title={isRu ? 'Понятно' : 'Got it'}
            size="md"
            onPress={onClose}
            style={styles.flex}
          />
          {onDismissBanner ? (
            <Button
              title={isRu ? 'Не показывать' : "Don't show again"}
              variant="secondary"
              size="md"
              onPress={() => {
                onClose();
                onDismissBanner();
              }}
              style={styles.flex}
            />
          ) : null}
        </View>
      </View>
    </ModalSheet>
  );
}

const makeStyles = (c: PaletteColors) => ({
  flex: { flex: 1 },
  banner: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    paddingVertical: 9,
    paddingHorizontal: spacing.md,
  },
  iconBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: `${c.electricBlue}22`,
    borderWidth: 1,
    borderColor: `${c.electricBlue}55`,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    flexShrink: 0,
  },
  textWrap: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  title: {
    color: c.textPrimary,
    fontSize: 12,
    fontWeight: '900' as const,
  },
  sub: {
    color: c.textSecondary,
    fontSize: 10,
  },
  actionBtn: {
    backgroundColor: c.electricBlue,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
    flexShrink: 0,
  },
  actionText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900' as const,
  },
  closeBtn: {
    padding: 2,
    flexShrink: 0,
  },
  guideBody: {
    gap: spacing.md,
  },
  guideLead: {
    color: c.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  stepRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    backgroundColor: c.surface2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    padding: spacing.md,
  },
  stepBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: c.neonLime,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    flexShrink: 0,
  },
  stepNum: {
    color: c.inkOnLime,
    fontSize: 12,
    fontWeight: '900' as const,
  },
  stepText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  stepTitle: {
    color: c.textPrimary,
    fontSize: 13,
    fontWeight: '800' as const,
  },
  stepSub: {
    color: c.textSecondary,
    fontSize: 11,
    lineHeight: 15,
  },
  guideActions: {
    flexDirection: 'row' as const,
    gap: spacing.sm,
    marginTop: 2,
  },
});
