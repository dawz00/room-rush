import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ReportModal } from '@/components/ReportModal';
import {
  Avatar,
  Button,
  Card,
  LoadingState,
  Screen,
  useToast,
} from '@/components/ui';
import { localizeItemName } from '@/i18n';
import {
  getFriendlyError,
  getMatchState,
  rematch,
  sendFriendRequest,
  sendReaction,
} from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import { formatDuration, formatElapsedMs, formatRatingDelta } from '@/lib/gameRules';
import { useMatchRealtime } from '@/lib/realtime';
import type { MatchState, ReactionCode } from '@/lib/types';
import { colors, radius, spacing } from '@/theme';

const REACTIONS: ReactionCode[] = [
  'gg',
  'nice_game',
  'rematch',
  'close_match',
  'well_played',
];

export default function ResultScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, language, t } = useAuth();
  const { showToast } = useToast();

  const [state, setState] = useState<MatchState | null>(null);
  const [rematching, setRematching] = useState(false);
  const [sentFriends, setSentFriends] = useState<Record<string, boolean>>({});
  const [sentReaction, setSentReaction] = useState<ReactionCode | null>(null);
  const [reportTarget, setReportTarget] = useState<{ id: string; username: string } | null>(null);

  const loadState = useCallback(async () => {
    if (!id) return;
    try {
      const next = await getMatchState(id);
      setState(next);
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    }
  }, [id, language, showToast]);

  useEffect(() => {
    const tId = setTimeout(() => {
      void loadState();
    }, 0);
    return () => clearTimeout(tId);
  }, [loadState]);

  useMatchRealtime(
    id,
    (event) => {
      if (event === 'reaction' || event === 'state') void loadState();
    },
    5000
  );

  if (!state) {
    return (
      <Screen>
        <LoadingState label={t('common.loading')} />
      </Screen>
    );
  }

  const me = state.players.find((p) => p.is_me || p.user_id === user?.id);
  const opponents = state.players.filter((p) => !p.is_me && p.user_id !== user?.id);

  const outcome = me?.result ?? (state.winner_team === null ? 'draw' : state.winner_team === me?.team ? 'win' : 'loss');
  const outcomeTitle =
    outcome === 'win'
      ? t('result.victory')
      : outcome === 'loss'
        ? t('result.defeat')
        : t('result.draw');
  const outcomeColor =
    outcome === 'win' ? colors.neonLime : outcome === 'loss' ? colors.error : colors.warning;

  const durationMs =
    state.started_at && state.completed_at
      ? Math.max(0, Date.parse(state.completed_at) - Date.parse(state.started_at))
      : 0;

  const handleReaction = async (code: ReactionCode) => {
    setSentReaction(code);
    try {
      await sendReaction(state.id, code);
      void loadState();
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    }
  };

  const handleRematch = async () => {
    setRematching(true);
    try {
      const res = await rematch(state.id);
      router.replace({ pathname: '/lobby/[id]', params: { id: res.match_id } });
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setRematching(false);
    }
  };

  const handleAddFriend = async (userId: string) => {
    try {
      await sendFriendRequest(userId);
      setSentFriends((prev) => ({ ...prev, [userId]: true }));
      showToast(t('friends.requestSent'), 'success');
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    }
  };

  const bestOppScore = opponents.reduce((acc, o) => Math.max(acc, o.score), 0);

  return (
    <Screen scroll edges={['top', 'bottom', 'left', 'right']} contentStyle={styles.content}>
      <View style={styles.hero}>
        <Text allowFontScaling style={[styles.outcome, { color: outcomeColor }]}>
          {outcomeTitle}
        </Text>
        <Text allowFontScaling style={styles.scoreBig}>
          {me?.score ?? 0} – {bestOppScore}
        </Text>
        <View style={styles.metaStrip}>
          <Text allowFontScaling style={styles.metaText}>
            {t('result.duration')}: {formatDuration(durationMs)}
          </Text>
          <Text allowFontScaling style={styles.metaText}>·</Text>
          <Text allowFontScaling style={styles.metaText}>
            {t(`modes.${state.mode}`).toUpperCase()}
          </Text>
        </View>
      </View>

      {/* Rating change */}
      <Card accentColor={state.test_mode || !state.is_ranked ? colors.surfaceBorder : outcomeColor} style={styles.ratingCard}>
        <Text allowFontScaling style={styles.sectionLabel}>
          {state.is_ranked && !state.test_mode ? t('result.rating') : t('result.unranked')}
        </Text>
        {state.is_ranked && !state.test_mode && me?.start_rating !== null && me?.end_rating !== null ? (
          <View style={styles.ratingRow}>
            <Text allowFontScaling style={styles.ratingNum}>
              {me?.start_rating}
            </Text>
            <Text allowFontScaling style={styles.arrow}>→</Text>
            <Text allowFontScaling style={styles.ratingNum}>
              {me?.end_rating}
            </Text>
            <View
              style={[
                styles.deltaBadge,
                {
                  backgroundColor:
                    (me?.rating_change ?? 0) >= 0
                      ? 'rgba(53,200,137,0.2)'
                      : 'rgba(240,93,101,0.2)',
                },
              ]}
            >
              <Text
                allowFontScaling
                style={[
                  styles.deltaText,
                  {
                    color:
                      (me?.rating_change ?? 0) >= 0 ? colors.success : colors.error,
                  },
                ]}
              >
                {formatRatingDelta(me?.rating_change)}
              </Text>
            </View>
          </View>
        ) : (
          <Text allowFontScaling style={styles.unrankedSub}>
            {state.test_mode ? t('match.testModeBanner') : t('result.unranked')}
          </Text>
        )}
      </Card>

      {/* Reactions */}
      <Card style={styles.sectionCard}>
        <Text allowFontScaling style={styles.sectionLabel}>
          {t('result.reactions')}
        </Text>
        <View style={styles.reactionRow}>
          {REACTIONS.map((code) => (
            <Pressable
              key={code}
              onPress={() => void handleReaction(code)}
              style={[
                styles.reactionChip,
                sentReaction === code && styles.reactionActive,
              ]}
            >
              <Text allowFontScaling style={styles.reactionText}>
                {t(`result.reactionLabels.${code}`)}
              </Text>
            </Pressable>
          ))}
        </View>
        {state.reactions && state.reactions.length > 0 ? (
          <View style={styles.receivedWrap}>
            {state.reactions.slice(-4).map((r, idx) => {
              const sender = state.players.find((p) => p.user_id === r.user_id);
              return (
                <Text key={idx} allowFontScaling style={styles.receivedText}>
                  @{sender?.username ?? 'player'}: {t(`result.reactionLabels.${r.code}`)}
                </Text>
              );
            })}
          </View>
        ) : null}
      </Card>

      {/* Round breakdown */}
      <Card style={styles.sectionCard}>
        <Text allowFontScaling style={styles.sectionLabel}>
          {t('result.rounds')}
        </Text>
        {state.rounds.map((r) => (
          <View key={r.id} style={styles.roundRow}>
            <Text allowFontScaling style={styles.roundNum}>
              {t('result.roundNum', { num: r.round_number })}
            </Text>
            <Text style={styles.roundEmoji}>{r.item?.icon ?? '•'}</Text>
            <View style={styles.flex}>
              <Text allowFontScaling numberOfLines={1} style={styles.roundItem}>
                {r.item ? localizeItemName(r.item, language) : '—'}
              </Text>
              <View style={styles.timesRow}>
                {r.results.map((res) => {
                  const p = state.players.find((pl) => pl.user_id === res.user_id);
                  return (
                    <Text key={res.user_id} allowFontScaling style={styles.timeCell}>
                      {p?.is_me ? t('common.you') : `@${p?.username ?? '?'}`}:{' '}
                      {res.state === 'found' ? formatElapsedMs(res.effective_ms) : '—'}
                    </Text>
                  );
                })}
              </View>
            </View>
          </View>
        ))}
      </Card>

      {/* Opponents: Add Friend / Report */}
      {opponents.length > 0 ? (
        <Card style={styles.sectionCard}>
          {opponents.map((opp) =>
            opp.user_id ? (
              <View key={opp.user_id} style={styles.oppRow}>
                <Avatar avatarKey={opp.avatar} size={38} />
                <View style={styles.flex}>
                  <Text allowFontScaling style={styles.oppName}>
                    @{opp.username}
                  </Text>
                  <Text allowFontScaling style={styles.oppSub}>
                    {opp.rating} · {opp.score} pts
                  </Text>
                </View>
                <Button
                  title={sentFriends[opp.user_id] ? t('result.friendAdded') : t('result.addFriend')}
                  size="sm"
                  variant="secondary"
                  disabled={sentFriends[opp.user_id]}
                  onPress={() => void handleAddFriend(opp.user_id!)}
                />
                <Pressable
                  onPress={() => setReportTarget({ id: opp.user_id!, username: opp.username })}
                  hitSlop={8}
                >
                  <Text allowFontScaling style={styles.reportLink}>
                    {t('result.report')}
                  </Text>
                </Pressable>
              </View>
            ) : null
          )}
        </Card>
      ) : null}

      <View style={styles.actions}>
        <Button
          title={t('result.rematch')}
          size="lg"
          loading={rematching}
          onPress={() => void handleRematch()}
        />
        <Button
          title={t('result.returnHome')}
          variant="secondary"
          size="lg"
          onPress={() => router.replace('/(tabs)')}
        />
      </View>

      <ReportModal
        visible={Boolean(reportTarget)}
        onClose={() => setReportTarget(null)}
        userId={reportTarget?.id ?? null}
        matchId={state.id}
        username={reportTarget?.username}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingVertical: spacing.lg,
    gap: spacing.md,
  },
  flex: { flex: 1 },
  hero: {
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.md,
  },
  outcome: {
    fontSize: 40,
    fontWeight: '900',
    letterSpacing: 1.5,
  },
  scoreBig: {
    color: colors.white,
    fontSize: 32,
    fontWeight: '900',
  },
  metaStrip: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  metaText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  ratingCard: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  ratingNum: {
    color: colors.white,
    fontSize: 26,
    fontWeight: '900',
  },
  arrow: {
    color: colors.textSecondary,
    fontSize: 20,
    fontWeight: '900',
  },
  deltaBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  deltaText: {
    fontSize: 16,
    fontWeight: '900',
  },
  unrankedSub: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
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
  reactionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  reactionChip: {
    backgroundColor: colors.surface2,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  reactionActive: {
    borderColor: colors.neonLime,
    backgroundColor: 'rgba(200,244,90,0.14)',
  },
  reactionText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '800',
  },
  receivedWrap: {
    gap: 2,
    paddingTop: spacing.xs,
  },
  receivedText: {
    color: colors.electricBlue,
    fontSize: 12,
    fontWeight: '700',
  },
  roundRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.surfaceBorder,
  },
  roundNum: {
    color: colors.neonLime,
    fontSize: 12,
    fontWeight: '900',
    width: 26,
  },
  roundEmoji: {
    fontSize: 22,
  },
  roundItem: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '800',
  },
  timesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: 2,
  },
  timeCell: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  oppRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  oppName: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '800',
  },
  oppSub: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  reportLink: {
    color: colors.error,
    fontSize: 12,
    fontWeight: '800',
  },
  actions: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
});
