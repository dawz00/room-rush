import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { MODE_LIST } from '@/config/app';
import { useAuth } from '@/lib/authContext';
import type { Mode } from '@/lib/types';
import { radius, spacing, useThemedStyles, type PaletteColors } from '@/theme';
import { ModalSheet } from './ui/ModalSheet';

interface ModePickerModalProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (mode: Mode) => void;
  title?: string;
  selectedMode?: Mode;
}

export function ModePickerModal({
  visible,
  onClose,
  onSelect,
  title,
  selectedMode = '1v1',
}: ModePickerModalProps) {
  const { t } = useAuth();
  const styles = useThemedStyles(makeStyles);

  return (
    <ModalSheet visible={visible} onClose={onClose} title={title ?? t('modes.selectTitle')}>
      <View style={styles.list}>
        {MODE_LIST.map((m) => {
          const isDefault = m.id === selectedMode;
          return (
            <Pressable
              key={m.id}
              onPress={() => onSelect(m.id)}
              style={({ pressed }) => [
                styles.option,
                isDefault && styles.optionSelected,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.iconBox}>
                <Text style={styles.icon}>{m.icon}</Text>
              </View>
              <View style={styles.meta}>
                <View style={styles.titleRow}>
                  <Text allowFontScaling style={styles.name}>
                    {t(m.labelKey)}
                  </Text>
                  <View style={styles.chip}>
                    <Text allowFontScaling style={styles.chipText}>
                      {t('modes.playersCount', { count: m.playerCount })}
                    </Text>
                  </View>
                </View>
                <Text allowFontScaling style={styles.desc}>
                  {t(m.descKey)}
                </Text>
              </View>
              <Text style={styles.arrow}>›</Text>
            </Pressable>
          );
        })}
      </View>
    </ModalSheet>
  );
}

const makeStyles = (c: PaletteColors) => ({
  list: {
    gap: spacing.sm,
  },
  option: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.md,
    backgroundColor: c.surface2,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: c.surfaceBorder,
    padding: spacing.md,
  },
  optionSelected: {
    borderColor: c.neonLime,
    backgroundColor: c.primarySoft,
  },
  pressed: {
    opacity: 0.85,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: c.surface,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  icon: {
    fontSize: 22,
  },
  meta: {
    flex: 1,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
  },
  name: {
    color: c.textPrimary,
    fontSize: 16,
    fontWeight: '900' as const,
    textTransform: 'uppercase' as const,
  },
  chip: {
    backgroundColor: c.surface,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.full,
  },
  chipText: {
    color: c.neonLime,
    fontSize: 10,
    fontWeight: '800' as const,
  },
  desc: {
    color: c.textSecondary,
    fontSize: 13,
    fontWeight: '500' as const,
  },
  arrow: {
    color: c.textSecondary,
    fontSize: 24,
    fontWeight: '700' as const,
  },
});
