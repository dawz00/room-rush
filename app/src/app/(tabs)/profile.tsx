import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { RatingChart } from '@/components/RatingChart';
import {
  Avatar,
  Card,
  ProgressBar,
  RankBadge,
  Screen,
} from '@/components/ui';
import { localizeItemName } from '@/i18n';
import {
  getCategoryStats,
  getItemStats,
  getMatchHistory,
  getPlayerProfile,
  getRatingHistory,
} from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import {
  computeWinRate,
  formatElapsedMs,
  formatPercent,
  formatRatingDelta,
  getDivisionProgress,
} from '@/lib/gameRules';
import type {
  Achievement,
  CategoryStat,
  ItemStat,
  MatchHistoryRow,
  PlayerStats,
  RatingPoint,
} from '@/lib/types';
import { CATEGORY_ICONS, colors, divisionColors, radius, spacing } from '@/theme';

export default function ProfileScreen() {
  const { profile, user, language, supabaseReady, t } = useAuth();
  const [stats, setStats] = useState<PlayerStats | null>(null);
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [history, setHistory] = useState<RatingPoint[]>([]);
  const [categories, setCategories] = useState<CategoryStat[]>([]);
  const [items, setItems] = useState<ItemStat[]>([]);
  const [matches, setMatches] = useState<MatchHistoryRow[]>([]);

  const loadAll = useCallback(async () => {
    if (!supabaseReady || !user) return;
    try {
      const [pp, rh, cs, it, mh] = await Promise.all([
        getPlayerProfile(user.id).catch(() => null),
        getRatingHistory(user.id, 30).catch(() => []),
        getCategoryStats(user.id).catch(() => []),
        getItemStats(user.id).catch(() => []),
        getMatchHistory(user.id, 0, 10).catch(() => []),
      ]);
      if (pp) {
        setStats(pp.stats);
        setAchievements(pp.achievements ?? []);
      }
      setHistory(rh ?? []);
      setCategories(cs ?? []);
      setItems(it ?? []);
      setMatches(mh ?? []);
    } catch {
      // keep existing state
    }
  }, [supabaseReady, user]);

  useFocusEffect(
    useCallback(() => {
      void loadAll();
    }, [loadAll])
  );

  const wins = profile?.wins ?? 0;
  const losses = profile?.losses ?? 0;
  const draws = profile?.draws ?? 0;
  const rating = profile?.rating ?? 1000;
  const divProg = getDivisionProgress(rating);
  const winRate = computeWinRate(wins, losses, draws);

  return (
    <Screen scroll contentStyle={styles.content}>
      <View style={styles.header}>
        <Text allowFontScaling style={styles.title}>
          {t('profile.title')}
        </Text>
        <Pressable onPress={() => router.push('/settings')} style={styles.gearBtn}>
          <Ionicons name="settings-outline" size={22} color={colors.white} />
        </Pressable>
      </View>

      {/* Hero Card */}
      <Card style={styles.heroCard}>
        <Avatar
          avatarKey={profile?.avatar}
          size={76}
          ringColor={divisionColors[divProg.tier]}
        />
        <Text allowFontScaling style={styles.displayName}>
          {profile?.display_name ?? profile?.username ?? 'Player'}
        </Text>
        <Text allowFontScaling style={styles.handle}>
          @{profile?.username ?? 'guest'}
        </Text>
        <RankBadge
          tier={divProg.tier}
          rating={rating}
          size="lg"
          label={t(`divisions.${divProg.tier}`)}
        />
        <View style={styles.progWrap}>
          <ProgressBar value={divProg.progress} color={divisionColors[divProg.tier]} height={8} />
        </View>
      </Card>

      {/* W / L / D / Win % */}
      <View style={styles.wldRow}>
        {[
          { label: t('profile.wins'), val: wins, color: colors.success },
          { label: t('profile.losses'), val: losses, color: colors.error },
          { label: t('profile.draws'), val: draws, color: colors.warning },
          { label: t('profile.winRate'), val: formatPercent(winRate), color: colors.neonLime },
        ].map((box) => (
          <Card key={box.label} style={styles.wldBox}>
            <Text allowFontScaling style={[styles.wldVal, { color: box.color }]}>
              {box.val}
            </Text>
            <Text allowFontScaling style={styles.wldLabel}>
              {box.label}
            </Text>
          </Card>
        ))}
      </View>

      {/* Rating History Chart */}
      <Card style={styles.sectionCard}>
        <Text allowFontScaling style={styles.sectionLabel}>
          {t('profile.ratingHistory')}
        </Text>
        <RatingChart points={history} emptyLabel={t('profile.noHistory')} />
        <View style={styles.ratingMetaRow}>
          <View style={styles.ratingMetaItem}>
            <Text allowFontScaling style={styles.metaNum}>
              {formatRatingDelta(stats?.rating_change_last)}
            </Text>
            <Text allowFontScaling style={styles.metaCap}>
              {t('profile.lastChange')}
            </Text>
          </View>
          <View style={styles.ratingMetaItem}>
            <Text allowFontScaling style={styles.metaNum}>
              {formatRatingDelta(stats?.rating_change_week)}
            </Text>
            <Text allowFontScaling style={styles.metaCap}>
              {t('profile.weekChange')}
            </Text>
          </View>
          <View style={styles.ratingMetaItem}>
            <Text allowFontScaling style={[styles.metaNum, { color: colors.neonLime }]}>
              {profile?.best_rating ?? rating}
            </Text>
            <Text allowFontScaling style={styles.metaCap}>
              {t('profile.bestRating')}
            </Text>
          </View>
        </View>
      </Card>

      {/* Career Stats */}
      <Card style={styles.sectionCard}>
        <Text allowFontScaling style={styles.sectionLabel}>
          {t('profile.stats')}
        </Text>
        {[
          { k: t('profile.totalFound'), v: String(stats?.total_items_found ?? profile?.items_found ?? 0) },
          { k: t('profile.totalAttempts'), v: String(stats?.total_attempts ?? 0) },
          { k: t('profile.avgFindTime'), v: formatElapsedMs(stats?.avg_find_ms) },
          { k: t('profile.fastestFind'), v: formatElapsedMs(stats?.fastest_find_ms) },
          { k: t('profile.accuracy'), v: formatPercent(stats?.accuracy) },
          { k: t('profile.categoriesPlayed'), v: String(stats?.categories_played ?? 0) },
          {
            k: t('profile.bestCategory'),
            v: stats?.best_category ? t(`categories.${stats.best_category}`) : '—',
          },
          { k: t('profile.winStreak'), v: `${stats?.current_streak ?? profile?.current_streak ?? 0}` },
        ].map((row) => (
          <View key={row.k} style={styles.statLine}>
            <Text allowFontScaling style={styles.statLineKey}>
              {row.k}
            </Text>
            <Text allowFontScaling style={styles.statLineVal}>
              {row.v}
            </Text>
          </View>
        ))}
      </Card>

      {/* Achievements */}
      {achievements.length > 0 ? (
        <Card style={styles.sectionCard}>
          <Text allowFontScaling style={styles.sectionLabel}>
            {t('profile.achievements')}
          </Text>
          <View style={styles.achGrid}>
            {achievements.map((a) => {
              const unlocked = Boolean(a.unlocked_at);
              return (
                <View key={a.code} style={[styles.achTile, !unlocked && styles.achLocked]}>
                  <Text style={styles.achIcon}>{a.icon || '🏅'}</Text>
                  <Text allowFontScaling numberOfLines={2} style={styles.achTitle}>
                    {a.title}
                  </Text>
                </View>
              );
            })}
          </View>
        </Card>
      ) : null}

      {/* Category Mastery */}
      {categories.length > 0 ? (
        <Card style={styles.sectionCard}>
          <Text allowFontScaling style={styles.sectionLabel}>
            {t('profile.categoryMastery')}
          </Text>
          {categories.map((c) => (
            <View key={c.category} style={styles.catRow}>
              <View style={styles.catTop}>
                <Text allowFontScaling style={styles.catName}>
                  {CATEGORY_ICONS[c.category]} {t(`categories.${c.category}`)}
                </Text>
                <Text allowFontScaling style={styles.catPct}>
                  {formatPercent(c.mastery)}
                </Text>
              </View>
              <ProgressBar value={c.mastery} color={colors.electricBlue} height={7} />
            </View>
          ))}
        </Card>
      ) : null}

      {/* Item Stats */}
      <Card style={styles.sectionCard}>
        <Text allowFontScaling style={styles.sectionLabel}>
          {t('profile.items')}
        </Text>
        {items.length === 0 ? (
          <Text allowFontScaling style={styles.emptySmall}>
            {t('profile.noItems')}
          </Text>
        ) : (
          items.map((it) => (
            <Pressable
              key={it.item_id}
              onPress={() => router.push({ pathname: '/item/[id]', params: { id: it.item_id } })}
              style={styles.listRow}
            >
              <Text style={styles.rowEmoji}>{it.icon}</Text>
              <View style={styles.flex}>
                <Text allowFontScaling style={styles.rowTitle}>
                  {localizeItemName(it, language)}
                </Text>
                <Text allowFontScaling style={styles.rowSub}>
                  {t('itemStat.foundTimes', { count: it.found_count })}
                </Text>
              </View>
              <Text allowFontScaling style={styles.rowVal}>
                {formatElapsedMs(it.best_find_ms)}
              </Text>
            </Pressable>
          ))
        )}
      </Card>

      {/* Match History */}
      <Card style={styles.sectionCard}>
        <Text allowFontScaling style={styles.sectionLabel}>
          {t('profile.matchHistory')}
        </Text>
        {matches.length === 0 ? (
          <Text allowFontScaling style={styles.emptySmall}>
            {t('profile.noMatches')}
          </Text>
        ) : (
          matches.map((m) => {
            const resColor =
              m.result === 'win' ? colors.success : m.result === 'loss' ? colors.error : colors.warning;
            return (
              <Pressable
                key={m.match_id}
                onPress={() => router.push({ pathname: '/result/[id]', params: { id: m.match_id } })}
                style={styles.listRow}
              >
                <View style={[styles.resBadge, { backgroundColor: `${resColor}22`, borderColor: resColor }]}>
                  <Text allowFontScaling style={[styles.resText, { color: resColor }]}>
                    {m.result.toUpperCase()}
                  </Text>
                </View>
                <View style={styles.flex}>
                  <Text allowFontScaling style={styles.rowTitle}>
                    {m.my_score} – {m.best_opponent_score} · {t(`modes.${m.mode}Short`)}
                  </Text>
                  <Text allowFontScaling numberOfLines={1} style={styles.rowSub}>
                    {m.opponents.map((o) => `@${o.username}`).join(', ')}
                  </Text>
                </View>
                <Text allowFontScaling style={[styles.rowVal, { color: resColor }]}>
                  {m.rating_change !== null ? formatRatingDelta(m.rating_change) : '—'}
                </Text>
              </Pressable>
            );
          })
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    color: colors.white,
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  gearBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCard: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  displayName: {
    color: colors.white,
    fontSize: 22,
    fontWeight: '900',
    marginTop: spacing.xs,
  },
  handle: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: spacing.xs,
  },
  progWrap: {
    width: '100%',
    marginTop: spacing.sm,
  },
  wldRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  wldBox: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    gap: 2,
  },
  wldVal: {
    fontSize: 18,
    fontWeight: '900',
  },
  wldLabel: {
    color: colors.textMuted,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  sectionCard: {
    gap: spacing.sm,
  },
  sectionLabel: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  ratingMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceBorder,
  },
  ratingMetaItem: {
    alignItems: 'center',
    gap: 2,
  },
  metaNum: {
    color: colors.white,
    fontSize: 16,
    fontWeight: '900',
  },
  metaCap: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '800',
  },
  statLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.surfaceBorder,
  },
  statLineKey: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  statLineVal: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '800',
  },
  achGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  achTile: {
    width: '30.5%',
    backgroundColor: colors.surface2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.neonLime,
    padding: spacing.sm,
    alignItems: 'center',
    gap: 4,
  },
  achLocked: {
    opacity: 0.38,
    borderColor: colors.surfaceBorder,
  },
  achIcon: {
    fontSize: 24,
  },
  achTitle: {
    color: colors.white,
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
  },
  catRow: {
    gap: 4,
  },
  catTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  catName: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
  catPct: {
    color: colors.electricBlue,
    fontSize: 13,
    fontWeight: '900',
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.surfaceBorder,
  },
  rowEmoji: {
    fontSize: 24,
  },
  rowTitle: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '800',
  },
  rowSub: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  rowVal: {
    color: colors.neonLime,
    fontSize: 13,
    fontWeight: '900',
  },
  resBadge: {
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 3,
    minWidth: 50,
    alignItems: 'center',
  },
  resText: {
    fontSize: 10,
    fontWeight: '900',
  },
  emptySmall: {
    color: colors.textMuted,
    fontSize: 13,
    paddingVertical: spacing.sm,
  },
});
