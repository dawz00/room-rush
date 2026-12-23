import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { ARENA_ORDER, ArenaHeroCard, resolveArenaTheme } from '@/components/ArenaHeroCard';
import { ArenaStage } from '@/components/ArenaStage';
import { HOW_TO_PLAY_KEY, HowToPlayModal } from '@/components/HowToPlayModal';
import { InstallAppBanner, InstallGuideModal } from '@/components/InstallAppBanner';
import { ModePickerModal } from '@/components/ModePickerModal';
import { RanksModal } from '@/components/RanksModal';
import { ThemePickerModal } from '@/components/ThemePickerModal';
import {
  AdminBadge,
  ALL_CATEGORIES,
  Avatar,
  Button,
  Card,
  CategoryArtwork,
  ModalSheet,
  RankBadge,
  Screen,
  useToast,
} from '@/components/ui';
import { APP_NAME, APP_VERSION, MODE_LIST } from '@/config/app';
import { trackEvent } from '@/lib/analytics';
import {
  createLobby,
  getActiveMatch,
  getFriendlyError,
  getMyInvites,
  joinLobby,
  respondInvite,
  startBotMatch,
} from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import { getDivisionProgress } from '@/lib/gameRules';
import { useProgressionUnlocked } from '@/lib/progression';
import { useUserRealtime } from '@/lib/realtime';
import type { Category, Invite, Mode, RankTier } from '@/lib/types';

import { radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

export default function HomeScreen() {
  const {
    profile,
    user,
    language,
    unreadCount,
    showAdminUI,
    supabaseReady,
    t,
    refreshNotifications,
  } = useAuth();
  const { showToast } = useToast();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);

  const [selectedMode, setSelectedMode] = useState<Mode>('1v1');
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [playModeOpen, setPlayModeOpen] = useState(false);
  const [themePickerOpen, setThemePickerOpen] = useState(false);
  const [ranksOpen, setRanksOpen] = useState(false);
  const [previewTier, setPreviewTier] = useState<RankTier | null>(null);
  const [startingFirstBot, setStartingFirstBot] = useState(false);
  const unlocked = useProgressionUnlocked(profile, showAdminUI);
  const [howToPlayOpen, setHowToPlayOpen] = useState(false);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const [friendsModalOpen, setFriendsModalOpen] = useState(false);
  const [createModeOpen, setCreateModeOpen] = useState(false);
  const [lobbyMode, setLobbyMode] = useState<Mode>('1v1');
  const [selectedCats, setSelectedCats] = useState<Category[]>(() => [...ALL_CATEGORIES]);
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);

  // Show visual How-to-Play guide ONCE automatically after login/registration
  useEffect(() => {
    if (!profile?.id) return;
    let mounted = true;
    const tId = setTimeout(() => {
      void AsyncStorage.getItem(HOW_TO_PLAY_KEY).then((val) => {
        if (mounted && val !== 'true') {
          setHowToPlayOpen(true);
        }
      });
    }, 350);
    return () => {
      mounted = false;
      clearTimeout(tId);
    };
  }, [profile?.id]);
  const [creating, setCreating] = useState(false);

  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);
  const [invites, setInvites] = useState<Invite[]>([]);

  const loadHomeData = useCallback(async () => {
    if (!supabaseReady || !user) return;
    try {
      const [active, myInvites] = await Promise.all([
        getActiveMatch().catch(() => null),
        getMyInvites().catch(() => []),
      ]);
      setActiveMatchId(active);
      setInvites(myInvites ?? []);
    } catch {
      // Keep UI calm if background home sync fails
    }
  }, [supabaseReady, user]);


  useFocusEffect(
    useCallback(() => {
      void loadHomeData();
      void refreshNotifications();
    }, [loadHomeData, refreshNotifications])
  );

  useUserRealtime(user?.id, (event) => {
    if (event === 'invite' || event === 'matched') {
      void loadHomeData();
    }
  });

  const handleStartMatchmaking = (mode: Mode) => {
    setPlayModeOpen(false);
    trackEvent('play_now_mode_selected', { mode });
    router.push({ pathname: '/matchmaking', params: { mode } });
  };

  const LOCATION_PRESETS: {
    id: 'all' | 'room' | 'office';
    labelEn: string;
    labelRu: string;
    categories: Category[];
  }[] = [
    {
      id: 'all',
      labelEn: '🏠 Home (All)',
      labelRu: '🏠 Дома (всё)',
      categories: [...ALL_CATEGORIES],
    },
    {
      id: 'room',
      labelEn: '🛏 My Room',
      labelRu: '🛏 В комнате',
      categories: ['bedroom', 'living_room', 'electronics', 'accessories'],
    },
    {
      id: 'office',
      labelEn: '💼 Office',
      labelRu: '💼 Офис',
      categories: ['office', 'electronics', 'accessories', 'storage'],
    },
  ];

  const isPresetActive = (presetCats: Category[]) =>
    presetCats.length === selectedCats.length &&
    presetCats.every((c) => selectedCats.includes(c));

  const toggleCategory = (cat: Category) => {
    setSelectedCats((prev) => {
      if (prev.includes(cat)) {
        if (prev.length <= 1) return prev;
        return prev.filter((c) => c !== cat);
      }
      return [...prev, cat];
    });
  };

  const handleCreateLobby = async () => {
    setCreateModeOpen(false);
    setCreating(true);
    try {
      const catsArg =
        selectedCats.length > 0 && selectedCats.length < ALL_CATEGORIES.length
          ? selectedCats
          : undefined;
      const res = await createLobby(lobbyMode, true, catsArg);
      trackEvent('lobby_created', { mode: lobbyMode });
      router.push({ pathname: '/lobby/[id]', params: { id: res.match_id } });
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinByCode = async () => {
    const code = joinCode.trim().toUpperCase();
    if (!code) return;
    setJoining(true);
    try {
      const res = await joinLobby(code);
      setFriendsModalOpen(false);
      setJoinCode('');
      router.push({ pathname: '/lobby/[id]', params: { id: res.match_id } });
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setJoining(false);
    }
  };

  const handleInviteResponse = async (invite: Invite, accept: boolean) => {
    try {
      const res = await respondInvite(invite.id, accept);
      setInvites((cur) => cur.filter((i) => i.id !== invite.id));
      if (accept && res?.match_id) {
        router.push({ pathname: '/lobby/[id]', params: { id: res.match_id } });
      }
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    }
  };

  const ROOM_CATEGORIES: Category[] = ['kitchen', 'living_room', 'bedroom', 'bathroom', 'office'];
  const ITEM_CATEGORIES: Category[] = ['cleaning', 'electronics', 'accessories', 'storage'];

  const totalMatches = (profile?.wins ?? 0) + (profile?.losses ?? 0) + (profile?.draws ?? 0);
  const winRatePct = totalMatches > 0 ? Math.round(((profile?.wins ?? 0) / totalMatches) * 100) : null;
  const winRateLabel = winRatePct !== null ? `${winRatePct}%` : '—';
  const winRateColor =
    winRatePct === null
      ? colors.textSecondary
      : winRatePct >= 50
        ? colors.success
        : colors.warning;

  const curRating = profile?.rating ?? 1000;
  const curTier = getDivisionProgress(curRating).tier;
  const displayTier = showAdminUI && previewTier ? previewTier : curTier;
  const resolvedArena = resolveArenaTheme(
    displayTier,
    previewTier ? null : profile?.equipped_arena,
    !unlocked && !previewTier
  );
  const activeArena = resolvedArena.theme;

  return (
    <View style={[styles.flex, { backgroundColor: colors.bg }]}>
      <ArenaStage arena={activeArena} bgColor={colors.bg} />
      <Screen scroll style={styles.transparentScreen} contentStyle={styles.content}>

      {/* Top Player Bar */}
      <View style={styles.topBar}>
        <View style={styles.playerChip}>
          <Pressable onPress={() => router.push('/(tabs)/profile')}>
            <Avatar
              avatarKey={profile?.avatar}
              size={42}
              frameCode={profile?.equipped_frame}
              petCode={profile?.equipped_pet}
              petTint={profile?.equipped_pet_tint}
              hatCode={profile?.equipped_hat}
              handCode={profile?.equipped_hand}
            />
          </Pressable>
          <View style={styles.playerMeta}>
            <View style={styles.handleRow}>
              <Pressable onPress={() => router.push('/(tabs)/profile')} style={styles.handleBtn}>
                <Text allowFontScaling numberOfLines={1} style={styles.handle}>
                  @{profile?.username ?? 'guest'}
                </Text>
              </Pressable>
              {showAdminUI ? (
                <AdminBadge compact onPress={() => router.push('/admin')} />
              ) : null}
            </View>
            <Pressable onPress={() => router.push('/(tabs)/profile')}>
              <RankBadge
                tier={profile?.rank_tier ?? 'rookie'}
                rating={profile?.rating ?? 1000}
                size="sm"
                label={t(`divisions.${profile?.rank_tier ?? 'rookie'}`)}
              />
            </Pressable>
          </View>
        </View>

        <View style={styles.topIcons}>
          <Pressable
            onPress={() => setThemePickerOpen(true)}
            style={styles.iconBtn}
            accessibilityLabel={language === 'ru' ? 'Оформление' : 'Appearance'}
          >
            <Ionicons name="color-palette-outline" size={21} color={colors.neonLime} />
          </Pressable>
          <Pressable
            onPress={() => router.push('/notifications')}
            style={styles.iconBtn}
            accessibilityLabel={t('notifications.title')}
          >
            <Ionicons name="notifications-outline" size={22} color={colors.textPrimary} />
            {unreadCount > 0 ? (
              <View style={styles.badge}>
                <Text allowFontScaling={false} style={styles.badgeText}>
                  {unreadCount > 9 ? '9+' : unreadCount}
                </Text>
              </View>
            ) : null}
          </Pressable>
          <Pressable
            onPress={() => router.push('/settings')}
            style={styles.iconBtn}
            accessibilityLabel={t('profile.settings')}
          >
            <Ionicons name="settings-outline" size={22} color={colors.textPrimary} />
          </Pressable>
        </View>
      </View>

      <InstallAppBanner />

      {!supabaseReady ? (
        <Card accentColor={colors.warning} style={styles.noticeCard}>
          <Ionicons name="cloud-offline-outline" size={18} color={colors.warning} />
          <Text allowFontScaling style={styles.noticeText}>
            {t('common.connectSupabase')}
          </Text>
        </Card>
      ) : null}

      {/* Rejoin Active Match Banner */}
      {activeMatchId ? (
        <Pressable
          onPress={() => router.push({ pathname: '/match/[id]', params: { id: activeMatchId } })}
          style={styles.rejoinBanner}
        >
          <View style={styles.rejoinDot} />
          <View style={styles.flex}>
            <Text allowFontScaling style={styles.rejoinTitle}>
              {t('home.rejoinMatch')}
            </Text>
            <Text allowFontScaling style={styles.rejoinSub}>
              {t('home.rejoinSub')}
            </Text>
          </View>
          <Ionicons name="arrow-forward-circle" size={28} color={colors.bg} />
        </Pressable>
      ) : null}

      {/* Pending Invites */}
      {invites.length > 0 ? (
        <View style={styles.invitesWrap}>
          <Text allowFontScaling style={styles.sectionLabel}>
            {t('home.pendingInvites')}
          </Text>
          {invites.map((inv) => (
            <Card key={inv.id} accentColor={colors.electricBlue} style={styles.inviteCard}>
              <View style={styles.inviteRow}>
                <Avatar avatarKey={inv.from.avatar} size={36} />
                <Text allowFontScaling style={styles.inviteText}>
                  {t('home.invitedYou', {
                    name: `@${inv.from.username}`,
                    mode: t(`modes.${inv.mode}Short`),
                  })}
                </Text>
              </View>
              <View style={styles.inviteActions}>
                <Button
                  title={t('common.accept')}
                  size="sm"
                  onPress={() => void handleInviteResponse(inv, true)}
                  style={styles.flex}
                />
                <Button
                  title={t('common.decline')}
                  variant="secondary"
                  size="sm"
                  onPress={() => void handleInviteResponse(inv, false)}
                  style={styles.flex}
                />
              </View>
            </Card>
          ))}
        </View>
      ) : null}

      {/* Top Arena Plaque: Current Arena + Progress to Next Arena */}
      <ArenaHeroCard
        rating={curRating}
        language={language}
        equippedArena={profile?.equipped_arena}
        isTraining={!unlocked}
        previewTier={showAdminUI ? previewTier : null}
        showAdminSwitcher={showAdminUI}
        onStepPreview={(delta: -1 | 1) => {
          const idx = ARENA_ORDER.indexOf(displayTier);
          const nextIdx = (idx + delta + ARENA_ORDER.length) % ARENA_ORDER.length;
          const nextTier = ARENA_ORDER[nextIdx];
          setPreviewTier(nextTier === curTier ? null : nextTier);
        }}
        onPress={() => setRanksOpen(true)}
      />

      {/* Side-by-side Quick Cards: Daily Rush & Play with Friends */}
      <View style={styles.upperCards}>
        <View style={styles.quickCardsRow}>
          <Pressable
            onPress={() => router.push('/daily')}
            style={({ pressed }) => [styles.quickCardPress, pressed && styles.pressed]}
          >
            <Card accentColor={colors.electricBlue} style={styles.quickCard}>
              <View style={[styles.quickIcon, { backgroundColor: colors.accentSoft }]}>
                <Ionicons name="flame" size={20} color={colors.electricBlue} />
              </View>
              <Text allowFontScaling numberOfLines={1} style={styles.quickTitle}>
                {t('home.dailyChallenge')}
              </Text>
              <Text allowFontScaling numberOfLines={1} style={styles.quickSub}>
                {language === 'ru' ? '1 задание в день' : '1 quest daily'}
              </Text>
            </Card>
          </Pressable>

          <Pressable
            onPress={() => setFriendsModalOpen(true)}
            style={({ pressed }) => [styles.quickCardPress, pressed && styles.pressed]}
          >
            <Card style={styles.quickCard}>
              <View style={[styles.quickIcon, { backgroundColor: 'rgba(79,124,255,0.18)' }]}>
                <Ionicons name="people" size={20} color={colors.electricBlue} />
              </View>
              <Text allowFontScaling numberOfLines={1} style={styles.quickTitle}>
                {t('home.playWithFriends')}
              </Text>
              <Text allowFontScaling numberOfLines={1} style={styles.quickSub}>
                {language === 'ru' ? 'Лобби · Код' : 'Lobby · Code'}
              </Text>
            </Card>
          </Pressable>
        </View>

        {/* Compact Stats Strip: Wins | Streak | Win Rate */}
        <View style={styles.statsRow}>
          <Card style={styles.statBox}>
            <Text allowFontScaling style={styles.statValue}>
              {profile?.wins ?? 0}
            </Text>
            <Text allowFontScaling numberOfLines={1} style={styles.statLabel}>
              {t('home.wins')}
            </Text>
          </Card>
          <Card style={styles.statBox}>
            <Text allowFontScaling style={[styles.statValue, { color: colors.warning }]}>
              {profile?.current_streak ?? 0}
            </Text>
            <Text allowFontScaling numberOfLines={1} style={styles.statLabel}>
              {t('home.streak')}
            </Text>
          </Card>
          <Card style={styles.statBox}>
            <Text
              allowFontScaling
              numberOfLines={1}
              style={[styles.statValue, { color: winRateColor }]}
            >
              {winRateLabel}
            </Text>
            <Text allowFontScaling numberOfLines={1} style={styles.statLabel}>
              {language === 'ru' ? 'ПОБЕДЫ %' : 'WIN RATE'}
            </Text>
          </Card>
        </View>
      </View>

      {/* Lower-Middle Thumb Zone over the subtle full-tab ArenaStage */}
      <View style={styles.thumbZone}>
        {(() => {
          const handleFirstBotMatch = async () => {
            if (startingFirstBot) return;
            setStartingFirstBot(true);
            try {
              const res = await startBotMatch('1v1');
              router.replace({ pathname: '/match/[id]', params: { id: res.match_id } });
            } catch (err) {
              setStartingFirstBot(false);
              showToast(getFriendlyError(err, language), 'error');
            }
          };

          return (
            <>
              {!unlocked ? (
                <Text allowFontScaling style={styles.unlockHint}>
                  {language === 'ru'
                    ? 'Сыграй 1 быстрый матч с ботом, чтобы открыть Магазин, Ранги и Клубы!'
                    : 'Play 1 quick match vs bot to unlock Shop, Ranks & Clubs!'}
                </Text>
              ) : (
                <View style={styles.modeBadgesRow}>
                  {(['1v1', '2v2', 'ffa3', 'ffa4'] as Mode[]).map((m) => {
                    const active = m === selectedMode;
                    return (
                      <Pressable
                        key={m}
                        onPress={() => {
                          setSelectedMode(m);
                          setLobbyMode(m);
                        }}
                        style={({ pressed }) => [
                          styles.modeChip,
                          active && styles.modeChipPrimary,
                          pressed && styles.pressed,
                        ]}
                      >
                        {active ? (
                          <Ionicons name="checkmark" size={12} color={colors.inkOnLime} />
                        ) : null}
                        <Text
                          allowFontScaling={false}
                          style={[styles.modeChipText, active && styles.modeChipTextPrimary]}
                        >
                          {t(`modes.${m}Short`)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}

              <Button
                title={
                  !unlocked
                    ? language === 'ru' ? '🧪 ПЕРВЫЙ МАТЧ (С БОТОМ)' : '🧪 FIRST MATCH (VS BOT)'
                    : t('home.playNow')
                }
                subtitle={
                  !unlocked
                    ? language === 'ru' ? 'Тренировочная арена · без рейтинга' : 'Training Camp · unranked'
                    : `${t('home.playNowSub')} · ${t(`modes.${selectedMode}Short`)}`
                }
                size="xl"
                loading={startingFirstBot}
                onPress={() =>
                  !unlocked ? void handleFirstBotMatch() : handleStartMatchmaking(selectedMode)
                }
                leftIcon={<Ionicons name="flash" size={28} color={colors.inkOnLime} />}
                style={{
                  ...styles.playBtn,
                  borderWidth: 2,
                  borderBottomWidth: 5,
                  borderColor: activeArena.accent,
                  shadowColor: activeArena.accent,
                  shadowOpacity: 0.45,
                  shadowRadius: 14,
                  shadowOffset: { width: 0, height: 4 },
                }}
              />
            </>
          );
        })()}

        <View style={styles.catToggleWrap}>
          <Pressable
            onPress={() => setCategoriesOpen(true)}
            style={({ pressed }) => [
              styles.catToggleChip,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons name="options-outline" size={14} color={colors.neonLime} />
            <Text allowFontScaling style={styles.catToggleText}>
              {language === 'ru'
                ? `Категории (${selectedCats.length}/${ALL_CATEGORIES.length})`
                : `Categories (${selectedCats.length}/${ALL_CATEGORIES.length})`}
            </Text>
            <Ionicons name="chevron-up" size={14} color={colors.textSecondary} />
          </Pressable>
        </View>

        <Text allowFontScaling={false} style={styles.versionFooter}>
          {APP_NAME} · v{APP_VERSION}
        </Text>
      </View>

      {/* Categories Selector Sheet (Presets + Rooms + Item Types) */}
      <ModalSheet
        visible={categoriesOpen}
        onClose={() => setCategoriesOpen(false)}
        title={language === 'ru' ? 'Выбор категорий' : 'Choose Categories'}
      >
        <View style={styles.catHeaderRow}>
          <Text allowFontScaling style={styles.sectionLabel}>
            {language === 'ru' ? 'Быстрые наборы (где ты сейчас)' : 'Quick Presets (Where are you?)'}
          </Text>
          <Pressable
            onPress={() => setSelectedCats([...ALL_CATEGORIES])}
            style={styles.resetChip}
          >
            <Text allowFontScaling style={styles.resetChipText}>
              {t('lobby.categoriesReset')}
            </Text>
          </Pressable>
        </View>
        <View style={styles.presetRow}>
          {LOCATION_PRESETS.map((preset) => {
            const active = isPresetActive(preset.categories);
            return (
              <Pressable
                key={preset.id}
                onPress={() => setSelectedCats([...preset.categories])}
                style={[styles.presetCard, active && styles.presetCardActive]}
              >
                <Text
                  allowFontScaling={false}
                  style={[styles.presetCardText, active && styles.presetCardTextActive]}
                >
                  {language === 'ru' ? preset.labelRu : preset.labelEn}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.joinDivider} />

        <Text allowFontScaling style={styles.sectionLabel}>
          {language === 'ru' ? 'Комнаты' : 'Rooms'}
        </Text>
        <View style={styles.catGrid}>
          {ROOM_CATEGORIES.map((cat) => {
            const active = selectedCats.includes(cat);
            return (
              <Pressable
                key={cat}
                onPress={() => toggleCategory(cat)}
                style={[styles.catChip, active && styles.catChipActive]}
              >
                <CategoryArtwork category={cat} size={14} showFrame={false} />
                <Text
                  allowFontScaling
                  style={[styles.catChipText, active && styles.catChipTextActive]}
                >
                  {t(`categories.${cat}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text allowFontScaling style={[styles.sectionLabel, { marginTop: spacing.xs }]}>
          {language === 'ru' ? 'Вещи и зоны' : 'Items & Zones'}
        </Text>
        <View style={styles.catGrid}>
          {ITEM_CATEGORIES.map((cat) => {
            const active = selectedCats.includes(cat);
            return (
              <Pressable
                key={cat}
                onPress={() => toggleCategory(cat)}
                style={[styles.catChip, active && styles.catChipActive]}
              >
                <CategoryArtwork category={cat} size={14} showFrame={false} />
                <Text
                  allowFontScaling
                  style={[styles.catChipText, active && styles.catChipTextActive]}
                >
                  {t(`categories.${cat}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Button
          title={language === 'ru' ? 'Готово' : 'Done'}
          size="md"
          onPress={() => setCategoriesOpen(false)}
          style={{ marginTop: spacing.sm }}
        />
      </ModalSheet>


      {/* Mode Picker for Quick Match */}
      <ModePickerModal
        visible={playModeOpen}
        onClose={() => setPlayModeOpen(false)}
        onSelect={handleStartMatchmaking}
        selectedMode={selectedMode}
      />

      {/* Play with Friends sheet */}
      <ModalSheet
        visible={friendsModalOpen}
        onClose={() => setFriendsModalOpen(false)}
        title={t('home.playWithFriends')}
      >
        <Button
          title={t('home.createLobby')}
          size="lg"
          loading={creating}
          leftIcon={<Ionicons name="add-circle-outline" size={20} color={colors.inkOnLime} />}
          onPress={() => {
            setFriendsModalOpen(false);
            setCreateModeOpen(true);
          }}
        />
        <View style={styles.joinDivider} />
        <Text allowFontScaling style={styles.sectionLabel}>
          {t('home.joinByCode')}
        </Text>
        <View style={styles.joinRow}>
          <TextInput
            value={joinCode}
            onChangeText={(v) => setJoinCode(v.toUpperCase())}
            placeholder={t('home.joinCodePlaceholder')}
            placeholderTextColor={colors.textMuted}
            autoCapitalize="characters"
            maxLength={10}
            style={styles.codeInput}
          />
          <Button
            title={t('home.join')}
            variant="blue"
            loading={joining}
            onPress={() => void handleJoinByCode()}
          />
        </View>
      </ModalSheet>

      {/* Create Lobby Sheet with Mode + "In My Home" Category Filter */}
      <ModalSheet
        visible={createModeOpen}
        onClose={() => setCreateModeOpen(false)}
        title={t('home.createLobby')}
      >
        <Text allowFontScaling style={styles.sectionLabel}>
          {t('modes.selectTitle')}
        </Text>
        <View style={styles.lobbyModeRow}>
          {MODE_LIST.map((m) => {
            const active = m.id === lobbyMode;
            return (
              <Pressable
                key={m.id}
                onPress={() => setLobbyMode(m.id)}
                style={[styles.lobbyModePill, active && styles.lobbyModePillActive]}
              >
                <Text allowFontScaling={false} style={styles.lobbyModeIcon}>
                  {m.icon}
                </Text>
                <Text
                  allowFontScaling={false}
                  style={[styles.lobbyModeText, active && styles.lobbyModeTextActive]}
                >
                  {t(m.shortKey)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.catHeaderRow}>
          <Text allowFontScaling style={styles.sectionLabel}>
            {t('lobby.categoriesTitle')}
          </Text>
          <Pressable
            onPress={() => setSelectedCats([...ALL_CATEGORIES])}
            style={styles.resetChip}
          >
            <Text allowFontScaling style={styles.resetChipText}>
              {t('lobby.categoriesReset')}
            </Text>
          </Pressable>
        </View>
        <Text allowFontScaling style={styles.catHint}>
          {t('lobby.categoriesHint')}
        </Text>
        <View style={styles.presetRow}>
          {LOCATION_PRESETS.map((preset) => {
            const active = isPresetActive(preset.categories);
            return (
              <Pressable
                key={preset.id}
                onPress={() => setSelectedCats([...preset.categories])}
                style={[styles.presetChip, active && styles.presetChipActive]}
              >
                <Text
                  allowFontScaling={false}
                  style={[styles.presetChipText, active && styles.presetChipTextActive]}
                >
                  {language === 'ru' ? preset.labelRu : preset.labelEn}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.catGrid}>
          {ALL_CATEGORIES.map((cat) => {
            const active = selectedCats.includes(cat);
            return (
              <Pressable
                key={cat}
                onPress={() => toggleCategory(cat)}
                style={[styles.catChip, active && styles.catChipActive]}
              >
                <CategoryArtwork category={cat} size={15} showFrame={false} />
                <Text
                  allowFontScaling
                  style={[styles.catChipText, active && styles.catChipTextActive]}
                >
                  {t(`categories.${cat}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Button
          title={t('home.createLobby')}
          size="lg"
          loading={creating}
          onPress={() => void handleCreateLobby()}
          style={styles.createLobbyBtn}
        />
      </ModalSheet>

      {/* Appearance & Theme Picker */}
      <ThemePickerModal
        visible={themePickerOpen}
        onClose={() => setThemePickerOpen(false)}
      />

      <HowToPlayModal
        visible={howToPlayOpen}
        onClose={() => setHowToPlayOpen(false)}
        onOpenInstallGuide={() => setInstallGuideOpen(true)}
      />

      <InstallGuideModal
        visible={installGuideOpen}
        onClose={() => setInstallGuideOpen(false)}
      />

      <RanksModal
        visible={ranksOpen}
        onClose={() => setRanksOpen(false)}
        rating={profile?.rating ?? 1000}
      />
    </Screen>
    </View>
  );

}

const makeStyles = (c: PaletteColors) => ({
  content: {
    flexGrow: 1,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  flex: { flex: 1 },
  topBar: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: spacing.sm,
  },
  playerChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    flex: 1,
  },
  playerMeta: {
    gap: 3,
    flexShrink: 1,
  },
  handleRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
  },
  handleBtn: {
    flexShrink: 1,
  },
  handle: {
    color: c.textPrimary,
    fontSize: 15,
    fontWeight: '900' as const,
  },
  topIcons: {
    flexDirection: 'row' as const,
    gap: spacing.xs,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  badge: {
    position: 'absolute' as const,
    top: -2,
    right: -2,
    backgroundColor: c.error,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: 4,
  },
  badgeText: {
    color: c.pureWhite,
    fontSize: 10,
    fontWeight: '900' as const,
  },
  noticeCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    padding: spacing.md,
    backgroundColor: 'rgba(242,181,90,0.1)',
  },
  noticeText: {
    color: c.warning,
    fontSize: 13,
    fontWeight: '600' as const,
    flex: 1,
  },
  rejoinBanner: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.md,
    backgroundColor: c.electricBlue,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  rejoinDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: c.neonLime,
  },
  rejoinTitle: {
    color: c.pureWhite,
    fontSize: 14,
    fontWeight: '900' as const,
    letterSpacing: 0.5,
  },
  rejoinSub: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 12,
    fontWeight: '600' as const,
  },
  invitesWrap: {
    gap: spacing.sm,
  },
  sectionLabel: {
    color: c.textSecondary,
    fontSize: 11,
    fontWeight: '900' as const,
    letterSpacing: 1,
    textTransform: 'uppercase' as const,
  },
  inviteCard: {
    gap: spacing.sm,
    padding: spacing.md,
  },
  inviteRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
  },
  inviteText: {
    color: c.textPrimary,
    fontSize: 14,
    fontWeight: '700' as const,
    flex: 1,
  },
  inviteActions: {
    flexDirection: 'row' as const,
    gap: spacing.sm,
  },
  transparentScreen: {
    backgroundColor: 'transparent' as const,
  },
  upperCards: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  quickCardsRow: {
    flexDirection: 'row' as const,
    gap: spacing.sm,
  },
  quickCardPress: {
    flex: 1,
    minWidth: 0,
  },
  quickCard: {
    padding: spacing.md,
    gap: 4,
    alignItems: 'flex-start' as const,
  },
  quickIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginBottom: 2,
  },
  quickTitle: {
    color: c.textPrimary,
    fontSize: 13,
    fontWeight: '900' as const,
  },
  quickSub: {
    color: c.textSecondary,
    fontSize: 11,
    fontWeight: '600' as const,
  },
  unlockHint: {
    color: c.textSecondary,
    fontSize: 12,
    textAlign: 'center' as const,
    marginBottom: 4,
  },
  presetCard: {
    flex: 1,
    backgroundColor: c.surface,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: c.surfaceBorder,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  presetCardActive: {
    borderColor: c.neonLime,
    backgroundColor: c.primarySoft,
  },
  presetCardText: {
    color: c.textSecondary,
    fontSize: 12,
    fontWeight: '800' as const,
    textAlign: 'center' as const,
  },
  presetCardTextActive: {
    color: c.neonLime,
    fontWeight: '900' as const,
  },
  thumbZone: {

    marginTop: 'auto' as const,
    alignItems: 'stretch' as const,
    gap: spacing.sm,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xs,
  },
  heroKicker: {
    color: c.neonLime,
    fontSize: 14,
    fontWeight: '900' as const,
    letterSpacing: 3.5,
    textAlign: 'center' as const,
  },
  playBtn: {
    width: '100%' as const,
    minHeight: 84,
  },
  modeBadgesRow: {
    flexDirection: 'row' as const,
    justifyContent: 'center' as const,
    flexWrap: 'wrap' as const,
    gap: spacing.xs,
    marginTop: 4,
  },
  modeChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    backgroundColor: c.surface,
    borderRadius: radius.full,
    borderWidth: 1.5,
    borderColor: c.surfaceBorder,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  modeChipPrimary: {
    backgroundColor: c.neonLime,
    borderColor: c.neonLimeDark,
  },
  modeChipText: {
    color: c.textSecondary,
    fontSize: 12,
    fontWeight: '800' as const,
    letterSpacing: 0.4,
  },
  modeChipTextPrimary: {
    color: c.inkOnLime,
    fontWeight: '900' as const,
  },
  catToggleWrap: {
    alignItems: 'center' as const,
    marginTop: 2,
  },
  catToggleChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    backgroundColor: c.surface,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  catToggleChipOpen: {
    borderColor: c.neonLime,
    backgroundColor: c.primarySoft,
  },
  catToggleText: {
    color: c.textSecondary,
    fontSize: 12,
    fontWeight: '700' as const,
    flexShrink: 1,
  },
  homeCatCard: {
    gap: spacing.sm,
    padding: spacing.md,
  },
  versionFooter: {
    color: c.textMuted,
    fontSize: 11,
    fontWeight: '700' as const,
    textAlign: 'center' as const,
    letterSpacing: 0.6,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
  },
  actionsGrid: {
    flexDirection: 'row' as const,
    gap: spacing.md,
  },
  actionTile: {
    flex: 1,
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  pressed: {
    opacity: 0.82,
  },
  tileIcon: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  tileTitle: {
    color: c.textPrimary,
    fontSize: 14,
    fontWeight: '800' as const,
  },
  dailyCard: {
    padding: spacing.md,
  },
  dailyRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.md,
  },
  dailyTitle: {
    color: c.textPrimary,
    fontSize: 15,
    fontWeight: '900' as const,
  },
  dailySub: {
    color: c.textSecondary,
    fontSize: 12,
    fontWeight: '600' as const,
  },
  statsRow: {
    flexDirection: 'row' as const,
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  statBox: {
    flex: 1,
    alignItems: 'center' as const,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    gap: 2,
  },
  statValue: {
    color: c.textPrimary,
    fontSize: 22,
    fontWeight: '900' as const,
  },
  statLabel: {
    color: c.textMuted,
    fontSize: 10,
    fontWeight: '900' as const,
    letterSpacing: 0.8,
  },
  joinDivider: {
    height: 1,
    backgroundColor: c.surfaceBorder,
    marginVertical: spacing.xs,
  },
  joinRow: {
    flexDirection: 'row' as const,
    gap: spacing.sm,
    alignItems: 'center' as const,
  },
  codeInput: {
    flex: 1,
    backgroundColor: c.surface2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    color: c.textPrimary,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    fontSize: 16,
    fontWeight: '800' as const,
    letterSpacing: 1.5,
  },
  lobbyModeRow: {
    flexDirection: 'row' as const,
    gap: spacing.xs,
  },
  lobbyModePill: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 2,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: c.surface2,
    borderWidth: 1.5,
    borderColor: c.surfaceBorder,
  },
  lobbyModePillActive: {
    borderColor: c.neonLime,
    backgroundColor: c.primarySoft,
  },
  lobbyModeIcon: {
    fontSize: 16,
  },
  lobbyModeText: {
    color: c.textSecondary,
    fontSize: 11,
    fontWeight: '900' as const,
  },
  lobbyModeTextActive: {
    color: c.neonLime,
  },
  catHeaderRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    marginTop: spacing.xs,
  },
  resetChip: {
    backgroundColor: c.surface2,
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
  },
  resetChipText: {
    color: c.neonLime,
    fontSize: 11,
    fontWeight: '800' as const,
  },
  catHint: {
    color: c.textMuted,
    fontSize: 12,
  },
  presetRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: spacing.xs,
  },
  presetChip: {
    backgroundColor: c.surface2,
    borderRadius: radius.full,
    borderWidth: 1.5,
    borderColor: c.surfaceBorder,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  presetChipActive: {
    borderColor: c.electricBlue,
    backgroundColor: c.accentSoft,
  },
  presetChipText: {
    color: c.textSecondary,
    fontSize: 12,
    fontWeight: '800' as const,
  },
  presetChipTextActive: {
    color: c.electricBlue,
  },
  catGrid: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: spacing.xs,
  },
  catChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    backgroundColor: c.surface2,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    paddingHorizontal: 10,
    paddingVertical: 6,
    opacity: 0.55,
  },
  catChipActive: {
    opacity: 1,
    borderColor: c.neonLime,
    backgroundColor: c.primarySoft,
  },
  catChipText: {
    color: c.textSecondary,
    fontSize: 12,
    fontWeight: '700' as const,
  },
  catChipTextActive: {
    color: c.textPrimary,
    fontWeight: '800' as const,
  },
  createLobbyBtn: {
    marginTop: spacing.xs,
  },
});
