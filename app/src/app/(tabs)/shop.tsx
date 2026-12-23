import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Avatar, Button, Card, EmptyState, is3DAvatar, LoadingState, Screen, useToast } from '@/components/ui';
import {
  buyCosmetic,
  claimDailyGift,
  claimWelcomePack,
  equipCosmetic,
  getDailyGiftStatus,
  getFriendlyError,
  getShopItems,
} from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import { getCached, hydrateCache, setCached } from '@/lib/cache';
import { playSound, triggerHaptic } from '@/lib/feedback';
import type { CosmeticItem, DailyGiftStatus } from '@/lib/types';
import { AVATAR_MAP, radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

type ShopSlot = 'avatar' | 'hat' | 'hand' | 'pet' | 'frame' | 'title' | 'arena';
type ShopRarity = 'common' | 'rare' | 'epic' | 'legendary';

const RARITY_ORDER: Record<ShopRarity, number> = {
  common: 0,
  rare: 1,
  epic: 2,
  legendary: 3,
};

const RARITY_META: Record<ShopRarity, { color: string; labelRu: string; labelEn: string }> = {
  legendary: { color: '#EBB73B', labelRu: 'Легенда', labelEn: 'Legend' },
  epic: { color: '#9D8DF5', labelRu: 'Эпик', labelEn: 'Epic' },
  rare: { color: '#4EB8F5', labelRu: 'Редкий', labelEn: 'Rare' },
  common: { color: '#9AB0CA', labelRu: 'Обычный', labelEn: 'Common' },
};

const LEGENDARY_CODES = new Set([
  'avatar_dragon',
  'avatar_astronaut',
  'pet_dragon',
  'hat_crown',
  'hat_halo',
  'hand_lightning',
  'hand_trophy',
  'title_legend',
  'frame_gold',
  'frame_crown',
  'title_rush',
]);

const EPIC_CODES = new Set([
  'avatar_robot',
  'avatar_ninja',
  'avatar_wizard',
  'avatar_dino',
  'avatar_ghost',
  'pet_phoenix',
  'pet_koi',
  'pet_blob',
  'hat_wizard',
  'hat_tophat',
  'hat_pirate',
  'hand_trident',
  'hand_wand',
  'hand_sword',
  'frame_obsidian',
  'frame_aurora',
  'frame_solar',
  'frame_starlight',
  'title_flash',
  'title_sniper',
]);

const RARE_CODES = new Set([
  'avatar_alien',
  'avatar_unicorn',
  'avatar_pirate',
  'avatar_chef',
  'avatar_detective',
  'pet_star',
  'pet_slime',
  'pet_fox',
  'pet_penguin',
  'hat_beret',
  'hat_headband',
  'hat_beanie',
  'hat_party',
  'hand_shield',
  'hand_magnifier',
  'hand_pan',
  'frame_sky',
  'frame_coral',
  'frame_lavender',
  'frame_frost',
  'frame_spark',
  'title_eagle',
  'title_ninja',
]);

function getItemRarity(code: string): ShopRarity {
  if (LEGENDARY_CODES.has(code)) return 'legendary';
  if (EPIC_CODES.has(code)) return 'epic';
  if (RARE_CODES.has(code)) return 'rare';
  return 'common';
}

function resolveAvatarKey(item: CosmeticItem): string | null {
  const stripped = item.code.replace(/^avatar_/, '');
  if (AVATAR_MAP[stripped]) return stripped;
  if (AVATAR_MAP[item.code]) return item.code;
  return null;
}

function chunkPairs<T>(arr: T[]): [T, T | undefined][] {
  const rows: [T, T | undefined][] = [];
  for (let i = 0; i < arr.length; i += 2) {
    rows.push([arr[i], arr[i + 1]]);
  }
  return rows;
}

export default function ShopTabScreen() {
  const { profile, language, showAdminUI, supabaseReady, refreshProfile } = useAuth();
  const { showToast } = useToast();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);

  const [slot, setSlot] = useState<ShopSlot>('avatar');
  const [rarityFilter, setRarityFilter] = useState<'all' | ShopRarity>('all');
  const [items, setItems] = useState<CosmeticItem[]>(() => getCached<CosmeticItem[]>('shop:items') ?? []);
  const [gift, setGift] = useState<DailyGiftStatus>(
    () => getCached<DailyGiftStatus>('shop:gift') ?? { claimed: true, reward_coins: 25 }
  );
  const [claimingGift, setClaimingGift] = useState(false);
  const [claimingWelcome, setClaimingWelcome] = useState(false);
  const [loading, setLoading] = useState(() => getCached<CosmeticItem[]>('shop:items') === null);
  const [busyCode, setBusyCode] = useState<string | null>(null);

  const pulse = useSharedValue(1);
  useEffect(() => {
    if (!gift.claimed) {
      pulse.value = withRepeat(
        withSequence(
          withTiming(1.02, { duration: 750, easing: Easing.inOut(Easing.ease) }),
          withTiming(1, { duration: 750, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        false
      );
    } else {
      pulse.value = withTiming(1, { duration: 200 });
    }
  }, [gift.claimed, pulse]);

  const giftPulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
  }));

  useEffect(() => {
    let cancelled = false;
    if (getCached<CosmeticItem[]>('shop:items') === null) {
      void hydrateCache<CosmeticItem[]>('shop:items').then((hydrated) => {
        if (!cancelled && hydrated !== null) {
          setItems((prev) => (prev.length === 0 ? hydrated : prev));
          setLoading(false);
        }
      });
    }
    if (getCached<DailyGiftStatus>('shop:gift') === null) {
      void hydrateCache<DailyGiftStatus>('shop:gift').then((hydrated) => {
        if (!cancelled && hydrated !== null) {
          setGift(hydrated);
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, []);

  const loadShop = useCallback(async () => {
    if (!supabaseReady) {
      setLoading(false);
      return;
    }
    try {
      const [list, giftStatus] = await Promise.all([
        getShopItems(),
        getDailyGiftStatus().catch(() => null),
      ]);
      const safeItems = list ?? [];
      setItems(safeItems);
      setCached('shop:items', safeItems);
      if (giftStatus) {
        setGift(giftStatus);
        setCached('shop:gift', giftStatus);
      }
    } catch (err) {
      if (getCached<CosmeticItem[]>('shop:items') === null) {
        showToast(getFriendlyError(err, language), 'error');
      }
    } finally {
      setLoading(false);
    }
  }, [supabaseReady, language, showToast]);

  useEffect(() => {
    const tId = setTimeout(() => {
      void loadShop();
    }, 0);
    return () => clearTimeout(tId);
  }, [loadShop]);

  const handleClaimGift = async () => {
    if (gift.claimed || claimingGift) return;
    setClaimingGift(true);
    try {
      const res = await claimDailyGift();
      playSound('victory');
      triggerHaptic('success');
      showToast(
        language === 'ru'
          ? `Получено +${res?.reward_coins ?? gift.reward_coins} 🪙!`
          : `Claimed +${res?.reward_coins ?? gift.reward_coins} 🪙!`,
        'success'
      );
      setGift((prev) => ({ ...prev, claimed: true }));
      await Promise.all([refreshProfile(), loadShop()]);
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setClaimingGift(false);
    }
  };

  const handleClaimWelcome = async () => {
    if (claimingWelcome || profile?.welcome_pack_claimed) return;
    setClaimingWelcome(true);
    try {
      const res = await claimWelcomePack();
      if (res.claimed) {
        playSound('victory');
        triggerHaptic('success');
        showToast(
          language === 'ru' ? 'Бонус новичка +500 🪙 получен!' : 'Starter Bonus +500 🪙 claimed!',
          'success'
        );
      }
      await refreshProfile();
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setClaimingWelcome(false);
    }
  };

  const [nowMs] = useState(() => Date.now());
  const utcDay = Math.floor(nowMs / 86_400_000);
  const utcWeek = Math.floor(utcDay / 7);
  const msLeftInWeek = ((utcWeek + 1) * 7 * 86_400_000) - nowMs;
  const daysLeftInWeek = Math.max(0, Math.floor(msLeftInWeek / 86_400_000));
  const hoursLeftInWeek = Math.max(0, Math.floor((msLeftInWeek % 86_400_000) / 3_600_000));

  const weeklyRotationItems = useMemo(() => {
    const pool = items
      .filter((it) => !it.required_achievement)
      .slice()
      .sort((a, b) => a.code.localeCompare(b.code));
    if (pool.length === 0) return [];
    const picks: CosmeticItem[] = [];
    const count = Math.min(3, pool.length);
    for (let i = 0; i < count; i += 1) {
      const idx = (utcWeek * 3 + i * 7) % pool.length;
      const cand = pool[idx];
      if (!picks.some((p) => p.code === cand.code)) {
        picks.push(cand);
      }
    }
    return picks;
  }, [items, utcWeek]);

  const spotlightItem = useMemo(() => {
    const candidates = items
      .filter((it) => !it.owned && !it.required_achievement)
      .slice()
      .sort((a, b) => a.code.localeCompare(b.code));
    if (candidates.length === 0) return null;
    return candidates[utcDay % candidates.length];
  }, [items, utcDay]);

  const coins = profile?.coins ?? 0;
  const visibleItems = useMemo(() => {
    return items
      .filter((it) => it.slot === slot)
      .filter((it) => rarityFilter === 'all' || getItemRarity(it.code) === rarityFilter)
      .slice()
      .sort((a, b) => {
        const ra = RARITY_ORDER[getItemRarity(a.code)];
        const rb = RARITY_ORDER[getItemRarity(b.code)];
        if (ra !== rb) return ra - rb;
        if (a.price_coins !== b.price_coins) return a.price_coins - b.price_coins;
        return a.code.localeCompare(b.code);
      });
  }, [items, slot, rarityFilter]);
  const rows = useMemo(() => chunkPairs(visibleItems), [visibleItems]);

  const handleAction = async (item: CosmeticItem) => {
    if (busyCode) return;
    if (item.slot === 'avatar' && item.equipped) return;

    setBusyCode(item.code);
    try {
      if (!item.owned) {
        if (!showAdminUI && item.required_achievement) {
          showToast(
            language === 'ru'
              ? `Откроется за достижение: ${item.required_achievement}`
              : `Unlocked by achievement: ${item.required_achievement}`,
            'info'
          );
          return;
        }
        if (!showAdminUI && coins < item.price_coins) {
          showToast(
            language === 'ru' ? 'Недостаточно монет' : 'Not enough coins',
            'error'
          );
          return;
        }
        await buyCosmetic(item.code);
        playSound('success');
        triggerHaptic('success');
        showToast(
          showAdminUI
            ? language === 'ru'
              ? 'Открыто бесплатно (админ)!'
              : 'Unlocked free (admin)!'
            : language === 'ru'
              ? 'Куплено!'
              : 'Purchased!',
          'success'
        );
      } else {
        const nextCode = item.equipped ? '' : item.code;
        await equipCosmetic(nextCode, item.slot);
        playSound('success');
        triggerHaptic('light');
      }
      await Promise.all([refreshProfile(), loadShop()]);
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setBusyCode(null);
    }
  };

  const renderCard = (item: CosmeticItem) => {
    const name = language === 'ru' ? item.name_ru : item.name_en;
    const desc = language === 'ru' ? item.description_ru : item.description_en;
    const accent = item.accent_color || colors.neonLime;
    const isAchievementOnly = !showAdminUI && !item.owned && Boolean(item.required_achievement);
    const canAfford = showAdminUI || coins >= item.price_coins;
    const avatarKey = item.slot === 'avatar' ? resolveAvatarKey(item) : null;
    const show3DBadge = item.slot === 'avatar' && is3DAvatar(avatarKey);
    const isAvatarEquipped = item.slot === 'avatar' && item.equipped;
    const rarity = getItemRarity(item.code);
    const rarityMeta = RARITY_META[rarity];

    let actionLabel = showAdminUI
      ? language === 'ru'
        ? 'БЕСПЛ. (АДМИН)'
        : 'FREE (ADMIN)'
      : language === 'ru'
        ? `КУПИТЬ ${item.price_coins}`
        : `BUY ${item.price_coins}`;
    let actionVariant: 'primary' | 'secondary' | 'blue' = 'primary';

    if (isAvatarEquipped) {
      actionLabel = language === 'ru' ? 'НАДЕТО' : 'EQUIPPED';
      actionVariant = 'secondary';
    } else if (item.equipped) {
      actionLabel = language === 'ru' ? 'СНЯТЬ' : 'UNEQUIP';
      actionVariant = 'secondary';
    } else if (item.owned) {
      actionLabel = language === 'ru' ? 'НАДЕТЬ' : 'EQUIP';
      actionVariant = 'blue';
    } else if (isAchievementOnly) {
      actionLabel = language === 'ru' ? 'АЧИВКА' : 'LOCKED';
      actionVariant = 'secondary';
    }

    return (
      <Card
        key={item.code}
        accentColor={item.equipped ? accent : undefined}
        style={styles.gridCard}
      >
        {/* Top corner badges */}
        <View style={styles.topBadgeRow}>
          <View
            style={[
              styles.rarityPill,
              {
                borderColor: rarityMeta.color,
                backgroundColor: `${rarityMeta.color}20`,
              },
            ]}
          >
            <Text
              allowFontScaling={false}
              numberOfLines={1}
              style={[styles.rarityPillText, { color: rarityMeta.color }]}
            >
              {language === 'ru' ? rarityMeta.labelRu : rarityMeta.labelEn}
            </Text>
          </View>
          <View style={styles.topBadgeRight}>
            {show3DBadge ? (
              <View style={styles.badge3D}>
                <Text allowFontScaling={false} style={styles.badge3DText}>
                  3D
                </Text>
              </View>
            ) : null}
            {item.equipped ? (
              <View
                style={[
                  styles.equippedDot,
                  { backgroundColor: accent },
                ]}
              />
            ) : null}
          </View>
        </View>

        {/* Centered Preview */}
        <View style={styles.previewWrap}>
          {item.slot === 'avatar' ? (
            avatarKey ? (
              <Avatar
                avatarKey={avatarKey}
                size={64}
                ringColor={item.equipped ? accent : undefined}
              />
            ) : (
              <View
                style={[
                  styles.emojiFallback,
                  {
                    backgroundColor: `${accent}33`,
                    borderColor: item.equipped ? accent : colors.surfaceBorder,
                  },
                ]}
              >
                <Text style={styles.emojiFallbackText}>{item.icon || '✨'}</Text>
              </View>
            )
          ) : item.slot === 'hand' ? (
            <Avatar
              avatarKey={profile?.avatar}
              size={58}
              frameCode={profile?.equipped_frame}
              petCode={profile?.equipped_pet}
              petTint={profile?.equipped_pet_tint}
              hatCode={profile?.equipped_hat}
              handCode={item.code}
            />
          ) : item.slot === 'hat' ? (
            <Avatar
              avatarKey={profile?.avatar}
              size={58}
              frameCode={profile?.equipped_frame}
              petCode={profile?.equipped_pet}
              petTint={profile?.equipped_pet_tint}
              hatCode={item.code}
            />
          ) : item.slot === 'pet' ? (
            <Avatar
              avatarKey={profile?.avatar}
              size={58}
              frameCode={profile?.equipped_frame}
              petCode={item.code}
              petTint={item.equipped ? profile?.equipped_pet_tint : item.accent_color}
            />
          ) : item.slot === 'frame' ? (
            <Avatar
              avatarKey={profile?.avatar}
              size={64}
              frameCode={item.code}
            />
          ) : (
            <View
              style={[
                styles.titlePreview,
                { borderColor: accent, backgroundColor: `${accent}20` },
              ]}
            >
              <Text
                allowFontScaling={false}
                numberOfLines={2}
                style={[styles.titlePreviewText, { color: accent }]}
              >
                ✦ {name}
              </Text>
            </View>
          )}
        </View>

        {/* Meta */}
        <View style={styles.itemMeta}>
          <Text allowFontScaling numberOfLines={1} style={styles.itemName}>
            {name}
          </Text>
          <Text allowFontScaling numberOfLines={2} style={styles.itemDesc}>
            {isAchievementOnly ? `🏆 ${item.required_achievement}` : desc || ' '}
          </Text>
        </View>

        {/* Single Clean Action Button */}
        <Button
          title={actionLabel}
          variant={actionVariant}
          size="sm"
          loading={busyCode === item.code}
          disabled={isAvatarEquipped || isAchievementOnly || (!item.owned && !canAfford)}
          onPress={() => void handleAction(item)}
          style={styles.actionBtn}
        />
      </Card>
    );
  };

  return (
    <Screen padded={false}>
      {/* Sticky Compact Header */}
      <View style={styles.stickyHeader}>
        <View style={styles.headerRow}>
          <Text allowFontScaling style={styles.title}>
            {language === 'ru' ? 'МАГАЗИН' : 'SHOP'}
          </Text>
          <View style={styles.coinsPill}>
            <Text allowFontScaling={false} style={styles.coinsText}>
              🪙 {coins}
            </Text>
          </View>
        </View>

        {/* 6 Category Tabs — exact 2×3 flex grid (zero horizontal overflow on any phone!) */}
        <View style={{ gap: 6 }}>
          {(
            [
              [
                { id: 'avatar' as const, label: language === 'ru' ? 'Аватарки' : 'Avatars', icon: '😎' },
                { id: 'hat' as const, label: language === 'ru' ? 'Шапки' : 'Hats', icon: '🧢' },
                { id: 'hand' as const, label: language === 'ru' ? 'В руку' : 'Weapons', icon: '⚔️' },
              ],
              [
                { id: 'pet' as const, label: language === 'ru' ? 'Питомцы' : 'Pets', icon: '🐕' },
                { id: 'frame' as const, label: language === 'ru' ? 'Рамки' : 'Frames', icon: '✨' },
                { id: 'title' as const, label: language === 'ru' ? 'Звания' : 'Titles', icon: '🏷️' },
              ],
            ] as const
          ).map((row, rowIdx) => (
            <View key={rowIdx} style={{ flexDirection: 'row', gap: 6 }}>
              {row.map((tab) => {
                const active = slot === tab.id;
                return (
                  <Pressable
                    key={tab.id}
                    onPress={() => setSlot(tab.id)}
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
                      backgroundColor: active ? colors.neonLime : colors.surface,
                    }}
                  >
                    <Text style={{ fontSize: 13 }}>{tab.icon}</Text>
                    <Text
                      allowFontScaling={false}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      style={[styles.segText, active && styles.segTextActive, { flexShrink: 1 }]}
                    >
                      {tab.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
          <Pressable
            onPress={() => setSlot('arena')}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              paddingVertical: 8,
              borderRadius: radius.md,
              borderWidth: 1,
              borderBottomWidth: 3,
              borderColor: slot === 'arena' ? colors.neonLime : colors.surfaceBorder,
              backgroundColor: slot === 'arena' ? colors.neonLime : colors.surface,
            }}
          >
            <Text style={{ fontSize: 14 }}>🏟️</Text>
            <Text
              allowFontScaling={false}
              style={[styles.segText, slot === 'arena' && styles.segTextActive]}
            >
              {language === 'ru' ? 'Арены (скины главного экрана)' : 'Arenas (Home skins)'}
            </Text>
          </Pressable>
        </View>

        {/* Rarity Filter Chips — single clean full-width row (NO horizontal scrolling!) */}
        <View style={{ flexDirection: 'row', gap: 5 }}>
          {(
            [
              { id: 'all' as const, label: language === 'ru' ? 'Все' : 'All', color: colors.textSecondary },
              { id: 'common' as const, label: language === 'ru' ? 'Обыч.' : 'Comm.', color: RARITY_META.common.color },
              { id: 'rare' as const, label: language === 'ru' ? 'Редк.' : 'Rare', color: RARITY_META.rare.color },
              { id: 'epic' as const, label: language === 'ru' ? 'Эпик' : 'Epic', color: RARITY_META.epic.color },
              { id: 'legendary' as const, label: language === 'ru' ? 'Лег.' : 'Leg.', color: RARITY_META.legendary.color },
            ]
          ).map((chip) => {
            const active = rarityFilter === chip.id;
            return (
              <Pressable
                key={chip.id}
                onPress={() => setRarityFilter(chip.id)}
                style={{
                  flex: 1,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: 4,
                  paddingVertical: 5,
                  borderRadius: radius.full,
                  borderWidth: 1,
                  borderColor: active ? chip.color : colors.surfaceBorder,
                  backgroundColor: active ? `${chip.color}26` : colors.surface,
                }}
              >
                <Text
                  allowFontScaling={false}
                  numberOfLines={1}
                  style={{
                    fontSize: 11,
                    fontWeight: '800',
                    color: active ? chip.color : colors.textSecondary,
                  }}
                >
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Scrollable 2-Column Grid */}
      <ScrollView
        contentContainerStyle={styles.gridScroll}
        showsVerticalScrollIndicator={false}
      >
        {/* One-time +500 Welcome Bonus */}
        {supabaseReady && profile && !profile.welcome_pack_claimed ? (
          <Card accentColor="#FFC83D" style={styles.giftCard}>
            <View style={styles.giftLeft}>
              <Text style={styles.giftIcon}>💰</Text>
              <View style={styles.giftMeta}>
                <Text allowFontScaling style={styles.giftTitle}>
                  {language === 'ru' ? 'Стартовый бонус (+500 🪙)' : 'Starter Bonus (+500 🪙)'}
                </Text>
                <Text allowFontScaling style={styles.giftSub}>
                  {language === 'ru'
                    ? 'Разовый подарок — закупите стиль на свой вкус!'
                    : 'One-time gift — customize your hero right away!'}
                </Text>
              </View>
            </View>
            <Button
              title={language === 'ru' ? 'ЗАБРАТЬ' : 'CLAIM'}
              variant="primary"
              size="sm"
              loading={claimingWelcome}
              onPress={() => void handleClaimWelcome()}
              style={styles.giftBtn}
            />
          </Card>
        ) : null}

        {/* Free Daily Gift */}
        {supabaseReady ? (
          <Animated.View style={giftPulseStyle}>
            <Card
              accentColor={!gift.claimed ? '#EBB73B' : undefined}
              style={gift.claimed ? { ...styles.giftCard, ...styles.giftCardClaimed } : styles.giftCard}
            >
              <View style={styles.giftLeft}>
                <Text style={styles.giftIcon}>🎁</Text>
                <View style={styles.giftMeta}>
                  <Text allowFontScaling style={styles.giftTitle}>
                    {language === 'ru'
                      ? `Бесплатный подарок (+${gift.reward_coins} 🪙)`
                      : `Free Daily Gift (+${gift.reward_coins} 🪙)`}
                  </Text>
                  <Text allowFontScaling style={styles.giftSub}>
                    {gift.claimed
                      ? language === 'ru'
                        ? 'Уже получено сегодня · приходите завтра'
                        : 'Claimed today · come back tomorrow'
                      : language === 'ru'
                        ? 'Доступно раз в день'
                        : 'Ready to claim now'}
                  </Text>
                </View>
              </View>
              <Button
                title={
                  gift.claimed
                    ? language === 'ru'
                      ? 'ЗАБРАНО'
                      : 'CLAIMED'
                    : language === 'ru'
                      ? 'ЗАБРАТЬ'
                      : 'CLAIM'
                }
                variant={gift.claimed ? 'secondary' : 'primary'}
                size="sm"
                disabled={gift.claimed}
                loading={claimingGift}
                onPress={() => void handleClaimGift()}
                style={styles.giftBtn}
              />
            </Card>
          </Animated.View>
        ) : null}

        {/* Weekly Rotating Featured Items */}
        {weeklyRotationItems.length > 0 ? (
          <Card accentColor="#FFC83D" style={{ padding: spacing.md, gap: spacing.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Text allowFontScaling={false} style={{ color: '#FFC83D', fontSize: 12, fontWeight: '900', letterSpacing: 0.4 }}>
                {language === 'ru' ? '🔥 ТОВАРЫ НЕДЕЛИ' : '🔥 WEEKLY ROTATION'}
              </Text>
              <Text allowFontScaling={false} style={{ color: colors.textMuted, fontSize: 11, fontWeight: '700' }}>
                {language === 'ru'
                  ? `Обновление через ${daysLeftInWeek}д ${hoursLeftInWeek}ч`
                  : `Resets in ${daysLeftInWeek}d ${hoursLeftInWeek}h`}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {weeklyRotationItems.map((wi) => {
                const wiName = language === 'ru' ? wi.name_ru : wi.name_en;
                const wiRarity = RARITY_META[getItemRarity(wi.code)];
                return (
                  <Pressable
                    key={wi.code}
                    onPress={() => {
                      setSlot(wi.slot);
                      setRarityFilter('all');
                      if (!wi.owned && (showAdminUI || coins >= wi.price_coins)) {
                        void handleAction(wi);
                      } else if (wi.owned) {
                        void handleAction(wi);
                      } else {
                        showToast(
                          language === 'ru' ? `Нужно ${wi.price_coins} 🪙` : `Needs ${wi.price_coins} 🪙`,
                          'info'
                        );
                      }
                    }}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      backgroundColor: colors.surface2,
                      borderRadius: radius.md,
                      borderWidth: 1,
                      borderColor: wi.equipped ? '#FFC83D' : `${wiRarity.color}66`,
                      paddingVertical: 8,
                      paddingHorizontal: 6,
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <Text style={{ fontSize: 22 }}>{wi.icon || '✨'}</Text>
                    <Text
                      allowFontScaling={false}
                      numberOfLines={1}
                      style={{ color: colors.textPrimary, fontSize: 10, fontWeight: '800', width: '100%', textAlign: 'center' }}
                    >
                      {wiName}
                    </Text>
                    <Text
                      allowFontScaling={false}
                      style={{ color: wi.owned ? colors.success : '#FFC83D', fontSize: 10, fontWeight: '900' }}
                    >
                      {wi.equipped
                        ? language === 'ru' ? 'Надето' : 'On'
                        : wi.owned
                          ? language === 'ru' ? 'Есть' : 'Owned'
                          : showAdminUI
                            ? language === 'ru' ? 'БЕСПЛ.' : 'FREE'
                            : `🪙 ${wi.price_coins}`}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Card>
        ) : null}

        {/* Daily Spotlight */}
        {spotlightItem ? (
          <Pressable
            onPress={() => {
              setSlot(spotlightItem.slot);
              if (showAdminUI || coins >= spotlightItem.price_coins) {
                void handleAction(spotlightItem);
              } else {
                showToast(
                  language === 'ru'
                    ? `Нужно ${spotlightItem.price_coins} 🪙`
                    : `Needs ${spotlightItem.price_coins} 🪙`,
                  'info'
                );
              }
            }}
            style={styles.spotlightWrap}
          >
            <Card
              accentColor={colors.electricBlue}
              style={styles.spotlightCard}
            >
              <View style={styles.spotlightLeft}>
                <View style={styles.spotlightBadge}>
                  <Text allowFontScaling={false} style={styles.spotlightBadgeText}>
                    {language === 'ru' ? '⚡ ВЫБОР ДНЯ' : '⚡ DAILY SPOTLIGHT'}
                  </Text>
                </View>
                <Text allowFontScaling numberOfLines={1} style={styles.spotlightName}>
                  {spotlightItem.icon}{' '}
                  {language === 'ru' ? spotlightItem.name_ru : spotlightItem.name_en}
                </Text>
              </View>
              <View style={styles.spotlightPricePill}>
                <Text allowFontScaling={false} style={styles.spotlightPriceText}>
                  {showAdminUI ? (language === 'ru' ? 'БЕСПЛ.' : 'FREE') : `🪙 ${spotlightItem.price_coins}`}
                </Text>
              </View>
            </Card>
          </Pressable>
        ) : null}

        {loading && items.length === 0 ? (
          <LoadingState label={language === 'ru' ? 'Загрузка...' : 'Loading...'} />
        ) : visibleItems.length === 0 ? (
          <EmptyState
            icon="🛍️"
            title={
              language === 'ru'
                ? 'Пока нет товаров в этой категории'
                : 'No items in this category yet'
            }
          />
        ) : (
          <View style={styles.gridRows}>
            {rows.map(([left, right]) => (
              <View key={left.code} style={styles.gridRow}>
                {renderCard(left)}
                {right ? renderCard(right) : <View style={styles.gridSpacer} />}
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

const makeStyles = (c: PaletteColors) => ({
  stickyHeader: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
    backgroundColor: c.bg,
    borderBottomWidth: 1,
    borderBottomColor: c.surfaceBorder,
  },
  headerRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: spacing.sm,
  },
  title: {
    color: c.textPrimary,
    fontSize: 24,
    fontWeight: '900' as const,
    letterSpacing: 0.6,
  },
  coinsPill: {
    backgroundColor: 'rgba(235, 183, 59, 0.16)',
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: '#EBB73B',
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  coinsText: {
    color: '#EBB73B',
    fontSize: 13,
    fontWeight: '900' as const,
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
    paddingVertical: 8,
    borderRadius: radius.sm,
    alignItems: 'center' as const,
  },
  segActive: {
    backgroundColor: c.neonLime,
  },
  segText: {
    color: c.textSecondary,
    fontSize: 12,
    fontWeight: '800' as const,
  },
  segTextActive: {
    color: c.inkOnLime,
  },
  gridScroll: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxxl,
    gap: spacing.sm,
  },
  giftCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: spacing.sm,
    padding: spacing.md,
  },
  giftCardClaimed: {
    opacity: 0.72,
  },
  giftLeft: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    flex: 1,
    minWidth: 0,
  },
  giftIcon: {
    fontSize: 28,
  },
  giftMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  giftTitle: {
    color: c.textPrimary,
    fontSize: 13,
    fontWeight: '900' as const,
  },
  giftSub: {
    color: c.textSecondary,
    fontSize: 11,
  },
  giftBtn: {
    flexShrink: 0,
  },
  spotlightWrap: {
    marginBottom: 2,
  },
  spotlightCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  spotlightLeft: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  spotlightBadge: {
    alignSelf: 'flex-start' as const,
    backgroundColor: `${c.electricBlue}22`,
    borderColor: c.electricBlue,
    borderWidth: 1,
    borderRadius: radius.full,
    paddingHorizontal: 7,
    paddingVertical: 1,
  },
  spotlightBadgeText: {
    color: c.electricBlue,
    fontSize: 9,
    fontWeight: '900' as const,
    letterSpacing: 0.4,
  },
  spotlightName: {
    color: c.textPrimary,
    fontSize: 14,
    fontWeight: '900' as const,
    flexShrink: 1,
  },
  spotlightPricePill: {
    backgroundColor: 'rgba(235, 183, 59, 0.16)',
    borderWidth: 1,
    borderColor: '#EBB73B',
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
    flexShrink: 0,
  },
  spotlightPriceText: {
    color: '#EBB73B',
    fontSize: 12,
    fontWeight: '900' as const,
  },
  gridRows: {
    gap: spacing.sm,
  },
  gridRow: {
    flexDirection: 'row' as const,
    alignItems: 'stretch' as const,
    gap: spacing.sm,
  },
  gridSpacer: {
    flex: 1,
  },
  gridCard: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    padding: spacing.md,
    gap: spacing.sm,
    borderBottomWidth: 4,
    borderBottomColor: c.surfaceBorder,
    position: 'relative' as const,
    minHeight: 204,
  },
  topBadgeRow: {
    width: '100%' as const,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    minHeight: 18,
    gap: 4,
  },
  topBadgeRight: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    flexShrink: 0,
  },
  rarityPill: {
    borderWidth: 1,
    borderRadius: radius.full,
    paddingHorizontal: 7,
    paddingVertical: 2,
    flexShrink: 1,
    minWidth: 0,
  },
  rarityPillText: {
    fontSize: 9,
    fontWeight: '900' as const,
    letterSpacing: 0.3,
    textTransform: 'uppercase' as const,
  },
  badge3D: {
    backgroundColor: c.primarySoft,
    borderColor: c.neonLime,
    borderWidth: 1,
    borderRadius: radius.full,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  badge3DText: {
    color: c.neonLime,
    fontSize: 9,
    fontWeight: '900' as const,
    letterSpacing: 0.4,
  },
  equippedDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  previewWrap: {
    height: 70,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginTop: 4,
  },
  emojiFallback: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  emojiFallbackText: {
    fontSize: 32,
  },
  titlePreview: {
    borderRadius: radius.md,
    borderWidth: 1.5,
    paddingHorizontal: 10,
    paddingVertical: 8,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    maxWidth: '100%' as const,
  },
  titlePreviewText: {
    fontSize: 12,
    fontWeight: '900' as const,
    textAlign: 'center' as const,
  },
  itemMeta: {
    width: '100%' as const,
    minWidth: 0,
    alignItems: 'center' as const,
    gap: 2,
    flex: 1,
    justifyContent: 'flex-start' as const,
  },
  itemName: {
    width: '100%' as const,
    color: c.textPrimary,
    fontSize: 14,
    fontWeight: '900' as const,
    textAlign: 'center' as const,
  },
  itemDesc: {
    width: '100%' as const,
    color: c.textSecondary,
    fontSize: 11,
    lineHeight: 14,
    textAlign: 'center' as const,
    minHeight: 28,
  },
  actionBtn: {
    width: '100%' as const,
  },
});
