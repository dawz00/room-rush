import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PhotoFinishCard } from '@/components/PhotoFinishCard';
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
  getHeadToHead,
  getMatchState,
  rematch,
  sendFriendRequest,
  sendReaction,
} from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import { playSound } from '@/lib/feedback';
import { formatDuration, formatElapsedMs, formatRatingDelta } from '@/lib/gameRules';
import { markFirstGameDone } from '@/lib/progression';
import { useMatchRealtime } from '@/lib/realtime';
import type { HeadToHead, MatchState, ReactionCode } from '@/lib/types';
import { radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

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
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const victoryPlayedRef = useRef(false);

  const [state, setState] = useState<MatchState | null>(null);
  const [rematching, setRematching] = useState(false);
  const [sentFriends, setSentFriends] = useState<Record<string, boolean>>({});
  const [sentReaction, setSentReaction] = useState<ReactionCode | null>(null);
  const [reportTarget, setReportTarget] = useState<{ id: string; username: string } | null>(null);
  const [h2h, setH2h] = useState<HeadToHead | null>(null);

  const loadState = useCallback(async () => {
    if (!id) return;
    try {
      const next = await getMatchState(id);
      setState(next);
      markFirstGameDone();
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

  useEffect(() => {
    if (!state || state.mode !== '1v1') return;
    const opp = state.players.find((p) => !p.is_me && p.user_id !== user?.id);
    if (!opp?.user_id || opp.is_bot) return;
    let active = true;
    getHeadToHead(opp.user_id)
      .then((res) => {
        if (active) setH2h(res);
      })
      .catch(() => {
        if (active) setH2h(null);
      });
    return () => {
      active = false;
    };
  }, [state, user?.id]);

  useEffect(() => {
    if (!state || victoryPlayedRef.current) return;
    const meRow = state.players.find((p) => p.is_me || p.user_id === user?.id);
    const myOutcome =
      meRow?.result ??
      (state.winner_team === null ? 'draw' : state.winner_team === meRow?.team ? 'win' : 'loss');
    if (myOutcome === 'win') {
      victoryPlayedRef.current = true;
      playSound('victory');
    }
  }, [state, user?.id]);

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
        {state.rounds.map((r) => {
          const roundWon =
            r.winner_team !== null && state.my_team !== null && r.winner_team === state.my_team;
          const pfAccent =
            r.is_draw || r.winner_team === null
              ? colors.warning
              : roundWon
                ? colors.neonLime
                : colors.error;
          return (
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
                <PhotoFinishCard
                  round={r}
                  language={language}
                  accentColor={pfAccent}
                  compact
                />
              </View>
            </View>
          );
        })}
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

      {/* Head-to-Head Rivalry Card (1v1 real human opponent) */}
      {state.mode === '1v1' &&
      opponents.length === 1 &&
      opponents[0].user_id &&
      !opponents[0].is_bot &&
      h2h &&
      h2h.total > 0 ? (
        <Card style={styles.h2hCard}>
          <Text allowFontScaling style={styles.sectionLabel}>
            {language === 'ru' ? 'ЛИЧНЫЕ ВСТРЕЧИ' : 'HEAD-TO-HEAD'}
          </Text>
          <View style={styles.h2hScoreRow}>
            <Text allowFontScaling={false} style={[styles.h2hText, { color: colors.neonLime }]}>
              {language === 'ru' ? 'ВЫ' : 'YOU'} {h2h.my_wins}
            </Text>
            <Text allowFontScaling={false} style={styles.h2hDash}>
              –
            </Text>
            <Text allowFontScaling={false} style={[styles.h2hText, { color: colors.electricBlue }]}>
              {h2h.opp_wins} @{opponents[0].username}
            </Text>
          </View>
          <View style={styles.h2hBarTrack}>
            {(() => {
              const decisive = h2h.my_wins + h2h.opp_wins;
              const myShare = decisive > 0 ? Math.round((h2h.my_wins / decisive) * 100) : 50;
              return (
                <>
                  <View
                    style={[
                      styles.h2hBarSeg,
                      { width: `${myShare}%`, backgroundColor: colors.neonLime },
                    ]}
                  />
                  <View
                    style={[
                      styles.h2hBarSeg,
                      { width: `${100 - myShare}%`, backgroundColor: colors.electricBlue },
                    ]}
                  />
                </>
              );
            })()}
          </View>
          {h2h.draws > 0 ? (
            <Text allowFontScaling={false} style={styles.h2hDraws}>
              {language === 'ru' ? `Ничьих: ${h2h.draws}` : `Draws: ${h2h.draws}`}
            </Text>
          ) : null}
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

const makeStyles = (c: PaletteColors) => ({
  content: {
    paddingVertical: spacing.lg,
    gap: spacing.md,
  },
  flex: { flex: 1 },
  hero: {
    alignItems: 'center' as const,
    gap: spacing.xs,
    paddingVertical: spacing.md,
  },
  outcome: {
    fontSize: 40,
    fontWeight: '900' as const,
    letterSpacing: 1.5,
  },
  scoreBig: {
    color: c.textPrimary,
    fontSize: 32,
    fontWeight: '900' as const,
  },
  metaStrip: {
    flexDirection: 'row' as const,
    gap: spacing.sm,
  },
  metaText: {
    color: c.textSecondary,
    fontSize: 12,
    fontWeight: '800' as const,
    letterSpacing: 0.6,
  },
  ratingCard: {
    alignItems: 'center' as const,
    gap: spacing.sm,
  },
  ratingRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
  },
  ratingNum: {
    color: c.textPrimary,
    fontSize: 26,
    fontWeight: '900' as const,
  },
  arrow: {
    color: c.textSecondary,
    fontSize: 20,
    fontWeight: '900' as const,
  },
  deltaBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  deltaText: {
    fontSize: 16,
    fontWeight: '900' as const,
  },
  unrankedSub: {
    color: c.textSecondary,
    fontSize: 13,
    textAlign: 'center' as const,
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
  reactionRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: spacing.xs,
  },
  reactionChip: {
    backgroundColor: c.surface2,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  reactionActive: {
    borderColor: c.neonLime,
    backgroundColor: c.primarySoft,
  },
  reactionText: {
    color: c.textPrimary,
    fontSize: 12,
    fontWeight: '800' as const,
  },
  receivedWrap: {
    gap: 2,
    paddingTop: spacing.xs,
  },
  receivedText: {
    color: c.electricBlue,
    fontSize: 12,
    fontWeight: '700' as const,
  },
  roundRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.surfaceBorder,
  },
  roundNum: {
    color: c.neonLime,
    fontSize: 12,
    fontWeight: '900' as const,
    width: 26,
  },
  roundEmoji: {
    fontSize: 22,
  },
  roundItem: {
    color: c.textPrimary,
    fontSize: 14,
    fontWeight: '800' as const,
  },
  timesRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: spacing.sm,
    marginTop: 2,
  },
  timeCell: {
    color: c.textSecondary,
    fontSize: 11,
    fontWeight: '600' as const,
  },
  oppRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    flexWrap: 'wrap' as const,
  },
  oppName: {
    color: c.textPrimary,
    fontSize: 14,
    fontWeight: '800' as const,
  },
  oppSub: {
    color: c.textSecondary,
    fontSize: 12,
  },
  reportLink: {
    color: c.error,
    fontSize: 12,
    fontWeight: '800' as const,
  },
  h2hCard: {
    gap: spacing.sm,
    alignItems: 'center' as const,
  },
  h2hScoreRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    flexWrap: 'wrap' as const,
    gap: spacing.sm,
  },
  h2hText: {
    fontSize: 15,
    fontWeight: '900' as const,
    letterSpacing: 0.4,
  },
  h2hDash: {
    color: c.textMuted,
    fontSize: 15,
    fontWeight: '900' as const,
  },
  h2hBarTrack: {
    width: '100%' as const,
    height: 8,
    borderRadius: radius.full,
    backgroundColor: c.surface2,
    flexDirection: 'row' as const,
    overflow: 'hidden' as const,
  },
  h2hBarSeg: {
    height: '100%' as const,
  },
  h2hDraws: {
    color: c.textMuted,
    fontSize: 11,
    fontWeight: '700' as const,
  },
  actions: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
});
