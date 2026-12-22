import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Card, EmptyState, LoadingState, Screen } from '@/components/ui';
import { localizeItemName } from '@/i18n';
import { getItemStats } from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import { formatElapsedMs, formatPercent } from '@/lib/gameRules';
import type { ItemStat } from '@/lib/types';
import { CATEGORY_ICONS, colors, spacing } from '@/theme';

export default function ItemStatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, language, t } = useAuth();
  const [stat, setStat] = useState<ItemStat | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user || !id) return;
    getItemStats(user.id, id)
      .then((list) => setStat(list?.[0] ?? null))
      .catch(() => setStat(null))
      .finally(() => setLoading(false));
  }, [user, id]);

  return (
    <Screen scroll edges={['top', 'bottom', 'left', 'right']} contentStyle={styles.content}>
      <View style={styles.navBar}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={colors.white} />
        </Pressable>
        <Text allowFontScaling style={styles.navTitle}>
          {t('profile.items')}
        </Text>
        <View style={styles.spacer} />
      </View>

      {loading ? (
        <LoadingState label={t('common.loading')} />
      ) : !stat ? (
        <EmptyState icon="📦" title={t('profile.noItems')} />
      ) : (
        <>
          <Card style={styles.heroCard}>
            <Text style={styles.emoji}>{stat.icon || CATEGORY_ICONS[stat.category]}</Text>
            <Text allowFontScaling style={styles.name}>
              {localizeItemName(stat, language).toUpperCase()}
            </Text>
            <Text allowFontScaling style={styles.sub}>
              {CATEGORY_ICONS[stat.category]} {t(`categories.${stat.category}`)} ·{' '}
              {t('itemStat.foundTimes', { count: stat.found_count })}
            </Text>
          </Card>

          <View style={styles.grid}>
            {[
              { label: t('itemStat.bestTime'), val: formatElapsedMs(stat.best_find_ms), color: colors.neonLime },
              { label: t('itemStat.avgTime'), val: formatElapsedMs(stat.avg_find_ms), color: colors.electricBlue },
              { label: t('itemStat.successRate'), val: formatPercent(stat.success_rate), color: colors.success },
              { label: t('itemStat.wins'), val: String(stat.win_count), color: colors.warning },
              { label: t('itemStat.attempts'), val: String(stat.attempts_count), color: colors.white },
            ].map((box) => (
              <Card key={box.label} style={styles.statBox}>
                <Text allowFontScaling style={[styles.statVal, { color: box.color }]}>
                  {box.val}
                </Text>
                <Text allowFontScaling style={styles.statLabel}>
                  {box.label}
                </Text>
              </Card>
            ))}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingVertical: spacing.sm,
    gap: spacing.md,
  },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navTitle: {
    color: colors.white,
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 1,
  },
  spacer: { width: 40 },
  heroCard: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xl,
  },
  emoji: {
    fontSize: 64,
  },
  name: {
    color: colors.white,
    fontSize: 24,
    fontWeight: '900',
    textAlign: 'center',
  },
  sub: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  statBox: {
    width: '48%',
    alignItems: 'center',
    gap: 4,
    paddingVertical: spacing.lg,
  },
  statVal: {
    fontSize: 20,
    fontWeight: '900',
  },
  statLabel: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
    textAlign: 'center',
  },
});
