import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Avatar, Button, Card, EmptyState, LoadingState, Screen, useToast } from '@/components/ui';
import { buyCosmetic, equipCosmetic, getFriendlyError, getShopItems } from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import { playSound, triggerHaptic } from '@/lib/feedback';
import type { CosmeticItem } from '@/lib/types';
import { AVATAR_MAP, radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

type ShopSlot = 'avatar' | 'frame' | 'title';

function resolveAvatarKey(item: CosmeticItem): string | null {
  const stripped = item.code.replace(/^avatar_/, '');
  if (AVATAR_MAP[stripped]) return stripped;
  if (AVATAR_MAP[item.code]) return item.code;
  return null;
}

export default function ShopTabScreen() {
  const { profile, language, supabaseReady, refreshProfile } = useAuth();
  const { showToast } = useToast();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);

  const [slot, setSlot] = useState<ShopSlot>('avatar');
  const [items, setItems] = useState<CosmeticItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyCode, setBusyCode] = useState<string | null>(null);

  const loadShop = useCallback(async () => {
    if (!supabaseReady) {
      setLoading(false);
      return;
    }
    try {
      const list = await getShopItems();
      setItems(list ?? []);
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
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

  const coins = profile?.coins ?? 0;
  const visibleItems = items.filter((it) => it.slot === slot);

  const handleAction = async (item: CosmeticItem) => {
    if (busyCode) return;
    if (item.slot === 'avatar' && item.equipped) return;

    setBusyCode(item.code);
    try {
      if (!item.owned) {
        if (item.required_achievement) {
          showToast(
            language === 'ru'
              ? `Откроется за достижение: ${item.required_achievement}`
              : `Unlocked by achievement: ${item.required_achievement}`,
            'info'
          );
          return;
        }
        if (coins < item.price_coins) {
          showToast(
            language === 'ru' ? 'Недостаточно монет' : 'Not enough coins',
            'error'
          );
          return;
        }
        await buyCosmetic(item.code);
        playSound('success');
        triggerHaptic('success');
        showToast(language === 'ru' ? 'Куплено!' : 'Purchased!', 'success');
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

  return (
    <Screen scroll contentStyle={styles.content}>
      {/* Header */}
      <View style={styles.header}>
        <Text allowFontScaling style={styles.title}>
          {language === 'ru' ? 'МАГАЗИН' : 'SHOP'}
        </Text>
        <View style={styles.coinsPill}>
          <Text allowFontScaling={false} style={styles.coinsText}>
            🪙 {coins}
          </Text>
        </View>
      </View>

      {/* 3 Slot Tabs */}
      <View style={styles.segment}>
        {(
          [
            { id: 'avatar' as const, label: language === 'ru' ? 'Аватарки' : 'Avatars' },
            { id: 'frame' as const, label: language === 'ru' ? 'Рамки' : 'Frames' },
            { id: 'title' as const, label: language === 'ru' ? 'Звания' : 'Titles' },
          ]
        ).map((tab) => {
          const active = slot === tab.id;
          return (
            <Pressable
              key={tab.id}
              onPress={() => setSlot(tab.id)}
              style={[styles.segBtn, active && styles.segActive]}
            >
              <Text allowFontScaling style={[styles.segText, active && styles.segTextActive]}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {loading ? (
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
        <View style={styles.list}>
          {visibleItems.map((item) => {
            const name = language === 'ru' ? item.name_ru : item.name_en;
            const desc = language === 'ru' ? item.description_ru : item.description_en;
            const accent = item.accent_color || colors.neonLime;
            const isAchievementOnly = !item.owned && Boolean(item.required_achievement);
            const canAfford = coins >= item.price_coins;
            const avatarKey = item.slot === 'avatar' ? resolveAvatarKey(item) : null;
            const isAvatarEquipped = item.slot === 'avatar' && item.equipped;

            let actionLabel =
              language === 'ru'
                ? `КУПИТЬ · 🪙 ${item.price_coins}`
                : `BUY · 🪙 ${item.price_coins}`;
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
              actionLabel = language === 'ru' ? 'ЗА ДОСТИЖЕНИЕ' : 'ACHIEVEMENT';
              actionVariant = 'secondary';
            }

            return (
              <Card
                key={item.code}
                accentColor={item.equipped ? accent : undefined}
                style={styles.itemCard}
              >
                <View style={styles.itemTop}>
                  {item.slot === 'avatar' ? (
                    avatarKey ? (
                      <Avatar
                        avatarKey={avatarKey}
                        size={56}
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
                  ) : item.slot === 'frame' ? (
                    <Avatar
                      avatarKey={profile?.avatar}
                      size={56}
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
                        numberOfLines={1}
                        style={[styles.titlePreviewText, { color: accent }]}
                      >
                        ✦ {name}
                      </Text>
                    </View>
                  )}

                  <View style={styles.itemMeta}>
                    <View style={styles.nameRow}>
                      <Text allowFontScaling numberOfLines={1} style={styles.itemName}>
                        {name}
                      </Text>
                      {item.equipped ? (
                        <View
                          style={[
                            styles.equippedTag,
                            { backgroundColor: `${accent}22`, borderColor: accent },
                          ]}
                        >
                          <Text
                            allowFontScaling={false}
                            style={[styles.equippedTagText, { color: accent }]}
                          >
                            {language === 'ru' ? 'НАДЕТО' : 'EQUIPPED'}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    {desc ? (
                      <Text allowFontScaling numberOfLines={2} style={styles.itemDesc}>
                        {desc}
                      </Text>
                    ) : null}
                    {!item.owned ? (
                      <Text allowFontScaling style={styles.priceHint}>
                        {isAchievementOnly
                          ? language === 'ru'
                            ? `🏆 ${item.required_achievement}`
                            : `🏆 ${item.required_achievement}`
                          : `🪙 ${item.price_coins}`}
                      </Text>
                    ) : null}
                  </View>
                </View>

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
          })}
        </View>
      )}
    </Screen>
  );
}

const makeStyles = (c: PaletteColors) => ({
  content: {
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: spacing.sm,
  },
  title: {
    color: c.textPrimary,
    fontSize: 26,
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
    paddingVertical: 6,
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
  list: {
    gap: spacing.sm,
  },
  itemCard: {
    gap: spacing.sm,
    padding: spacing.md,
    borderBottomWidth: 4,
    borderBottomColor: c.surfaceBorder,
  },
  itemTop: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.md,
  },
  emojiFallback: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  emojiFallbackText: {
    fontSize: 28,
  },
  titlePreview: {
    borderRadius: radius.full,
    borderWidth: 1.5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    maxWidth: 130,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  titlePreviewText: {
    fontSize: 11,
    fontWeight: '900' as const,
  },
  itemMeta: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  nameRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    flexWrap: 'wrap' as const,
    gap: 6,
  },
  itemName: {
    color: c.textPrimary,
    fontSize: 15,
    fontWeight: '900' as const,
    flexShrink: 1,
  },
  equippedTag: {
    borderRadius: radius.full,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  equippedTagText: {
    fontSize: 9,
    fontWeight: '900' as const,
    letterSpacing: 0.4,
  },
  itemDesc: {
    color: c.textSecondary,
    fontSize: 12,
    lineHeight: 16,
  },
  priceHint: {
    color: '#EBB73B',
    fontSize: 12,
    fontWeight: '800' as const,
    marginTop: 2,
  },
  actionBtn: {
    width: '100%' as const,
  },
});
