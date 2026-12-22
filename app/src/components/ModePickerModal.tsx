import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MODE_LIST } from '@/config/app';
import { useAuth } from '@/lib/authContext';
import type { Mode } from '@/lib/types';
import { colors, radius, spacing } from '@/theme';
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

const styles = StyleSheet.create({
  list: {
    gap: spacing.sm,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface2,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.surfaceBorder,
    padding: spacing.md,
  },
  optionSelected: {
    borderColor: colors.neonLime,
    backgroundColor: 'rgba(200, 244, 90, 0.08)',
  },
  pressed: {
    opacity: 0.85,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    fontSize: 22,
  },
  meta: {
    flex: 1,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  name: {
    color: colors.white,
    fontSize: 16,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  chip: {
    backgroundColor: colors.surface,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.full,
  },
  chipText: {
    color: colors.neonLime,
    fontSize: 10,
    fontWeight: '800',
  },
  desc: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  arrow: {
    color: colors.textSecondary,
    fontSize: 24,
    fontWeight: '700',
  },
});
