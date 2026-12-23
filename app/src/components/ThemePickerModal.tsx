import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { useAuth } from '@/lib/authContext';
import { triggerHaptic } from '@/lib/feedback';
import { PALETTES, radius, spacing, THEME_LIST, useAppTheme, type ColorMode, type ThemeId } from '@/theme';

interface ThemePickerModalProps {
  visible: boolean;
  onClose: () => void;
}

export function ThemePickerModal({ visible, onClose }: ThemePickerModalProps) {
  const { language } = useAuth();
  const { themeId, colorMode, colors, setThemeId, setColorMode } = useAppTheme();
  const isRu = language === 'ru';

  const handleMode = (mode: ColorMode) => {
    triggerHaptic('light');
    setColorMode(mode);
  };

  const handleTheme = (id: ThemeId) => {
    triggerHaptic('medium');
    setThemeId(id);
  };

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title={isRu ? 'Оформление и тема' : 'Appearance & Theme'}
    >
      <View style={styles.section}>
        <Text allowFontScaling style={[styles.sectionLabel, { color: colors.textSecondary }]}>
          {isRu ? 'РЕЖИМ' : 'MODE'}
        </Text>
        <View style={[styles.modeRow, { backgroundColor: colors.surface2, borderColor: colors.surfaceBorder }]}>
          {(['light', 'dark'] as const).map((m) => {
            const active = colorMode === m;
            return (
              <Pressable
                key={m}
                onPress={() => handleMode(m)}
                style={[
                  styles.modeBtn,
                  active && { backgroundColor: colors.neonLime },
                ]}
              >
                <Ionicons
                  name={m === 'light' ? 'sunny' : 'moon'}
                  size={16}
                  color={active ? colors.inkOnLime : colors.textSecondary}
                />
                <Text
                  allowFontScaling
                  style={[
                    styles.modeText,
                    { color: active ? colors.inkOnLime : colors.textSecondary },
                  ]}
                >
                  {m === 'light' ? (isRu ? 'Светлая' : 'Light') : isRu ? 'Тёмная' : 'Dark'}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.section}>
        <Text allowFontScaling style={[styles.sectionLabel, { color: colors.textSecondary }]}>
          {isRu ? 'ЦВЕТОВАЯ ПАЛИТРА' : 'COLOR PALETTE'}
        </Text>
        <View style={styles.grid}>
          {THEME_LIST.map((tm) => {
            const selected = themeId === tm.id;
            const preview = PALETTES[tm.id][colorMode];
            return (
              <Pressable
                key={tm.id}
                onPress={() => handleTheme(tm.id)}
                style={[
                  styles.swatchCard,
                  {
                    backgroundColor: preview.bg,
                    borderColor: selected ? preview.neonLime : colors.surfaceBorder,
                    borderWidth: selected ? 2.5 : 1.5,
                  },
                ]}
              >
                <View style={styles.dotsRow}>
                  <View style={[styles.dotMain, { backgroundColor: preview.neonLime }]} />
                  <View style={[styles.dotSub, { backgroundColor: preview.electricBlue }]} />
                  <View style={[styles.dotCard, { backgroundColor: preview.surface, borderColor: preview.surfaceBorder }]} />
                </View>
                <View style={styles.cardFooter}>
                  <Text
                    allowFontScaling
                    numberOfLines={1}
                    style={[styles.swatchName, { color: preview.textPrimary }]}
                  >
                    {isRu ? tm.nameRu : tm.nameEn}
                  </Text>
                  {selected ? (
                    <Ionicons name="checkmark-circle" size={18} color={preview.neonLime} />
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.sm,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  modeRow: {
    flexDirection: 'row',
    borderRadius: radius.md,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  modeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: radius.sm,
  },
  modeText: {
    fontSize: 14,
    fontWeight: '800',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  swatchCard: {
    width: '48%',
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.md,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dotMain: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  dotSub: {
    width: 16,
    height: 16,
    borderRadius: 8,
  },
  dotCard: {
    width: 16,
    height: 16,
    borderRadius: 5,
    borderWidth: 1,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  swatchName: {
    fontSize: 13,
    fontWeight: '800',
    flexShrink: 1,
  },
});
