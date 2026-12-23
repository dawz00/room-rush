import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { RanksModal } from '@/components/RanksModal';
import { RatingChart } from '@/components/RatingChart';
import {
  AdminBadge,
  Avatar,
  AVATAR_BG_PRESETS,
  AVATAR_SHAPES,
  Button,
  Card,
  CategoryArtwork,
  ModalSheet,
  PET_MAP,
  PET_TINT_PRESETS,
  PlayerTags,
  ProgressBar,
  RankBadge,
  Screen,
  useAvatarStyle,
  useToast,
} from '@/components/ui';
import {
  equipCosmetic,
  getCategoryStats,
  getFriendlyError,
  getMatchHistory,
  getPlayerProfile,
  getRatingHistory,
  getShopItems,
  setPetTint,
  updateProfile,
} from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import { getCached, hydrateCache, setCached } from '@/lib/cache';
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
  CosmeticItem,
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

type ProfileTab = 'stats' | 'badges' | 'history';

interface ProfileFullCache {
  stats: PlayerStats | null;
  achievements: Achievement[];
}

export default function ProfileScreen() {
  const {
    profile,
    user,
    language,
    isAdmin,
    adminModeEnabled,
    setAdminModeEnabled,
    showAdminUI,
    supabaseReady,
    refreshProfile,
    t,
  } = useAuth();
  const { showToast } = useToast();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const { shape: avatarShape, bgColor: avatarBgColor, setShape: setAvatarShape, setBgColor: setAvatarBgColor } = useAvatarStyle();
  const [activeTab, setActiveTab] = useState<ProfileTab>('stats');
  const initialFull = getCached<ProfileFullCache>('profile:full');
  const [stats, setStats] = useState<PlayerStats | null>(() => initialFull?.stats ?? null);
  const [achievements, setAchievements] = useState<Achievement[]>(() => initialFull?.achievements ?? []);
  const [history, setHistory] = useState<RatingPoint[]>(() => getCached<RatingPoint[]>('profile:rating') ?? []);
  const [categories, setCategories] = useState<CategoryStat[]>(() => getCached<CategoryStat[]>('profile:cats') ?? []);
  const [matches, setMatches] = useState<MatchHistoryRow[]>(() => getCached<MatchHistoryRow[]>('profile:hist') ?? []);
  const [ranksOpen, setRanksOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState<string | null>(null);
  const [savingPetTint, setSavingPetTint] = useState(false);
  const [shopItems, setShopItems] = useState<CosmeticItem[]>(() => getCached<CosmeticItem[]>('shop:items') ?? []);
  const [wardrobeTab, setWardrobeTab] = useState<'avatar' | 'hand' | 'pet' | 'hat' | 'frame' | 'title' | 'arena'>('avatar');

  const handleEquipSlot = async (code: string, slot: 'frame' | 'title' | 'pet' | 'hat' | 'hand' | 'arena') => {
    if (savingPetTint) return;
    setSavingPetTint(true);
    try {
      await equipCosmetic(code, slot);
      playSound('success');
      triggerHaptic('light');
      const [, nextItems] = await Promise.all([
        refreshProfile(),
        getShopItems().catch(() => null),
      ]);
      if (nextItems) {
        setShopItems(nextItems);
        setCached('shop:items', nextItems);
      }
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setSavingPetTint(false);
    }
  };

  const handleSetPetTint = async (tint: string | null) => {
    if (savingPetTint) return;
    setSavingPetTint(true);
    try {
      await setPetTint(tint);
      triggerHaptic('light');
      await refreshProfile();
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setSavingPetTint(false);
    }
  };

  const handleRemovePet = async () => {
    if (savingPetTint || !profile?.equipped_pet) return;
    setSavingPetTint(true);
    try {
      await equipCosmetic('', 'pet');
      triggerHaptic('light');
      await refreshProfile();
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setSavingPetTint(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    if (getCached<ProfileFullCache>('profile:full') === null) {
      void hydrateCache<ProfileFullCache>('profile:full').then((hydrated) => {
        if (!cancelled && hydrated) {
          setStats((prev) => prev ?? hydrated.stats ?? null);
          setAchievements((prev) => (prev.length === 0 ? hydrated.achievements ?? [] : prev));
        }
      });
    }
    if (getCached<RatingPoint[]>('profile:rating') === null) {
      void hydrateCache<RatingPoint[]>('profile:rating').then((hydrated) => {
        if (!cancelled && hydrated) {
          setHistory((prev) => (prev.length === 0 ? hydrated : prev));
        }
      });
    }
    if (getCached<CategoryStat[]>('profile:cats') === null) {
      void hydrateCache<CategoryStat[]>('profile:cats').then((hydrated) => {
        if (!cancelled && hydrated) {
          setCategories((prev) => (prev.length === 0 ? hydrated : prev));
        }
      });
    }
    if (getCached<MatchHistoryRow[]>('profile:hist') === null) {
      void hydrateCache<MatchHistoryRow[]>('profile:hist').then((hydrated) => {
        if (!cancelled && hydrated) {
          setMatches((prev) => (prev.length === 0 ? hydrated : prev));
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, []);

  const ownedAvatarDefs = useMemo(() => {
    const starterKeys = new Set(STARTER_AVATARS.map((a) => a.key));
    const unlocked = new Set(
      (profile?.unlocked_cosmetics ?? []).map((c) => c.replace(/^avatar_/, ''))
    );
    if (profile?.avatar) unlocked.add(profile.avatar);
    return AVATARS.filter((a) => starterKeys.has(a.key) || unlocked.has(a.key));
  }, [profile]);

  const handleSelectAvatar = async (avatarKey: string) => {
    if (savingAvatar || avatarKey === profile?.avatar) return;
    setSavingAvatar(avatarKey);
    try {
      await updateProfile({ avatar: avatarKey });
      playSound('success');
      triggerHaptic('light');
      await refreshProfile();
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setSavingAvatar(null);
    }
  };

  const loadAll = useCallback(async () => {
    if (!supabaseReady || !user) return;
    try {
      const [pp, rh, cs, mh, si] = await Promise.all([
        getPlayerProfile(user.id).catch(() => null),
        getRatingHistory(user.id, 30).catch(() => []),
        getCategoryStats(user.id).catch(() => []),
        getMatchHistory(user.id, 0, 15).catch(() => []),
        getShopItems().catch(() => null),
      ]);
      if (si) {
        setShopItems(si);
        setCached('shop:items', si);
      }
      if (pp) {
        const full: ProfileFullCache = {
          stats: pp.stats,
          achievements: pp.achievements ?? [],
        };
        setStats(full.stats);
        setAchievements(full.achievements);
        setCached('profile:full', full);
      }
      const safeRh = rh ?? [];
      const safeCs = cs ?? [];
      const safeMh = mh ?? [];
      setHistory(safeRh);
      setCategories(safeCs);
      setMatches(safeMh);
      setCached('profile:rating', safeRh);
      setCached('profile:cats', safeCs);
      setCached('profile:hist', safeMh);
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
  const unlockedBadgesCount = achievements.filter((a) => Boolean(a.unlocked_at)).length;
  const totalBadgesCount = achievements.length > 0 ? achievements.length : 25;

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
          size={82}
          ringColor={divisionColors[divProg.tier]}
          frameCode={profile?.equipped_frame}
          petCode={profile?.equipped_pet}
          petTint={profile?.equipped_pet_tint}
          hatCode={profile?.equipped_hat}
          handCode={profile?.equipped_hand}
          shape={avatarShape}
          bgOverride={avatarBgColor}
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
        <View style={styles.heroActionRow}>
          <Pressable
            onPress={() => {
              setCustomizeOpen(true);
              void loadAll();
            }}
            style={({ pressed }) => [
              styles.customizePill,
              pressed && { opacity: 0.82 },
            ]}
          >
            <Ionicons name="color-palette-outline" size={16} color={colors.neonLime} />
            <Text allowFontScaling={false} style={styles.customizePillText}>
              {language === 'ru' ? 'Изменить' : 'Customize'}
            </Text>
          </Pressable>
          {isAdmin ? (
            <Pressable
              onPress={() => void setAdminModeEnabled(!adminModeEnabled)}
              style={({ pressed }) => [
                styles.adminTogglePill,
                adminModeEnabled && styles.adminTogglePillActive,
                pressed && { opacity: 0.82 },
              ]}
            >
              <Ionicons
                name={adminModeEnabled ? 'shield-checkmark' : 'shield-outline'}
                size={15}
                color={adminModeEnabled ? colors.inkOnLime : colors.textSecondary}
              />
              <Text
                allowFontScaling={false}
                style={[
                  styles.adminTogglePillText,
                  adminModeEnabled && styles.adminTogglePillTextActive,
                ]}
              >
                {language === 'ru'
                  ? adminModeEnabled
                    ? 'Админ: ВКЛ'
                    : 'Админ: ВЫКЛ'
                  : adminModeEnabled
                    ? 'Admin: ON'
                    : 'Admin: OFF'}
              </Text>
            </Pressable>
          ) : null}
        </View>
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

      {/* 3-Tab Segmented Switcher */}
      <View style={styles.segment}>
        {(
          [
            { id: 'stats' as const, label: language === 'ru' ? 'Стата' : 'Stats' },
            { id: 'badges' as const, label: language === 'ru' ? 'Ачивки' : 'Badges' },
            { id: 'history' as const, label: language === 'ru' ? 'История' : 'History' },
          ]
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <Pressable
              key={tab.id}
              onPress={() => setActiveTab(tab.id)}
              style={[styles.segBtn, active && styles.segActive]}
            >
              <Text allowFontScaling style={[styles.segText, active && styles.segTextActive]}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {activeTab === 'stats' ? (
        <View style={styles.tabBody}>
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

          {/* 4 Key Stat Tiles */}
          <View style={styles.tilesGrid}>
            {[
              {
                label: t('profile.totalFound'),
                val: String(stats?.total_items_found ?? profile?.items_found ?? 0),
                icon: 'cube-outline' as const,
                color: colors.neonLime,
              },
              {
                label: t('profile.avgFindTime'),
                val: formatElapsedMs(stats?.avg_find_ms),
                icon: 'timer-outline' as const,
                color: colors.electricBlue,
              },
              {
                label: t('profile.fastestFind'),
                val: formatElapsedMs(stats?.fastest_find_ms),
                icon: 'flash-outline' as const,
                color: colors.warning,
              },
              {
                label: t('profile.accuracy'),
                val: formatPercent(stats?.accuracy),
                icon: 'locate-outline' as const,
                color: colors.success,
              },
            ].map((tile) => (
              <Card key={tile.label} style={styles.statTile}>
                <Ionicons name={tile.icon} size={18} color={tile.color} />
                <Text allowFontScaling style={styles.statTileVal}>
                  {tile.val}
                </Text>
                <Text allowFontScaling numberOfLines={1} style={styles.statTileLabel}>
                  {tile.label}
                </Text>
              </Card>
            ))}
          </View>

          {/* Best Category */}
          <Card style={styles.bestCatCard}>
            <Text allowFontScaling style={styles.statLineKey}>
              {t('profile.bestCategory')}
            </Text>
            <Text allowFontScaling style={styles.statLineVal}>
              {stats?.best_category ? t(`categories.${stats.best_category}`) : '—'}
            </Text>
          </Card>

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
                      <CategoryArtwork category={c.category} size={24} />
                      <Text allowFontScaling style={styles.catName}>
                        {t(`categories.${c.category}`)}
                      </Text>
                    </View>
                    <Text allowFontScaling style={styles.catPct}>
                      {formatPercent(c.mastery)}
                    </Text>
                  </View>
                  <ProgressBar value={c.mastery} color={colors.electricBlue} height={6} />
                </View>
              ))}
            </Card>
          ) : null}
        </View>
      ) : null}

      {activeTab === 'badges' ? (
        <View style={styles.tabBody}>
          <Card style={styles.sectionCard}>
            <View style={styles.badgesHeader}>
              <Text allowFontScaling style={styles.sectionLabel}>
                {language === 'ru' ? 'ДОСТИЖЕНИЯ И ЗАДАНИЯ' : 'ACHIEVEMENTS & TASKS'}
              </Text>
              <View style={styles.badgesCountPill}>
                <Text allowFontScaling={false} style={styles.badgesCountText}>
                  {unlockedBadgesCount}/{totalBadgesCount}
                </Text>
              </View>
            </View>
            <ProgressBar
              value={totalBadgesCount > 0 ? unlockedBadgesCount / totalBadgesCount : 0}
              color="#FFC83D"
              height={8}
            />
            {achievements.length === 0 ? (
              <Text allowFontScaling style={styles.emptySmall}>
                {language === 'ru' ? 'Пока нет достижений' : 'No achievements yet'}
              </Text>
            ) : (
              <View style={{ gap: 8, marginTop: 4 }}>
                {achievements
                  .slice()
                  .sort((a, b) => Number(Boolean(b.unlocked_at)) - Number(Boolean(a.unlocked_at)))
                  .map((a) => {
                    const unlocked = Boolean(a.unlocked_at);
                    const ownedCount = profile?.unlocked_cosmetics?.length ?? 0;
                    const winsCount = profile?.wins ?? 0;
                    const itemsCount = stats?.total_items_found ?? profile?.items_found ?? 0;
                    const bestStreak = Math.max(profile?.current_streak ?? 0, profile?.best_streak ?? 0);

                    let progCur: number | null = null;
                    let progMax: number | null = null;
                    if (a.code === 'first_win') { progCur = winsCount; progMax = 1; }
                    else if (a.code === 'wins_5') { progCur = winsCount; progMax = 5; }
                    else if (a.code === 'wins_10') { progCur = winsCount; progMax = 10; }
                    else if (a.code === 'wins_25') { progCur = winsCount; progMax = 25; }
                    else if (a.code === 'wins_50') { progCur = winsCount; progMax = 50; }
                    else if (a.code === 'items_10') { progCur = itemsCount; progMax = 10; }
                    else if (a.code === 'items_25') { progCur = itemsCount; progMax = 25; }
                    else if (a.code === 'items_50') { progCur = itemsCount; progMax = 50; }
                    else if (a.code === 'items_100') { progCur = itemsCount; progMax = 100; }
                    else if (a.code === 'items_150') { progCur = itemsCount; progMax = 150; }
                    else if (a.code === 'streak_3') { progCur = bestStreak; progMax = 3; }
                    else if (a.code === 'streak_10') { progCur = bestStreak; progMax = 10; }
                    else if (a.code === 'collector_1') { progCur = ownedCount; progMax = 1; }
                    else if (a.code === 'collector_3') { progCur = ownedCount; progMax = 3; }
                    else if (a.code === 'collector_5') { progCur = ownedCount; progMax = 5; }
                    else if (a.code === 'pet_owner') { progCur = profile?.equipped_pet ? 1 : 0; progMax = 1; }
                    else if (a.code === 'fashion_icon') {
                      progCur = (profile?.equipped_frame ? 1 : 0) + (profile?.equipped_title ? 1 : 0);
                      progMax = 2;
                    }

                    const clampedCur = progCur !== null && progMax !== null ? Math.min(progCur, progMax) : null;
                    const ratio = unlocked ? 1 : clampedCur !== null && progMax ? clampedCur / progMax : 0;

                    return (
                      <View
                        key={a.code}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 10,
                          padding: 10,
                          borderRadius: radius.md,
                          backgroundColor: unlocked ? 'rgba(255, 200, 61, 0.10)' : colors.surface2,
                          borderWidth: 1,
                          borderColor: unlocked ? '#FFC83D88' : colors.surfaceBorder,
                        }}
                      >
                        <Text style={{ fontSize: 24 }}>{a.icon || '🏅'}</Text>
                        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                            <Text allowFontScaling numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '800', flexShrink: 1 }}>
                              {a.title}
                            </Text>
                            {unlocked ? (
                              <Ionicons name="checkmark-circle" size={16} color="#FFC83D" />
                            ) : clampedCur !== null && progMax !== null ? (
                              <Text allowFontScaling={false} style={{ color: colors.textMuted, fontSize: 11, fontWeight: '800' }}>
                                {clampedCur}/{progMax}
                              </Text>
                            ) : null}
                          </View>
                          <Text allowFontScaling numberOfLines={2} style={{ color: colors.textSecondary, fontSize: 11 }}>
                            {a.description}
                          </Text>
                          {!unlocked && progMax !== null ? (
                            <ProgressBar value={ratio} color={colors.electricBlue} height={5} />
                          ) : null}
                        </View>
                      </View>
                    );
                  })}
              </View>
            )}
          </Card>
        </View>
      ) : null}

      {activeTab === 'history' ? (
        <View style={styles.tabBody}>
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
        </View>
      ) : null}

      <RanksModal
        visible={ranksOpen}
        onClose={() => setRanksOpen(false)}
        rating={rating}
      />

      <ModalSheet
        visible={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        title={language === 'ru' ? 'Гардероб' : 'Wardrobe'}
        contentStyle={{ height: '82%' }}
      >
        <View style={styles.customizePreview}>
          <Avatar
            avatarKey={profile?.avatar}
            size={84}
            ringColor={divisionColors[divProg.tier]}
            frameCode={profile?.equipped_frame}
            petCode={profile?.equipped_pet}
            petTint={profile?.equipped_pet_tint}
            hatCode={profile?.equipped_hat}
            handCode={profile?.equipped_hand}
            shape={avatarShape}
            bgOverride={avatarBgColor}
          />
        </View>

        {/* Wardrobe Category Tabs — exact 2×3 flex grid (never wraps, never jumps!) */}
        <View style={{ gap: 6 }}>
          {(
            [
              [
                { id: 'avatar' as const, label: language === 'ru' ? 'Аватар' : 'Avatar', icon: '😎', count: ownedAvatarDefs.length },
                { id: 'hand' as const, label: language === 'ru' ? 'В руку' : 'Weapon', icon: '⚔️', count: shopItems.filter((it) => it.slot === 'hand' && it.owned).length },
                { id: 'pet' as const, label: language === 'ru' ? 'Питомец' : 'Pet', icon: '🐕', count: shopItems.filter((it) => it.slot === 'pet' && it.owned).length },
              ],
              [
                { id: 'hat' as const, label: language === 'ru' ? 'Шапка' : 'Hat', icon: '🧢', count: shopItems.filter((it) => it.slot === 'hat' && it.owned).length },
                { id: 'frame' as const, label: language === 'ru' ? 'Рамка' : 'Frame', icon: '✨', count: shopItems.filter((it) => it.slot === 'frame' && it.owned).length },
                { id: 'title' as const, label: language === 'ru' ? 'Звание' : 'Title', icon: '🏷️', count: shopItems.filter((it) => it.slot === 'title' && it.owned).length },
              ],
            ] as const
          ).map((row, rowIdx) => (
            <View key={rowIdx} style={{ flexDirection: 'row', gap: 6 }}>
              {row.map((wt) => {
                const active = wardrobeTab === wt.id;
                return (
                  <Pressable
                    key={wt.id}
                    onPress={() => setWardrobeTab(wt.id)}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 4,
                      paddingHorizontal: 4,
                      paddingVertical: 8,
                      borderRadius: radius.md,
                      borderWidth: 1,
                      borderBottomWidth: 3,
                      borderColor: active ? colors.neonLime : colors.surfaceBorder,
                      backgroundColor: active ? colors.neonLime : colors.surface2,
                    }}
                  >
                    <Text style={{ fontSize: 12 }}>{wt.icon}</Text>
                    <Text
                      allowFontScaling={false}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      style={{
                        fontSize: 11,
                        fontWeight: '900',
                        color: active ? colors.inkOnLime : colors.textPrimary,
                        flexShrink: 1,
                      }}
                    >
                      {wt.label} ({wt.count})
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
          <Pressable
            onPress={() => setWardrobeTab('arena')}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              paddingVertical: 7,
              borderRadius: radius.md,
              borderWidth: 1,
              borderBottomWidth: 3,
              borderColor: wardrobeTab === 'arena' ? colors.neonLime : colors.surfaceBorder,
              backgroundColor: wardrobeTab === 'arena' ? colors.neonLime : colors.surface2,
            }}
          >
            <Text style={{ fontSize: 13 }}>🏟️</Text>
            <Text
              allowFontScaling={false}
              style={{
                fontSize: 11,
                fontWeight: '900',
                color: wardrobeTab === 'arena' ? colors.inkOnLime : colors.textPrimary,
              }}
            >
              {language === 'ru'
                ? `Арены (${shopItems.filter((it) => it.slot === 'arena' && it.owned).length})`
                : `Arenas (${shopItems.filter((it) => it.slot === 'arena' && it.owned).length})`}
            </Text>
          </Pressable>
        </View>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ gap: spacing.sm, paddingBottom: 10 }}
          showsVerticalScrollIndicator={false}
        >

        {wardrobeTab === 'avatar' ? (
          <>
            <View style={styles.avatarGrid}>
              {ownedAvatarDefs.map((a) => {
                const active = a.key === profile?.avatar;
                return (
                  <Pressable
                    key={a.key}
                    disabled={savingAvatar !== null}
                    onPress={() => void handleSelectAvatar(a.key)}
                    style={[styles.avatarPickWrap, active && styles.avatarPickActive]}
                  >
                    <Avatar
                      avatarKey={a.key}
                      size={52}
                      ringColor={active ? colors.neonLime : undefined}
                      shape={avatarShape}
                      bgOverride={avatarBgColor}
                    />
                  </Pressable>
                );
              })}
            </View>

            <Text allowFontScaling style={styles.pickerLabel}>
              {language === 'ru' ? 'Форма рамки' : 'Frame Shape'}
            </Text>
            <View style={styles.shapeRow}>
              {AVATAR_SHAPES.map((s) => {
                const active = avatarShape === s.id;
                return (
                  <Pressable
                    key={s.id}
                    onPress={() => {
                      setAvatarShape(s.id);
                      triggerHaptic('light');
                    }}
                    style={[styles.shapeBtn, active && styles.shapeBtnActive]}
                  >
                    <Text
                      allowFontScaling={false}
                      style={[styles.shapeBtnText, active && styles.shapeBtnTextActive]}
                    >
                      {language === 'ru' ? s.labelRu : s.labelEn}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text allowFontScaling style={styles.pickerLabel}>
              {language === 'ru' ? 'Фон аватара' : 'Avatar Background'}
            </Text>
            <View style={styles.bgSwatchesRow}>
              <Pressable
                onPress={() => {
                  setAvatarBgColor(null);
                  triggerHaptic('light');
                }}
                style={[
                  styles.bgSwatch,
                  styles.bgSwatchAuto,
                  avatarBgColor === null && styles.bgSwatchActive,
                ]}
              >
                <Ionicons name="refresh" size={14} color={colors.textSecondary} />
              </Pressable>
              {AVATAR_BG_PRESETS.map((preset) => {
                const active = avatarBgColor === preset.color;
                return (
                  <Pressable
                    key={preset.id}
                    onPress={() => {
                      setAvatarBgColor(preset.color);
                      triggerHaptic('light');
                    }}
                    style={[
                      styles.bgSwatch,
                      { backgroundColor: preset.color },
                      active && styles.bgSwatchActive,
                    ]}
                  />
                );
              })}
            </View>
          </>
        ) : (
          (() => {
            const slot = wardrobeTab;
            const owned = shopItems.filter((it) => it.slot === slot && it.owned);
            const equippedCode =
              slot === 'frame'
                ? profile?.equipped_frame ?? ''
                : slot === 'hat'
                  ? profile?.equipped_hat ?? ''
                  : slot === 'hand'
                    ? profile?.equipped_hand ?? ''
                    : slot === 'pet'
                      ? profile?.equipped_pet ?? ''
                      : slot === 'arena'
                        ? profile?.equipped_arena ?? ''
                        : profile?.equipped_title ?? '';

            return (
              <View style={{ gap: spacing.sm }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {/* Clear / None Tile */}
                  <Pressable
                    disabled={savingPetTint}
                    onPress={() => void handleEquipSlot('', slot)}
                    style={{
                      width: '31%',
                      minHeight: 78,
                      borderRadius: radius.md,
                      borderWidth: !equippedCode ? 2 : 1,
                      borderColor: !equippedCode ? colors.neonLime : colors.surfaceBorder,
                      backgroundColor: !equippedCode ? colors.primarySoft : colors.surface2,
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: 6,
                      gap: 4,
                    }}
                  >
                    <Ionicons
                      name="close-circle-outline"
                      size={24}
                      color={!equippedCode ? colors.neonLime : colors.textMuted}
                    />
                    <Text
                      allowFontScaling={false}
                      style={{
                        fontSize: 11,
                        fontWeight: '800',
                        color: !equippedCode ? colors.neonLime : colors.textSecondary,
                      }}
                    >
                      {language === 'ru' ? 'Без' : 'None'}
                    </Text>
                  </Pressable>

                  {owned.map((it) => {
                    const active = equippedCode === it.code;
                    const itemLabel = language === 'ru' ? it.name_ru : it.name_en;
                    return (
                      <Pressable
                        key={it.code}
                        disabled={savingPetTint}
                        onPress={() => void handleEquipSlot(active ? '' : it.code, slot)}
                        style={{
                          width: '31%',
                          minHeight: 78,
                          borderRadius: radius.md,
                          borderWidth: active ? 2 : 1,
                          borderColor: active ? colors.neonLime : colors.surfaceBorder,
                          backgroundColor: active ? colors.primarySoft : colors.surface2,
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: 6,
                          gap: 4,
                        }}
                      >
                        {active ? (
                          <View style={{ position: 'absolute', top: 4, right: 4 }}>
                            <Ionicons name="checkmark-circle" size={14} color={colors.neonLime} />
                          </View>
                        ) : null}
                        <Text style={{ fontSize: 28 }}>{it.icon || '✨'}</Text>
                        <Text
                          allowFontScaling={false}
                          numberOfLines={2}
                          style={{
                            fontSize: 10,
                            fontWeight: '800',
                            color: active ? colors.neonLime : colors.textPrimary,
                            textAlign: 'center',
                          }}
                        >
                          {itemLabel}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {owned.length === 0 ? (
                  <Text allowFontScaling style={{ color: colors.textMuted, fontSize: 12, textAlign: 'center', paddingVertical: 8 }}>
                    {language === 'ru'
                      ? 'В этом разделе пока пусто — загляните в Магазин!'
                      : 'Nothing owned here yet — visit the Shop!'}
                  </Text>
                ) : null}

                {slot === 'pet' && profile?.equipped_pet && PET_MAP[profile.equipped_pet] ? (
                  <View style={{ gap: 6, marginTop: 4 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <Text allowFontScaling style={styles.pickerLabel}>
                        {language === 'ru' ? 'Цвет ауры питомца' : 'Pet Aura Color'}
                      </Text>
                      <Pressable disabled={savingPetTint} onPress={() => void handleRemovePet()} hitSlop={8}>
                        <Text allowFontScaling={false} style={{ color: colors.error, fontSize: 11, fontWeight: '800' }}>
                          {language === 'ru' ? 'Убрать' : 'Remove'}
                        </Text>
                      </Pressable>
                    </View>
                    <View style={styles.bgSwatchesRow}>
                      <Pressable
                        disabled={savingPetTint}
                        onPress={() => void handleSetPetTint(null)}
                        style={[
                          styles.bgSwatch,
                          styles.bgSwatchAuto,
                          !profile.equipped_pet_tint && styles.bgSwatchActive,
                        ]}
                      >
                        <Ionicons name="refresh" size={14} color={colors.textSecondary} />
                      </Pressable>
                      {PET_TINT_PRESETS.map((preset) => {
                        const active = profile.equipped_pet_tint === preset.color;
                        return (
                          <Pressable
                            key={preset.id}
                            disabled={savingPetTint}
                            onPress={() => void handleSetPetTint(preset.color)}
                            style={[
                              styles.bgSwatch,
                              { backgroundColor: preset.color },
                              active && styles.bgSwatchActive,
                            ]}
                          />
                        );
                      })}
                    </View>
                  </View>
                ) : null}
              </View>
            );
          })()
        )}
        </ScrollView>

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
  flex: { flex: 1, minWidth: 0 },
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
  heroCardClean: {
    borderWidth: 0,
    borderBottomWidth: 0,
    backgroundColor: 'transparent',
    paddingVertical: spacing.sm,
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
  heroActionRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    flexWrap: 'wrap' as const,
    gap: spacing.xs,
    marginTop: spacing.sm,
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
  },
  adminTogglePill: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    backgroundColor: c.surface2,
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: c.surfaceBorder,
    borderRadius: radius.full,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  adminTogglePillActive: {
    backgroundColor: c.neonLime,
    borderColor: c.neonLime,
  },
  adminTogglePillText: {
    color: c.textSecondary,
    fontSize: 12,
    fontWeight: '900' as const,
  },
  adminTogglePillTextActive: {
    color: c.inkOnLime,
  },
  customizePillClean: {
    borderBottomWidth: 1,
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
  avatarPickWrap: {
    borderRadius: 32,
    padding: 2,
  },
  avatarPickActive: {
    transform: [{ scale: 1.06 }],
  },
  customizePreview: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingVertical: spacing.xs,
  },
  pickerLabel: {
    color: c.textSecondary,
    fontSize: 11,
    fontWeight: '900' as const,
    letterSpacing: 0.8,
    textTransform: 'uppercase' as const,
    marginTop: spacing.xs,
  },
  shapeRow: {
    flexDirection: 'row' as const,
    gap: spacing.xs,
  },
  shapeBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: radius.sm,
    backgroundColor: c.surface2,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  shapeBtnActive: {
    backgroundColor: c.primarySoft,
    borderColor: c.neonLime,
  },
  shapeBtnText: {
    color: c.textSecondary,
    fontSize: 12,
    fontWeight: '800' as const,
  },
  shapeBtnTextActive: {
    color: c.neonLime,
  },
  bgSwatchesRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: spacing.sm,
    alignItems: 'center' as const,
    paddingBottom: spacing.xs,
  },
  bgSwatch: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  bgSwatchAuto: {
    backgroundColor: c.surface2,
    borderColor: c.surfaceBorder,
  },
  bgSwatchActive: {
    borderColor: c.neonLime,
    transform: [{ scale: 1.1 }],
  },
  adminBtn: {
    marginTop: spacing.xs,
    width: '100%' as const,
  },
  segment: {
    flexDirection: 'row' as const,
    backgroundColor: c.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: c.surfaceBorder,
    padding: 3,
  },
  segBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: radius.sm,
    alignItems: 'center' as const,
  },
  segActive: {
    backgroundColor: c.neonLime,
  },
  segText: {
    color: c.textSecondary,
    fontSize: 13,
    fontWeight: '800' as const,
  },
  segTextActive: {
    color: c.inkOnLime,
  },
  tabBody: {
    gap: spacing.md,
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
  tilesGrid: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: spacing.sm,
  },
  statTile: {
    width: '48.2%' as const,
    alignItems: 'center' as const,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    gap: 4,
  },
  statTileVal: {
    color: c.textPrimary,
    fontSize: 18,
    fontWeight: '900' as const,
  },
  statTileLabel: {
    color: c.textMuted,
    fontSize: 10,
    fontWeight: '800' as const,
    letterSpacing: 0.4,
    textAlign: 'center' as const,
  },
  bestCatCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingVertical: spacing.md,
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
  badgesHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
  },
  badgesCountPill: {
    backgroundColor: c.primarySoft,
    borderColor: c.neonLime,
    borderWidth: 1,
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  badgesCountText: {
    color: c.neonLime,
    fontSize: 11,
    fontWeight: '900' as const,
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
  statLineKey: {
    color: c.textSecondary,
    fontSize: 13,
    fontWeight: '700' as const,
  },
  statLineVal: {
    color: c.textPrimary,
    fontSize: 14,
    fontWeight: '900' as const,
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
