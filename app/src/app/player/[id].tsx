import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ReportModal } from '@/components/ReportModal';
import {
  Avatar,
  Button,
  Card,
  LoadingState,
  PlayerTags,
  RankBadge,
  Screen,
  useToast,
} from '@/components/ui';
import {
  blockUser,
  createLobby,
  getFriendlyError,
  getMatchHistory,
  getPlayerProfile,
  inviteToLobby,
  sendFriendRequest,
  unblockUser,
} from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import { formatElapsedMs, formatPercent, formatRatingDelta } from '@/lib/gameRules';
import type { MatchHistoryRow, PlayerProfile } from '@/lib/types';
import { divisionColors, radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

export default function PlayerProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, language, t } = useAuth();
  const { showToast } = useToast();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);

  const [data, setData] = useState<PlayerProfile | null>(null);
  const [recentMatches, setRecentMatches] = useState<MatchHistoryRow[]>([]);
  const [reportOpen, setReportOpen] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const [pp, hist] = await Promise.all([
        getPlayerProfile(id),
        getMatchHistory(id, 0, 3).catch(() => []),
      ]);
      setData(pp);
      setRecentMatches(hist ?? []);
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    }
  }, [id, language, showToast]);

  useEffect(() => {
    const tId = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(tId);
  }, [load]);

  if (!data) {
    return (
      <Screen>
        <LoadingState label={t('common.loading')} />
      </Screen>
    );
  }

  const p = data.profile;
  const isMe = user?.id === p.id;
  const unlockedAchievements = (data.achievements ?? []).filter((a) => Boolean(a.unlocked_at));

  const handleAddFriend = async () => {
    try {
      await sendFriendRequest(p.id);
      showToast(t('friends.requestSent'), 'success');
      void load();
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    }
  };

  const handleChallenge = async () => {
    try {
      const lobby = await createLobby('1v1', false);
      await inviteToLobby(lobby.match_id, p.id);
      router.push({ pathname: '/lobby/[id]', params: { id: lobby.match_id } });
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    }
  };

  const handleToggleBlock = async () => {
    try {
      if (data.is_blocked) {
        await unblockUser(p.id);
        showToast(t('player.unblocked'), 'info');
      } else {
        await blockUser(p.id);
        showToast(t('player.blocked'), 'info');
      }
      void load();
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    }
  };

  return (
    <Screen scroll edges={['top', 'bottom', 'left', 'right']} contentStyle={styles.content}>
      <View style={styles.navBar}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
        </Pressable>
        <Text allowFontScaling style={styles.navTitle}>
          {t('player.title')}
        </Text>
        <View style={styles.spacer} />
      </View>

      <Card style={styles.heroCard}>
        <Avatar
          avatarKey={p.avatar}
          size={80}
          ringColor={divisionColors[p.rank_tier]}
          frameCode={p.equipped_frame}
          petCode={p.equipped_pet}
          petTint={p.equipped_pet_tint}
          hatCode={p.equipped_hat}
          handCode={p.equipped_hand}
          presence={data.presence}
        />
        <Text allowFontScaling style={styles.name}>
          {p.display_name || p.username}
        </Text>
        <Text allowFontScaling style={styles.handle}>
          @{p.username}
        </Text>
        <PlayerTags
          tags={p.tags}
          equippedTitle={p.equipped_title}
          language={language}
          centered
          style={styles.tagsWrap}
        />
        <RankBadge
          tier={p.rank_tier}
          rating={p.rating}
          size="lg"
          label={t(`divisions.${p.rank_tier}`)}
        />
      </Card>

      {!isMe ? (
        <View style={styles.actionRow}>
          {!data.is_friend && data.friend_request === 'none' ? (
            <Button title={t('player.addFriend')} size="md" onPress={handleAddFriend} style={styles.flex} />
          ) : null}
          <Button
            title={t('player.challenge')}
            variant="blue"
            size="md"
            onPress={handleChallenge}
            style={styles.flex}
          />
        </View>
      ) : null}

      {p.is_private && !isMe ? (
        <Card style={styles.privateCard}>
          <Ionicons name="lock-closed-outline" size={28} color={colors.textMuted} />
          <Text allowFontScaling style={styles.privateText}>
            {t('player.privateProfile')}
          </Text>
        </Card>
      ) : (
        <>
          <View style={styles.wldRow}>
            {[
              { label: t('profile.wins'), val: p.wins, color: colors.success },
              { label: t('profile.losses'), val: p.losses, color: colors.error },
              { label: t('profile.draws'), val: p.draws, color: colors.warning },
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

          <Card style={styles.sectionCard}>
            <Text allowFontScaling style={styles.sectionLabel}>
              {t('player.stats')}
            </Text>
            {[
              { k: t('profile.accuracy'), v: formatPercent(data.stats.accuracy) },
              { k: t('profile.fastestFind'), v: formatElapsedMs(data.stats.fastest_find_ms) },
              { k: t('profile.winStreak'), v: String(data.stats.current_streak ?? p.current_streak ?? 0) },
              { k: t('profile.totalFound'), v: String(data.stats.total_items_found) },
            ].map((row) => (
              <View key={row.k} style={styles.statLine}>
                <Text allowFontScaling style={styles.statKey}>{row.k}</Text>
                <Text allowFontScaling style={styles.statVal}>{row.v}</Text>
              </View>
            ))}
          </Card>

          {recentMatches.length > 0 ? (
            <Card style={styles.sectionCard}>
              <Text allowFontScaling style={styles.sectionLabel}>
                {language === 'ru' ? 'ПОСЛЕДНИЕ МАТЧИ' : 'RECENT MATCHES'}
              </Text>
              {recentMatches.map((m) => {
                const resColor =
                  m.result === 'win' ? colors.success : m.result === 'loss' ? colors.error : colors.warning;
                const resText =
                  m.result === 'win'
                    ? language === 'ru' ? 'ПОБЕДА' : 'WIN'
                    : m.result === 'loss'
                      ? language === 'ru' ? 'ПОРАЖ.' : 'LOSS'
                      : language === 'ru' ? 'НИЧЬЯ' : 'DRAW';
                return (
                  <View
                    key={m.match_id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                      paddingVertical: 6,
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: colors.surfaceBorder,
                    }}
                  >
                    <View
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 3,
                        borderRadius: radius.sm,
                        backgroundColor: `${resColor}22`,
                        borderWidth: 1,
                        borderColor: resColor,
                      }}
                    >
                      <Text allowFontScaling={false} style={{ color: resColor, fontSize: 10, fontWeight: '900' }}>
                        {resText}
                      </Text>
                    </View>
                    <View style={styles.flex}>
                      <Text allowFontScaling style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '800' }}>
                        {m.my_score} – {m.best_opponent_score} · {t(`modes.${m.mode}Short`)}
                      </Text>
                      <Text allowFontScaling numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 11 }}>
                        {m.opponents.map((o) => `@${o.username}`).join(', ')}
                      </Text>
                    </View>
                    <Text allowFontScaling style={{ color: resColor, fontSize: 13, fontWeight: '900' }}>
                      {m.rating_change !== null ? formatRatingDelta(m.rating_change) : '—'}
                    </Text>
                  </View>
                );
              })}
            </Card>
          ) : null}

          {unlockedAchievements.length > 0 ? (
            <Card style={styles.sectionCard}>
              <Text allowFontScaling style={styles.sectionLabel}>
                {t('player.achievements')}
              </Text>
              <View style={styles.achGrid}>
                {unlockedAchievements.map((a) => (
                  <View key={a.code} style={styles.achTile}>
                    <Text style={styles.achEmoji}>{a.icon || '🏅'}</Text>
                    <Text allowFontScaling numberOfLines={2} style={styles.achTitle}>
                      {a.title}
                    </Text>
                  </View>
                ))}
              </View>
            </Card>
          ) : null}
        </>
      )}

      {!isMe ? (
        <View style={styles.dangerRow}>
          <Button
            title={data.is_blocked ? t('player.unblock') : t('player.block')}
            variant="secondary"
            size="sm"
            onPress={handleToggleBlock}
            style={styles.flex}
          />
          <Button
            title={t('player.report')}
            variant="danger"
            size="sm"
            onPress={() => setReportOpen(true)}
            style={styles.flex}
          />
        </View>
      ) : null}

      <ReportModal
        visible={reportOpen}
        onClose={() => setReportOpen(false)}
        userId={p.id}
        username={p.username}
      />
    </Screen>
  );
}

const makeStyles = (c: PaletteColors) => ({
  content: {
    paddingVertical: spacing.sm,
    gap: spacing.md,
  },
  flex: { flex: 1 },
  navBar: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  navTitle: {
    color: c.textPrimary,
    fontSize: 16,
    fontWeight: '900' as const,
    letterSpacing: 1,
  },
  spacer: { width: 40 },
  heroCard: {
    alignItems: 'center' as const,
    gap: spacing.xs,
  },
  name: {
    color: c.textPrimary,
    fontSize: 22,
    fontWeight: '900' as const,
    marginTop: spacing.xs,
  },
  handle: {
    color: c.textSecondary,
    fontSize: 14,
  },
  tagsWrap: {
    marginBottom: spacing.xs,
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
  actionRow: {
    flexDirection: 'row' as const,
    gap: spacing.sm,
  },
  privateCard: {
    alignItems: 'center' as const,
    gap: spacing.sm,
    paddingVertical: spacing.xxl,
  },
  privateText: {
    color: c.textSecondary,
    fontSize: 14,
    fontWeight: '700' as const,
  },
  sectionCard: {
    gap: spacing.sm,
  },
  sectionLabel: {
    color: c.textSecondary,
    fontSize: 11,
    fontWeight: '900' as const,
    letterSpacing: 1,
  },
  statLine: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    paddingVertical: 5,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.surfaceBorder,
  },
  statKey: { color: c.textSecondary, fontSize: 13 },
  statVal: { color: c.textPrimary, fontSize: 14, fontWeight: '800' as const },
  achGrid: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: spacing.sm },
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
  achEmoji: { fontSize: 22 },
  achTitle: { color: c.textPrimary, fontSize: 11, textAlign: 'center' as const, fontWeight: '700' as const },
  dangerRow: {
    flexDirection: 'row' as const,
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
});
