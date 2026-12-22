import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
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
} from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import { useUserRealtime } from '@/lib/realtime';
import type { MatchState, Mode, QueueStatus } from '@/lib/types';
import { colors, spacing, teamColors } from '@/theme';

function isValidMode(m: string | undefined): m is Mode {
  return m === '1v1' || m === '2v2' || m === 'ffa3' || m === 'ffa4';
}

export default function MatchmakingScreen() {
  const params = useLocalSearchParams<{ mode?: string }>();
  const mode: Mode = isValidMode(params.mode) ? params.mode : '1v1';
  const { profile, user, language, t } = useAuth();
  const { showToast } = useToast();

  const [status, setStatus] = useState<QueueStatus | null>(null);
  const [matchedState, setMatchedState] = useState<MatchState | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [cancelling, setCancelling] = useState(false);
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
            <React.Fragment key={p.user_id ?? idx}>
              {idx > 0 && matchedState.mode === '1v1' ? (
                <Text allowFontScaling style={styles.vsText}>
                  {t('common.vs')}
                </Text>
              ) : null}
              <PlayerCard
                username={p.username}
                displayName={p.display_name}
                avatar={p.avatar}
                rating={p.rating}
                rankTier={p.rank_tier}
                accentColor={teamColors[p.team] ?? colors.electricBlue}
                badgeText={matchedState.mode === '2v2' ? `T${p.team}` : p.is_me ? t('common.you') : undefined}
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

        {elapsedSec >= GAME_CONFIG.longQueueHintSec ? (
          <Card accentColor={colors.warning} style={styles.hintCard}>
            <Text allowFontScaling style={styles.hintTitle}>
              {t('matchmaking.longWaitTitle')}
            </Text>
            <Text allowFontScaling style={styles.hintBody}>
              {t('matchmaking.longWaitBody')}
            </Text>
            <Button
              title={t('matchmaking.inviteFriend')}
              variant="blue"
              size="sm"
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

const styles = StyleSheet.create({
  container: {
    justifyContent: 'space-between',
    paddingVertical: spacing.xxl,
  },
  top: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  modeTag: {
    color: colors.neonLime,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 2,
  },
  title: {
    color: colors.white,
    fontSize: 24,
    fontWeight: '900',
    textAlign: 'center',
  },
  radarWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 220,
  },
  radarRing: {
    position: 'absolute',
    borderRadius: 999,
    borderWidth: 2,
  },
  radarOuter: {
    width: 190,
    height: 190,
    borderColor: colors.electricBlue,
    backgroundColor: 'rgba(79, 124, 255, 0.14)',
  },
  radarMid: {
    width: 132,
    height: 132,
    borderColor: colors.neonLime,
    opacity: 0.4,
  },
  radarCore: {
    width: 86,
    height: 86,
    borderRadius: 43,
    backgroundColor: colors.surface2,
    borderWidth: 2,
    borderColor: colors.neonLime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timer: {
    color: colors.white,
    fontSize: 22,
    fontWeight: '900',
  },
  infoWrap: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  windowText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '800',
  },
  waitingText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  hintCard: {
    width: '100%',
    gap: spacing.sm,
    marginTop: spacing.md,
    alignItems: 'center',
  },
  hintTitle: {
    color: colors.warning,
    fontSize: 14,
    fontWeight: '900',
  },
  hintBody: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
  },
  vsContent: {
    justifyContent: 'center',
    gap: spacing.lg,
    paddingVertical: spacing.xxl,
  },
  matchedTitle: {
    color: colors.neonLime,
    fontSize: 32,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: 1,
  },
  vsList: {
    gap: spacing.sm,
  },
  vsText: {
    color: colors.electricBlue,
    fontSize: 22,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: 2,
  },
  starting: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: 1,
  },
});
