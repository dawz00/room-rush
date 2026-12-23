import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { Button, Card, PlayerCard, Screen, useToast } from '@/components/ui';
import { GAME_CONFIG } from '@/config/app';
import { trackEvent } from '@/lib/analytics';
import {
  cancelQueue,
  createLobby,
  getFriendlyError,
  getMatchState,
  joinQueue,
  queueStatus,
  startBotMatch,
} from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import { useUserRealtime } from '@/lib/realtime';
import type { MatchState, Mode, QueueStatus } from '@/lib/types';
import { spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

function isValidMode(m: string | undefined): m is Mode {
  return m === '1v1' || m === '2v2' || m === 'ffa3' || m === 'ffa4';
}

export default function MatchmakingScreen() {
  const params = useLocalSearchParams<{ mode?: string }>();
  const mode: Mode = isValidMode(params.mode) ? params.mode : '1v1';
  const { profile, user, language, t } = useAuth();
  const { showToast } = useToast();
  const { colors, teamColors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);

  const [status, setStatus] = useState<QueueStatus | null>(null);
  const [matchedState, setMatchedState] = useState<MatchState | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [cancelling, setCancelling] = useState(false);
  const [startingBot, setStartingBot] = useState(false);
  const [botOfferDismissedAt, setBotOfferDismissedAt] = useState<number | null>(null);
  const matchedRef = useRef(false);

  const pulse = useSharedValue(0.65);

  useEffect(() => {
    pulse.value = withRepeat(
      withTiming(1.18, { duration: 1200, easing: Easing.out(Easing.ease) }),
      -1,
      true
    );
  }, [pulse]);

  const radarStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
    opacity: 1.35 - pulse.value * 0.65,
  }));

  const handleMatched = useCallback(async (matchId: string) => {
    if (matchedRef.current) return;
    matchedRef.current = true;
    trackEvent('match_found', { mode });
    try {
      const state = await getMatchState(matchId);
      setMatchedState(state);
    } catch {
      // Navigate straight away if state fetch fails
    }
    setTimeout(() => {
      router.replace({ pathname: '/match/[id]', params: { id: matchId } });
    }, 1800);
  }, [mode]);

  useEffect(() => {
    let active = true;
    const start = async () => {
      try {
        const res = await joinQueue(mode);
        if (!active) return;
        setStatus(res);
        if (res.status === 'matched' && res.match_id) {
          void handleMatched(res.match_id);
        }
      } catch (err) {
        if (!active) return;
        showToast(getFriendlyError(err, language), 'error');
        router.back();
      }
    };
    void start();

    const poll = setInterval(() => {
      if (matchedRef.current) return;
      queueStatus()
        .then((res) => {
          if (!active) return;
          setStatus(res);
          if (res.status === 'matched' && res.match_id) {
            void handleMatched(res.match_id);
          }
        })
        .catch(() => {});
    }, 2000);

    const timer = setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);

    return () => {
      active = false;
      clearInterval(poll);
      clearInterval(timer);
    };
  }, [mode, handleMatched, language, showToast]);

  useUserRealtime(user?.id, (event, payload) => {
    if (event === 'matched' && payload?.match_id) {
      void handleMatched(String(payload.match_id));
    }
  });

  const handleCancel = async () => {
    setCancelling(true);
    try {
      await cancelQueue();
    } catch {
      // ignore
    } finally {
      router.replace('/(tabs)');
    }
  };

  const handleCreateFriendLobby = async () => {
    try {
      await cancelQueue().catch(() => {});
      const lobby = await createLobby(mode, false);
      router.replace({ pathname: '/lobby/[id]', params: { id: lobby.match_id } });
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    }
  };

  const handlePlayBot = async () => {
    if (startingBot || matchedRef.current) return;
    setStartingBot(true);
    matchedRef.current = true;
    try {
      const res = await startBotMatch(mode);
      trackEvent('match_found', { mode, source: 'bot_offer' });
      router.replace({ pathname: '/match/[id]', params: { id: res.match_id } });
    } catch (err) {
      matchedRef.current = false;
      setStartingBot(false);
      showToast(getFriendlyError(err, language), 'error');
    }
  };

  const showBotOffer =
    elapsedSec >= GAME_CONFIG.longQueueHintSec &&
    (botOfferDismissedAt === null || elapsedSec - botOfferDismissedAt >= 20);

  if (matchedState) {
    return (
      <Screen edges={['top', 'bottom', 'left', 'right']} contentStyle={styles.vsContent}>
        <Text allowFontScaling style={styles.matchedTitle}>
          {t('matchmaking.matched')}
        </Text>
        <Text allowFontScaling style={styles.modeTag}>
          {t(`modes.${matchedState.mode}`).toUpperCase()}
        </Text>
        <View style={styles.vsList}>
          {matchedState.players.map((p, idx) => (
            <React.Fragment key={p.user_id ?? `bot-${idx}`}>
              {idx > 0 && matchedState.mode === '1v1' ? (
                <Text allowFontScaling style={styles.vsText}>
                  {t('common.vs')}
                </Text>
              ) : null}
              <PlayerCard
                username={p.username}
                displayName={p.is_bot ? `[BOT] ${p.display_name}` : p.display_name}
                avatar={p.avatar}
                rating={p.rating}
                rankTier={p.rank_tier}
                accentColor={teamColors[p.team] ?? colors.electricBlue}
                badgeText={
                  p.is_bot
                    ? 'BOT'
                    : matchedState.mode === '2v2'
                      ? `T${p.team}`
                      : p.is_me
                        ? t('common.you')
                        : undefined
                }
              />
            </React.Fragment>
          ))}
        </View>
        <Text allowFontScaling style={styles.starting}>
          {t('matchmaking.startingIn')}
        </Text>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']} contentStyle={styles.container}>
      <View style={styles.top}>
        <Text allowFontScaling style={styles.modeTag}>
          {t(`modes.${mode}`).toUpperCase()}
        </Text>
        <Text allowFontScaling style={styles.title}>
          {status ? t('matchmaking.searching') : t('matchmaking.connecting')}
        </Text>
      </View>

      <View style={styles.radarWrap}>
        <Animated.View style={[styles.radarRing, styles.radarOuter, radarStyle]} />
        <View style={[styles.radarRing, styles.radarMid]} />
        <View style={styles.radarCore}>
          <Text allowFontScaling style={styles.timer}>
            {elapsedSec}s
          </Text>
        </View>
      </View>

      <View style={styles.infoWrap}>
        <Text allowFontScaling style={styles.windowText}>
          {t('matchmaking.ratingWindow', {
            rating: profile?.rating ?? 1000,
            window: status?.rating_window ?? 150,
          })}
        </Text>
        <Text allowFontScaling style={styles.waitingText}>
          {t('matchmaking.waitingCount', { count: status?.waiting_count ?? 1 })}
        </Text>

        {showBotOffer ? (
          <Card accentColor={colors.electricBlue} style={styles.hintCard}>
            <Text allowFontScaling style={styles.hintTitle}>
              {language === 'ru' ? '🤖 Сыграть с [BOT]?' : '🤖 Play vs [BOT]?'}
            </Text>
            <Text allowFontScaling style={styles.hintBody}>
              {language === 'ru'
                ? 'Живого соперника пока нет — можно сразу размяться с ботом без влияния на рейтинг или подождать ещё.'
                : 'No live opponent yet — jump into an unranked practice match vs [BOT] right away, or keep waiting.'}
            </Text>
            <View style={styles.offerButtons}>
              <Button
                title={language === 'ru' ? '🤖 СЫГРАТЬ С БОТОМ' : '🤖 PLAY VS [BOT]'}
                variant="primary"
                size="sm"
                loading={startingBot}
                onPress={() => void handlePlayBot()}
              />
              <Button
                title={language === 'ru' ? 'ЖДАТЬ ДАЛЬШЕ' : 'KEEP WAITING'}
                variant="secondary"
                size="sm"
                disabled={startingBot}
                onPress={() => setBotOfferDismissedAt(elapsedSec)}
              />
            </View>
            <Button
              title={t('matchmaking.inviteFriend')}
              variant="ghost"
              size="sm"
              disabled={startingBot}
              onPress={() => void handleCreateFriendLobby()}
            />
          </Card>
        ) : null}
      </View>

      <Button
        title={t('matchmaking.cancel')}
        variant="secondary"
        size="lg"
        loading={cancelling}
        onPress={() => void handleCancel()}
      />
    </Screen>
  );
}

const makeStyles = (c: PaletteColors) => ({
  container: {
    justifyContent: 'space-between' as const,
    paddingVertical: spacing.xxl,
  },
  top: {
    alignItems: 'center' as const,
    gap: spacing.xs,
  },
  modeTag: {
    color: c.neonLime,
    fontSize: 13,
    fontWeight: '900' as const,
    letterSpacing: 2,
  },
  title: {
    color: c.textPrimary,
    fontSize: 24,
    fontWeight: '900' as const,
    textAlign: 'center' as const,
  },
  radarWrap: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    height: 220,
  },
  radarRing: {
    position: 'absolute' as const,
    borderRadius: 999,
    borderWidth: 2,
  },
  radarOuter: {
    width: 190,
    height: 190,
    borderColor: c.electricBlue,
    backgroundColor: c.accentSoft,
  },
  radarMid: {
    width: 132,
    height: 132,
    borderColor: c.neonLime,
    opacity: 0.4,
  },
  radarCore: {
    width: 86,
    height: 86,
    borderRadius: 43,
    backgroundColor: c.surface2,
    borderWidth: 2,
    borderColor: c.neonLime,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  timer: {
    color: c.textPrimary,
    fontSize: 22,
    fontWeight: '900' as const,
  },
  infoWrap: {
    alignItems: 'center' as const,
    gap: spacing.sm,
  },
  windowText: {
    color: c.textPrimary,
    fontSize: 15,
    fontWeight: '800' as const,
  },
  waitingText: {
    color: c.textSecondary,
    fontSize: 13,
    fontWeight: '600' as const,
  },
  hintCard: {
    width: '100%' as const,
    gap: spacing.sm,
    marginTop: spacing.md,
    alignItems: 'center' as const,
  },
  hintTitle: {
    color: c.electricBlue,
    fontSize: 15,
    fontWeight: '900' as const,
  },
  hintBody: {
    color: c.textSecondary,
    fontSize: 13,
    textAlign: 'center' as const,
    lineHeight: 18,
  },
  offerButtons: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    justifyContent: 'center' as const,
    gap: spacing.sm,
    width: '100%' as const,
  },
  vsContent: {
    justifyContent: 'center' as const,
    gap: spacing.lg,
    paddingVertical: spacing.xxl,
  },
  matchedTitle: {
    color: c.neonLime,
    fontSize: 32,
    fontWeight: '900' as const,
    textAlign: 'center' as const,
    letterSpacing: 1,
  },
  vsList: {
    gap: spacing.sm,
  },
  vsText: {
    color: c.electricBlue,
    fontSize: 22,
    fontWeight: '900' as const,
    textAlign: 'center' as const,
    letterSpacing: 2,
  },
  starting: {
    color: c.textSecondary,
    fontSize: 14,
    fontWeight: '800' as const,
    textAlign: 'center' as const,
    letterSpacing: 1,
  },
});
