import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { RanksModal } from '@/components/RanksModal';
import { RatingChart } from '@/components/RatingChart';
import {
  AdminBadge,
  Avatar,
  Button,
  Card,
  CategoryArtwork,
  ModalSheet,
  PlayerTags,
  ProgressBar,
  RankBadge,
  Screen,
  useToast,
} from '@/components/ui';
import { localizeItemName } from '@/i18n';
import {
  getCategoryStats,
  getFriendlyError,
  getItemStats,
  getMatchHistory,
  getPlayerProfile,
  getRatingHistory,
  updateProfile,
} from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import { playSound, triggerHaptic } from '@/lib/feedback';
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
import {
  AVATARS,
  divisionColors,
  radius,
  spacing,
  STARTER_AVATARS,
  useAppTheme,
  useThemedStyles,
  type PaletteColors,
} from '@/theme';

export default function ProfileScreen() {
  const { profile, user, language, showAdminUI, supabaseReady, refreshProfile, t } = useAuth();
  const { showToast } = useToast();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const [stats, setStats] = useState<PlayerStats | null>(null);
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [history, setHistory] = useState<RatingPoint[]>([]);
  const [categories, setCategories] = useState<CategoryStat[]>([]);
  const [items, setItems] = useState<ItemStat[]>([]);
  const [matches, setMatches] = useState<MatchHistoryRow[]>([]);
  const [ranksOpen, setRanksOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState<string | null>(null);

  const ownedAvatarDefs = useMemo(() => {
    const starterKeys = new Set(STARTER_AVATARS.map((a) => a.key));
    const unlocked = new Set(
      (profile?.unlocked_cosmetics ?? []).map((c) => c.replace(/^avatar_/, ''))
    );
    if (profile?.avatar) unlocked.add(profile.avatar);
    return AVATARS.filter((a) => starterKeys.has(a.key) || unlocked.has(a.key));
  }, [profile]);

  const handleSelectAvatar = async (avatarKey: string) => {
    if (savingAvatar || avatarKey === profile?.avatar) {
      setCustomizeOpen(false);
      return;
    }
    setSavingAvatar(avatarKey);
    try {
      await updateProfile({ avatar: avatarKey });
      playSound('success');
      triggerHaptic('light');
      await refreshProfile();
      setCustomizeOpen(false);
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setSavingAvatar(null);
    }
  };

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
  const showAdmin = showAdminUI;

  return (
    <Screen scroll contentStyle={styles.content}>
      <View style={styles.header}>
        <Text allowFontScaling style={styles.title}>
          {t('profile.title')}
        </Text>
        <View style={styles.headerRight}>
          <View style={styles.coinsHeaderPill}>
            <Text allowFontScaling={false} style={styles.coinsHeaderText}>
              🪙 {profile?.coins ?? 0}
            </Text>
          </View>
          <Pressable onPress={() => router.push('/settings')} style={styles.gearBtn}>
            <Ionicons name="settings-outline" size={22} color={colors.white} />
          </Pressable>
        </View>
      </View>

      {/* Hero Card */}
      <Card style={styles.heroCard}>
        <Avatar
          avatarKey={profile?.avatar}
          size={78}
          ringColor={divisionColors[divProg.tier]}
          frameCode={profile?.equipped_frame}
        />
        <Text allowFontScaling style={styles.displayName}>
          {profile?.display_name ?? profile?.username ?? 'Player'}
        </Text>
        <View style={styles.handleRow}>
          <Text allowFontScaling style={styles.handle}>
            @{profile?.username ?? 'guest'}
          </Text>
          {showAdmin ? <AdminBadge onPress={() => router.push('/admin')} /> : null}
        </View>
        {profile?.tags && profile.tags.length > 0 ? (
          <PlayerTags
            tags={profile.tags}
            maxTags={1}
            language={language}
            centered
            style={styles.tagsWrap}
          />
        ) : null}
        <Pressable
          onPress={() => setRanksOpen(true)}
          style={({ pressed }) => [styles.rankTapWrap, pressed && { opacity: 0.8 }]}
        >
          <RankBadge
            tier={divProg.tier}
            rating={rating}
            size="lg"
            label={t(`divisions.${divProg.tier}`)}
          />
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </Pressable>
        <Pressable onPress={() => setRanksOpen(true)} style={styles.progWrap}>
          <ProgressBar value={divProg.progress} color={divisionColors[divProg.tier]} height={8} />
        </Pressable>
        <Pressable
          onPress={() => setCustomizeOpen(true)}
          style={({ pressed }) => [styles.customizePill, pressed && { opacity: 0.82 }]}
        >
          <Ionicons name="color-palette-outline" size={16} color={colors.neonLime} />
          <Text allowFontScaling={false} style={styles.customizePillText}>
            {language === 'ru' ? 'Изменить' : 'Customize'}
          </Text>
        </Pressable>
        {showAdmin ? (
          <Button
            title={t('admin.title')}
            variant="secondary"
            size="sm"
            leftIcon={<Ionicons name="shield-checkmark" size={16} color={colors.neonLime} />}
            onPress={() => router.push('/admin')}
            style={styles.adminBtn}
          />
        ) : null}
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
                <View style={styles.catNameWrap}>
                  <CategoryArtwork category={c.category} size={26} />
                  <Text allowFontScaling style={styles.catName}>
                    {t(`categories.${c.category}`)}
                  </Text>
                </View>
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

      <RanksModal
        visible={ranksOpen}
        onClose={() => setRanksOpen(false)}
        rating={rating}
      />

      <ModalSheet
        visible={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        title={language === 'ru' ? 'Выбор аватара' : 'Customize Avatar'}
      >
        <View style={styles.avatarGrid}>
          {ownedAvatarDefs.map((a) => {
            const active = a.key === profile?.avatar;
            return (
              <Pressable
                key={a.key}
                disabled={savingAvatar !== null}
                onPress={() => void handleSelectAvatar(a.key)}
                style={[
                  styles.avatarPick,
                  { backgroundColor: a.bg },
                  active && styles.avatarPickActive,
                ]}
              >
                <Text style={styles.avatarPickEmoji}>{a.emoji}</Text>
              </Pressable>
            );
          })}
        </View>
        <Button
          title={language === 'ru' ? 'Больше в Магазине' : 'More in Shop'}
          variant="primary"
          size="md"
          leftIcon={<Ionicons name="storefront-outline" size={18} color={colors.inkOnLime} />}
          onPress={() => {
            setCustomizeOpen(false);
            router.push('/(tabs)/shop');
          }}
        />
      </ModalSheet>
    </Screen>
  );
}

const makeStyles = (c: PaletteColors) => ({
  content: {
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
  },
  headerRight: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.xs,
  },
  coinsHeaderPill: {
    backgroundColor: 'rgba(235, 183, 59, 0.16)',
    borderWidth: 1,
    borderColor: '#EBB73B',
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  coinsHeaderText: {
    color: '#EBB73B',
    fontSize: 12,
    fontWeight: '900' as const,
  },
  title: {
    color: c.textPrimary,
    fontSize: 26,
    fontWeight: '900' as const,
    letterSpacing: 0.6,
    flexShrink: 1,
  },
  gearBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  heroCard: {
    alignItems: 'center' as const,
    gap: spacing.xs,
  },
  displayName: {
    color: c.textPrimary,
    fontSize: 22,
    fontWeight: '900' as const,
    marginTop: spacing.xs,
    textAlign: 'center' as const,
  },
  handleRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    flexWrap: 'wrap' as const,
    gap: spacing.xs,
  },
  handle: {
    color: c.textSecondary,
    fontSize: 14,
    fontWeight: '600' as const,
    flexShrink: 1,
  },
  tagsWrap: {
    marginBottom: spacing.xs,
  },
  progWrap: {
    width: '100%' as const,
    marginTop: spacing.xs,
  },
  rankTapWrap: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    marginTop: spacing.xs,
  },
  customizePill: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    backgroundColor: c.primarySoft,
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: c.neonLime,
    borderRadius: radius.full,
    paddingHorizontal: 16,
    paddingVertical: 8,
    marginTop: spacing.sm,
  },
  customizePillText: {
    color: c.neonLime,
    fontSize: 13,
    fontWeight: '900' as const,
  },
  avatarGrid: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: spacing.sm,
    justifyContent: 'center' as const,
    paddingVertical: spacing.xs,
  },
  avatarPick: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  avatarPickActive: {
    borderColor: c.neonLime,
    transform: [{ scale: 1.08 }],
  },
  avatarPickEmoji: {
    fontSize: 30,
  },
  adminBtn: {
    marginTop: spacing.xs,
    width: '100%' as const,
  },
  wldRow: {
    flexDirection: 'row' as const,
    gap: spacing.xs,
  },
  wldBox: {
    flex: 1,
    alignItems: 'center' as const,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    gap: 2,
  },
  wldVal: {
    fontSize: 18,
    fontWeight: '900' as const,
  },
  wldLabel: {
    color: c.textMuted,
    fontSize: 9,
    fontWeight: '900' as const,
    letterSpacing: 0.6,
  },
  sectionCard: {
    gap: spacing.sm,
  },
  sectionLabel: {
    color: c.textSecondary,
    fontSize: 11,
    fontWeight: '900' as const,
    letterSpacing: 1,
    textTransform: 'uppercase' as const,
  },
  ratingMetaRow: {
    flexDirection: 'row' as const,
    justifyContent: 'space-around' as const,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: c.surfaceBorder,
  },
  ratingMetaItem: {
    alignItems: 'center' as const,
    gap: 2,
  },
  metaNum: {
    color: c.textPrimary,
    fontSize: 16,
    fontWeight: '900' as const,
  },
  metaCap: {
    color: c.textMuted,
    fontSize: 10,
    fontWeight: '800' as const,
  },
  statLine: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.surfaceBorder,
  },
  statLineKey: {
    color: c.textSecondary,
    fontSize: 13,
    fontWeight: '600' as const,
  },
  statLineVal: {
    color: c.textPrimary,
    fontSize: 14,
    fontWeight: '800' as const,
  },
  achGrid: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: spacing.sm,
  },
  achTile: {
    width: '30.5%' as const,
    backgroundColor: c.surface2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.neonLime,
    padding: spacing.sm,
    alignItems: 'center' as const,
    gap: 4,
  },
  achLocked: {
    opacity: 0.38,
    borderColor: c.surfaceBorder,
  },
  achIcon: {
    fontSize: 24,
  },
  achTitle: {
    color: c.textPrimary,
    fontSize: 11,
    fontWeight: '700' as const,
    textAlign: 'center' as const,
  },
  catRow: {
    gap: 4,
  },
  catTop: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
  },
  catNameWrap: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
  },
  catName: {
    color: c.textPrimary,
    fontSize: 13,
    fontWeight: '700' as const,
  },
  catPct: {
    color: c.electricBlue,
    fontSize: 13,
    fontWeight: '900' as const,
  },
  listRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.surfaceBorder,
  },
  rowEmoji: {
    fontSize: 24,
  },
  rowTitle: {
    color: c.textPrimary,
    fontSize: 14,
    fontWeight: '800' as const,
  },
  rowSub: {
    color: c.textSecondary,
    fontSize: 12,
  },
  rowVal: {
    color: c.neonLime,
    fontSize: 13,
    fontWeight: '900' as const,
  },
  resBadge: {
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 3,
    minWidth: 50,
    alignItems: 'center' as const,
  },
  resText: {
    fontSize: 10,
    fontWeight: '900' as const,
  },
  emptySmall: {
    color: c.textMuted,
    fontSize: 13,
    paddingVertical: spacing.sm,
  },
});
