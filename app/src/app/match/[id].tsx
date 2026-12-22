import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Image,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  Avatar,
  Button,
  Card,
  ItemCard,
  LoadingState,
  PlayerCard,
  Scoreboard,
  Screen,
  Timer,
  useToast,
} from '@/components/ui';
import { WebCameraView } from '@/components/WebCameraView';
import { GAME_CONFIG } from '@/config/app';
import { localizeItemName } from '@/i18n';
import { trackEvent } from '@/lib/analytics';
import {
  forfeitMatch,
  getFriendlyError,
  getMatchState,
  heartbeat,
  requestSkip,
  submitPhoto,
  tickMatch,
} from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import { triggerHaptic } from '@/lib/feedback';
import { clampElapsedMs, formatElapsedMs, formatSeconds } from '@/lib/gameRules';
import { useMatchRealtime } from '@/lib/realtime';
import { getMonotonicMs, getServerNowMs, syncServerTime } from '@/lib/timeSync';
import type { MatchState, Round, SubmitPhotoResult } from '@/lib/types';
import { colors, radius, spacing, teamColors } from '@/theme';

type CapturePhase = 'idle' | 'camera' | 'confirm' | 'verifying';

interface CapturedPhoto {
  uri: string;
  base64: string;
  capturedElapsedMs: number;
  roundId: string;
}

export default function MatchScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, language, t } = useAuth();
  const { showToast } = useToast();
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  const [state, setState] = useState<MatchState | null>(null);
  const [nowMs, setNowMs] = useState(() => getServerNowMs());
  const [capturePhase, setCapturePhase] = useState<CapturePhase>('idle');
  const [torch, setTorch] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [photo, setPhoto] = useState<CapturedPhoto | null>(null);
  const [verifyStep, setVerifyStep] = useState<1 | 2>(1);
  const [verifySlow, setVerifySlow] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<SubmitPhotoResult | null>(null);
  const [skipLoading, setSkipLoading] = useState(false);

  const cameraRef = useRef<CameraView | null>(null);
  const itemShownRef = useRef<{ roundId: string; monoMs: number } | null>(null);
  const tickedRoundRef = useRef<string | null>(null);
  const navigatedResultRef = useRef(false);
  const stateRef = useRef<MatchState | null>(null);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const fetchState = useCallback(async () => {
    if (!id) return;
    try {
      const next = await getMatchState(id);
      setState(next);
      if (next.status === 'completed' && !navigatedResultRef.current) {
        navigatedResultRef.current = true;
        router.replace({ pathname: '/result/[id]', params: { id: next.id } });
      }
      if (next.status === 'cancelled' && !navigatedResultRef.current) {
        navigatedResultRef.current = true;
        router.replace('/(tabs)');
      }
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    }
  }, [id, language, showToast]);

  // Initial load + time sync
  useEffect(() => {
    void syncServerTime(true).then(() => setNowMs(getServerNowMs()));
    const tId = setTimeout(() => {
      void fetchState();
    }, 0);
    return () => clearTimeout(tId);
  }, [fetchState]);

  // Realtime + 3s polling fallback
  useMatchRealtime(id, (event) => {
    if (event === 'state') void fetchState();
  });

  // Match heartbeat every 5s
  useEffect(() => {
    if (!id) return;
    void heartbeat(id).catch(() => {});
    const hb = setInterval(() => {
      void heartbeat(id).catch(() => {});
    }, GAME_CONFIG.heartbeatMatchMs);
    return () => clearInterval(hb);
  }, [id]);

  // AppState resume handler: resync time + refetch state
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        void syncServerTime(true).then(() => {
          setNowMs(getServerNowMs());
          void fetchState();
        });
      }
    });
    return () => sub.remove();
  }, [fetchState]);

  // Smooth local clock tick synced to server offset
  useEffect(() => {
    const tick = setInterval(() => {
      const serverNow = getServerNowMs();
      setNowMs(serverNow);

      const cur = stateRef.current;
      const r = cur?.current_round;
      if (!cur || !r) return;

      // Trigger idempotent tick_match when countdown starts or deadline passes
      const deadlineMs = Date.parse(r.deadline_at);
      if (
        (r.status === 'active' || r.status === 'countdown') &&
        serverNow > deadlineMs + 600 &&
        tickedRoundRef.current !== `${r.id}:deadline`
      ) {
        tickedRoundRef.current = `${r.id}:deadline`;
        void tickMatch(cur.id)
          .then((updated) => setState(updated))
          .catch(() => {});
      }
      if (
        r.status === 'completed' &&
        r.completed_at &&
        serverNow > Date.parse(r.completed_at) + 4200 &&
        tickedRoundRef.current !== `${r.id}:next`
      ) {
        tickedRoundRef.current = `${r.id}:next`;
        void tickMatch(cur.id)
          .then((updated) => setState(updated))
          .catch(() => {});
      }
    }, 150);
    return () => clearInterval(tick);
  }, []);

  // Track the exact monotonic timestamp when each round's item becomes visible locally
  const currentRound: Round | null = state?.current_round ?? null;
  const currentRoundId = currentRound?.id ?? null;
  const currentRoundItemId = currentRound?.item?.id ?? null;
  const currentRoundStatus = currentRound?.status ?? null;

  useEffect(() => {
    if (!currentRoundId || !currentRoundItemId) return;
    if (itemShownRef.current?.roundId !== currentRoundId) {
      itemShownRef.current = { roundId: currentRoundId, monoMs: getMonotonicMs() };
      const tId = setTimeout(() => {
        setFeedback(null);
        setPhoto(null);
        setVerifyError(null);
        setCapturePhase('idle');
        setTorch(false);
      }, 0);
      return () => clearTimeout(tId);
    }
  }, [currentRoundId, currentRoundItemId]);

  // Reset camera overlay if round finishes
  useEffect(() => {
    if (currentRoundStatus === 'completed' || currentRoundStatus === 'skipped') {
      if (capturePhase !== 'idle') {
        const tId = setTimeout(() => {
          setCapturePhase('idle');
          setTorch(false);
        }, 0);
        return () => clearTimeout(tId);
      }
    }
  }, [currentRoundStatus, capturePhase]);

  if (!state) {
    return (
      <Screen>
        <LoadingState label={t('common.loading')} />
      </Screen>
    );
  }

  const me = state.players.find((p) => p.is_me || p.user_id === user?.id);
  const myResult = currentRound?.results.find((r) => r.user_id === (me?.user_id ?? user?.id));
  const roundStartedMs = currentRound ? Date.parse(currentRound.started_at) : 0;
  const roundDeadlineMs = currentRound ? Date.parse(currentRound.deadline_at) : 0;
  const countdownRemaining = Math.max(0, (roundStartedMs - nowMs) / 1000);
  const huntRemaining = Math.max(0, (roundDeadlineMs - nowMs) / 1000);
  const totalSeconds = state.round_seconds || GAME_CONFIG.roundSeconds;
  const isOvertime = (currentRound?.round_number ?? 0) > GAME_CONFIG.maxRegularRounds;

  const myState = myResult?.state ?? 'searching';
  const attemptsUsed = myResult?.attempts ?? 0;
  const attemptsLeft = Math.max(0, state.max_attempts - attemptsUsed);
  const skipVotes = currentRound?.results.filter((r) => r.skip_requested).length ?? 0;
  const mySkipRequested = Boolean(myResult?.skip_requested);
  const skipDisabled = Boolean(me?.skip_used) || myState === 'found' || myState === 'out_of_attempts' || skipLoading;

  const handleOpenCamera = async () => {
    if (Platform.OS !== 'web') {
      if (!cameraPermission?.granted) {
        const res = await requestCameraPermission();
        if (!res.granted) {
          setCapturePhase('camera');
          return;
        }
      }
    }
    triggerHaptic('medium');
    setVerifyError(null);
    setCapturePhase('camera');
  };

  const handleTakePhoto = async () => {
    if (!cameraRef.current || !currentRound || capturing) return;
    setCapturing(true);
    try {
      const pic = await cameraRef.current.takePictureAsync({
        quality: 0.75,
        skipProcessing: false,
      });
      const shownAt = itemShownRef.current?.roundId === currentRound.id
        ? itemShownRef.current.monoMs
        : getMonotonicMs();
      const elapsedMs = clampElapsedMs(getMonotonicMs() - shownAt, totalSeconds);

      // Resize max 1024px wide, JPEG 0.6, base64 using SDK 58 ImageManipulator API
      const ctx = ImageManipulator.manipulate(pic.uri, {
        maxWidth: GAME_CONFIG.imageMaxWidth,
      });
      if (pic.width > GAME_CONFIG.imageMaxWidth) {
        ctx.resize({ width: GAME_CONFIG.imageMaxWidth });
      }
      const rendered = await ctx.renderAsync();
      const saved = await rendered.saveAsync({
        compress: GAME_CONFIG.imageQuality,
        format: SaveFormat.JPEG,
        base64: true,
      });

      if (!saved.base64) {
        throw new Error('Could not encode photo');
      }

      triggerHaptic('light');
      setPhoto({
        uri: saved.uri,
        base64: saved.base64,
        capturedElapsedMs: elapsedMs,
        roundId: currentRound.id,
      });
      setTorch(false);
      setCapturePhase('confirm');
    } catch {
      showToast(t('verify.BAD_REQUEST'), 'error');
    } finally {
      setCapturing(false);
    }
  };

  const handleSubmitPhoto = async () => {
    if (!photo) return;
    setCapturePhase('verifying');
    setVerifyStep(1);
    setVerifySlow(false);
    setVerifyError(null);

    const stepTimer = setTimeout(() => setVerifyStep(2), 1400);
    const slowTimer = setTimeout(() => setVerifySlow(true), GAME_CONFIG.verifyingSlowMs);

    try {
      const res = await submitPhoto({
        round_id: photo.roundId,
        captured_elapsed_ms: photo.capturedElapsedMs,
        image_base64: photo.base64,
      });
      clearTimeout(stepTimer);
      clearTimeout(slowTimer);
      setFeedback(res);
      setCapturePhase('idle');
      if (res.status === 'accepted') {
        triggerHaptic('success');
        trackEvent('photo_accepted', { mode: state.mode });
      } else {
        triggerHaptic('error');
        trackEvent('photo_rejected', { reason: res.reason_code });
      }
      void fetchState();
    } catch {
      clearTimeout(stepTimer);
      clearTimeout(slowTimer);
      setVerifyError(t('match.verifyErrorRetry'));
    }
  };

  const handleSkip = async () => {
    if (skipDisabled) return;
    setSkipLoading(true);
    try {
      const updated = await requestSkip(state.id);
      setState(updated);
      triggerHaptic('warning');
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setSkipLoading(false);
    }
  };

  const handleForfeit = () => {
    Alert.alert(t('match.forfeitConfirmTitle'), t('match.forfeitConfirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('match.forfeit'),
        style: 'destructive',
        onPress: () => {
          void forfeitMatch(state.id)
            .then(() => fetchState())
            .catch((err) => showToast(getFriendlyError(err, language), 'error'));
        },
      },
    ]);
  };

  const statusLabel = (s: string) => {
    switch (s) {
      case 'verifying':
        return t('match.statusVerifying');
      case 'found':
        return t('match.statusFound');
      case 'out_of_attempts':
        return t('match.statusOut');
      case 'missed':
        return t('match.statusMissed');
      default:
        return t('match.statusSearching');
    }
  };

  const testBanner = state.test_mode ? (
    <View style={styles.testBanner}>
      <Text allowFontScaling style={styles.testBannerText}>
        {t('match.testModeBanner')}
      </Text>
    </View>
  ) : null;

  // --- Phase: Full-screen Camera (only mounted when user taps Found It) ---
  if (capturePhase === 'camera' && currentRound?.item) {
    const itemName = localizeItemName(currentRound.item, language);
    if (Platform.OS === 'web') {
      return (
        <WebCameraView
          maxWidth={GAME_CONFIG.imageMaxWidth}
          quality={GAME_CONFIG.imageQuality}
          itemIcon={currentRound.item.icon}
          itemLabel={itemName}
          hintText={t('match.cameraHint')}
          timeText={`${formatSeconds(huntRemaining)}s`}
          cancelLabel={t('common.back')}
          errorTitle={t('match.cameraPermissionTitle')}
          errorBody={t('match.cameraPermissionBody')}
          onCancel={() => setCapturePhase('idle')}
          onCapture={({ uri, base64 }) => {
            const shownAt = itemShownRef.current?.roundId === currentRound.id
              ? itemShownRef.current.monoMs
              : getMonotonicMs();
            const elapsedMs = clampElapsedMs(getMonotonicMs() - shownAt, totalSeconds);
            triggerHaptic('light');
            setPhoto({
              uri,
              base64,
              capturedElapsedMs: elapsedMs,
              roundId: currentRound.id,
            });
            setCapturePhase('confirm');
          }}
        />
      );
    }

    if (!cameraPermission?.granted) {
      return (
        <Screen edges={['top', 'bottom', 'left', 'right']} contentStyle={styles.centered}>
          <Card style={styles.permCard}>
            <Ionicons name="camera-outline" size={44} color={colors.neonLime} />
            <Text allowFontScaling style={styles.permTitle}>
              {t('match.cameraPermissionTitle')}
            </Text>
            <Text allowFontScaling style={styles.permBody}>
              {t('match.cameraPermissionBody')}
            </Text>
            <Button
              title={cameraPermission?.canAskAgain ? t('match.allowCamera') : t('match.openSettings')}
              size="lg"
              onPress={() => {
                if (cameraPermission?.canAskAgain) {
                  void requestCameraPermission();
                } else {
                  void Linking.openSettings();
                }
              }}
            />
            <Button title={t('common.cancel')} variant="ghost" onPress={() => setCapturePhase('idle')} />
          </Card>
        </Screen>
      );
    }

    return (
      <View style={styles.cameraRoot}>
        {/* In expo-camera SDK 58, autofocus="off" enables continuous auto-focus */}
        <CameraView
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          facing="back"
          autofocus="off"
          enableTorch={torch}
        />
        <View style={styles.cameraTop}>
          <View style={styles.cameraHeaderRow}>
            <Pressable onPress={() => setCapturePhase('idle')} style={styles.camIconBtn}>
              <Ionicons name="close" size={24} color={colors.white} />
            </Pressable>
            <View style={styles.camItemPill}>
              <Text style={styles.camItemEmoji}>{currentRound.item.icon}</Text>
              <Text allowFontScaling numberOfLines={1} style={styles.camItemText}>
                {itemName.toUpperCase()}
              </Text>
            </View>
            <View style={styles.camTimerPill}>
              <Text allowFontScaling={false} style={styles.camTimerText}>
                {formatSeconds(huntRemaining)}s
              </Text>
            </View>
          </View>
          <Text allowFontScaling style={styles.camHint}>
            {t('match.cameraHint')}
          </Text>
        </View>

        <View style={styles.cameraBottom}>
          <Pressable onPress={() => setTorch((v) => !v)} style={styles.camIconBtn}>
            <Ionicons
              name={torch ? 'flash' : 'flash-off'}
              size={22}
              color={torch ? colors.neonLime : colors.white}
            />
          </Pressable>
          <Pressable
            onPress={() => void handleTakePhoto()}
            disabled={capturing}
            style={({ pressed }) => [styles.shutterOuter, pressed && { transform: [{ scale: 0.94 }] }]}
          >
            {capturing ? (
              <ActivityIndicator color={colors.inkOnLime} />
            ) : (
              <View style={styles.shutterInner} />
            )}
          </Pressable>
          <View style={styles.camSpacer} />
        </View>
      </View>
    );
  }

  // --- Phase: Confirm Photo ---
  if (capturePhase === 'confirm' && photo) {
    return (
      <Screen edges={['top', 'bottom', 'left', 'right']} contentStyle={styles.confirmContent}>
        {testBanner}
        <View style={styles.confirmHeader}>
          <Text allowFontScaling style={styles.confirmTitle}>
            {t('match.confirmTitle')}
          </Text>
          <Text allowFontScaling style={styles.confirmTime}>
            {formatSeconds(huntRemaining)}s
          </Text>
        </View>
        <View style={styles.previewWrap}>
          <Image source={{ uri: photo.uri }} style={styles.previewImg} resizeMode="cover" />
        </View>
        <View style={styles.confirmActions}>
          <Button
            title={t('match.confirmSubmit')}
            size="lg"
            onPress={() => void handleSubmitPhoto()}
          />
          <Button
            title={t('match.retake')}
            variant="secondary"
            size="md"
            onPress={() => {
              setPhoto(null);
              setCapturePhase('camera');
            }}
          />
        </View>
      </Screen>
    );
  }

  // --- Phase: Verifying ---
  if (capturePhase === 'verifying') {
    return (
      <Screen edges={['top', 'bottom', 'left', 'right']} contentStyle={styles.centered}>
        {testBanner}
        <Card style={styles.verifyCard}>
          {verifyError ? (
            <>
              <Ionicons name="cloud-offline" size={44} color={colors.error} />
              <Text allowFontScaling style={styles.verifyTitle}>
                {verifyError}
              </Text>
              <Text allowFontScaling style={styles.confirmTime}>
                {formatSeconds(huntRemaining)}s
              </Text>
              <Button
                title={t('common.retry')}
                size="lg"
                disabled={huntRemaining <= 0}
                onPress={() => void handleSubmitPhoto()}
              />
              <Button
                title={t('common.cancel')}
                variant="secondary"
                onPress={() => setCapturePhase('idle')}
              />
            </>
          ) : (
            <>
              <ActivityIndicator size="large" color={colors.neonLime} />
              <Text allowFontScaling style={styles.verifyTitle}>
                {verifyStep === 1 ? t('match.verifyingStep1') : t('match.verifyingStep2')}
              </Text>
              {verifySlow ? (
                <Text allowFontScaling style={styles.verifySlow}>
                  {t('match.verifyingSlow')}
                </Text>
              ) : null}
              <Text allowFontScaling style={styles.confirmTime}>
                {formatSeconds(huntRemaining)}s
              </Text>
            </>
          )}
        </Card>
      </Screen>
    );
  }

  // --- Phase: Pre-match VS ---
  if (state.status === 'starting' || !currentRound) {
    return (
      <Screen edges={['top', 'bottom', 'left', 'right']} contentStyle={styles.centered}>
        {testBanner}
        <Text allowFontScaling style={styles.vsKicker}>
          {t(`modes.${state.mode}`).toUpperCase()}
        </Text>
        <Text allowFontScaling style={styles.vsHeading}>
          {t('match.getReady')}
        </Text>
        <View style={styles.vsList}>
          {state.players.map((p, idx) => (
            <PlayerCard
              key={p.user_id ?? idx}
              username={p.username}
              displayName={p.display_name}
              avatar={p.avatar}
              rating={p.rating}
              rankTier={p.rank_tier}
              accentColor={teamColors[p.team] ?? colors.electricBlue}
              badgeText={p.is_me ? t('common.you') : undefined}
            />
          ))}
        </View>
      </Screen>
    );
  }

  // --- Phase: Countdown 3-2-1 (item hidden until started_at) ---
  if (currentRound.status === 'countdown' || !currentRound.item) {
    return (
      <Screen edges={['top', 'bottom', 'left', 'right']} contentStyle={styles.centered}>
        {testBanner}
        <Scoreboard
          players={state.players}
          myTeam={state.my_team}
          targetScore={state.target_score}
          youLabel={t('match.you')}
          teamLabelPrefix={t('match.teamPrefix')}
        />
        <View style={styles.countdownBody}>
          <Text allowFontScaling style={styles.roundBadge}>
            {isOvertime
              ? t('match.overtime', { num: currentRound.round_number - GAME_CONFIG.maxRegularRounds })
              : t('match.roundOf', { num: currentRound.round_number })}
          </Text>
          <Text allowFontScaling style={styles.getReady}>
            {t('match.getReady')}
          </Text>
          <Text allowFontScaling={false} style={styles.bigCountdown}>
            {countdownRemaining > 0 ? Math.ceil(countdownRemaining) : 'GO!'}
          </Text>
        </View>
      </Screen>
    );
  }

  // --- Phase: Round Result Overlay ---
  if (currentRound.status === 'completed' || currentRound.status === 'skipped') {
    const won =
      currentRound.winner_team !== null &&
      state.my_team !== null &&
      currentRound.winner_team === state.my_team;
    const overlayTitle =
      currentRound.status === 'skipped'
        ? t('match.roundSkipped')
        : currentRound.is_draw || currentRound.winner_team === null
          ? t('match.roundDraw')
          : won
            ? t('match.roundWin')
            : t('match.roundLoss');
    const overlayColor =
      currentRound.status === 'skipped'
        ? colors.warning
        : currentRound.is_draw || currentRound.winner_team === null
          ? colors.warning
          : won
            ? colors.neonLime
            : colors.error;
    const nextIn = currentRound.completed_at
      ? Math.max(0, 4 - (nowMs - Date.parse(currentRound.completed_at)) / 1000)
      : 3;

    return (
      <Screen edges={['top', 'bottom', 'left', 'right']} contentStyle={styles.content}>
        {testBanner}
        <Scoreboard
          players={state.players}
          myTeam={state.my_team}
          targetScore={state.target_score}
          youLabel={t('match.you')}
          teamLabelPrefix={t('match.teamPrefix')}
        />
        <Card accentColor={overlayColor} style={styles.overlayCard}>
          <Text allowFontScaling style={[styles.overlayTitle, { color: overlayColor }]}>
            {overlayTitle}
          </Text>
          <Text style={styles.bigEmoji}>{currentRound.item.icon}</Text>
          <Text allowFontScaling style={styles.overlayItem}>
            {localizeItemName(currentRound.item, language).toUpperCase()}
          </Text>
          <View style={styles.resultsList}>
            {currentRound.results.map((r) => {
              const p = state.players.find((pl) => pl.user_id === r.user_id);
              return (
                <View key={r.user_id} style={styles.resultLine}>
                  <Avatar avatarKey={p?.avatar} size={30} />
                  <Text allowFontScaling style={styles.resultPlayer}>
                    {p?.is_me ? t('common.you') : `@${p?.username ?? '?'}`}
                  </Text>
                  <Text allowFontScaling style={styles.resultTime}>
                    {r.state === 'found' ? formatElapsedMs(r.effective_ms) : statusLabel(r.state)}
                  </Text>
                </View>
              );
            })}
          </View>
          <Text allowFontScaling style={styles.nextRound}>
            {t('match.nextRoundIn', { sec: formatSeconds(nextIn) })}
          </Text>
        </Card>
      </Screen>
    );
  }

  // --- Phase: Active Hunting ---
  return (
    <Screen scroll edges={['top', 'bottom', 'left', 'right']} contentStyle={styles.content}>
      {testBanner}

      <View style={styles.topRow}>
        <Text allowFontScaling style={styles.roundBadge}>
          {isOvertime
            ? t('match.overtime', { num: currentRound.round_number - GAME_CONFIG.maxRegularRounds })
            : t('match.roundOf', { num: currentRound.round_number })}
        </Text>
        <Pressable onPress={handleForfeit} hitSlop={10}>
          <Text allowFontScaling style={styles.forfeitText}>
            {t('match.forfeit')}
          </Text>
        </Pressable>
      </View>

      <Scoreboard
        players={state.players}
        myTeam={state.my_team}
        targetScore={state.target_score}
        youLabel={t('match.you')}
        teamLabelPrefix={t('match.teamPrefix')}
      />

      <ItemCard
        item={currentRound.item}
        language={language}
        categoryLabel={t(`categories.${currentRound.item.category}`)}
        difficultyLabel={t(`difficulty.${currentRound.item.difficulty}`)}
        targetLabel={t('match.targetItem')}
      />

      <View style={styles.timerWrap}>
        <Timer
          remainingSeconds={huntRemaining}
          totalSeconds={totalSeconds}
          size={118}
          unitLabel={t('match.secUnit')}
        />
      </View>

      {/* Feedback Banner */}
      {myState === 'found' ? (
        <Card accentColor={colors.success} style={styles.feedbackCard}>
          <Text allowFontScaling style={[styles.feedbackTitle, { color: colors.success }]}>
            {t('match.verifiedTitle')} {t('match.youFoundIt')}
          </Text>
          <Text allowFontScaling style={styles.feedbackTime}>
            {formatElapsedMs(myResult?.effective_ms ?? feedback?.effective_ms)}
          </Text>
          <Text allowFontScaling style={styles.feedbackSub}>
            {t('match.waitingOpponent')}
          </Text>
        </Card>
      ) : feedback && feedback.status === 'rejected' ? (
        <Card accentColor={colors.error} style={styles.feedbackCard}>
          <Text allowFontScaling style={[styles.feedbackTitle, { color: colors.error }]}>
            {t(`verify.${feedback.reason_code}`)}
          </Text>
          <Text allowFontScaling style={styles.feedbackSub}>
            {attemptsLeft === 1
              ? t('match.attemptLeftOne')
              : attemptsLeft > 1
                ? t('match.attemptsLeft', { count: attemptsLeft })
                : t('match.noAttemptsLeft')}
          </Text>
        </Card>
      ) : null}

      {/* Opponents Status Strip */}
      <View style={styles.oppStrip}>
        {state.players
          .filter((p) => !p.is_me)
          .map((p) => {
            const r = currentRound.results.find((res) => res.user_id === p.user_id);
            const st = r?.state ?? 'searching';
            return (
              <View key={p.user_id ?? p.username} style={styles.oppChip}>
                <Avatar avatarKey={p.avatar} size={26} />
                <Text allowFontScaling numberOfLines={1} style={styles.oppChipName}>
                  @{p.username}
                </Text>
                <Text
                  allowFontScaling
                  style={[
                    styles.oppChipState,
                    st === 'found' && { color: colors.success },
                    st === 'verifying' && { color: colors.electricBlue },
                  ]}
                >
                  {statusLabel(st)}
                </Text>
              </View>
            );
          })}
      </View>

      {/* Primary Action Buttons */}
      <View style={styles.ctaWrap}>
        <Button
          title={
            myState === 'found'
              ? t('match.verifiedTitle')
              : myState === 'out_of_attempts'
                ? t('match.noAttemptsLeft')
                : t('match.foundIt')
          }
          size="xl"
          disabled={myState === 'found' || myState === 'out_of_attempts' || huntRemaining <= 0}
          leftIcon={
            myState !== 'found' && myState !== 'out_of_attempts' ? (
              <Ionicons name="camera" size={24} color={colors.inkOnLime} />
            ) : undefined
          }
          onPress={() => void handleOpenCamera()}
          subtitle={
            myState === 'searching' && attemptsLeft < state.max_attempts
              ? attemptsLeft === 1
                ? t('match.attemptLeftOne')
                : t('match.attemptsLeft', { count: attemptsLeft })
              : undefined
          }
        />

        <Button
          title={
            mySkipRequested
              ? t('match.skipRequested', { votes: skipVotes, total: state.players.length })
              : me?.skip_used
                ? t('match.skipUsed')
                : t('match.notInMyHome')
          }
          variant="secondary"
          size="md"
          disabled={skipDisabled}
          loading={skipLoading}
          onPress={() => void handleSkip()}
        />

        <Text allowFontScaling style={styles.privacyHint}>
          {t('match.privacyHint')}
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingVertical: spacing.sm,
    gap: spacing.md,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    gap: spacing.lg,
    paddingVertical: spacing.lg,
  },
  testBanner: {
    backgroundColor: 'rgba(255, 181, 71, 0.16)',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.warning,
    paddingVertical: 6,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
  },
  testBannerText: {
    color: colors.warning,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.4,
    textAlign: 'center',
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  roundBadge: {
    color: colors.neonLime,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 1.5,
  },
  forfeitText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  timerWrap: {
    alignItems: 'center',
    marginVertical: spacing.xs,
  },
  feedbackCard: {
    alignItems: 'center',
    gap: 4,
    padding: spacing.md,
  },
  feedbackTitle: {
    fontSize: 15,
    fontWeight: '900',
    textAlign: 'center',
  },
  feedbackTime: {
    color: colors.white,
    fontSize: 24,
    fontWeight: '900',
  },
  feedbackSub: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  oppStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    justifyContent: 'center',
  },
  oppChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  oppChipName: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '700',
    maxWidth: 90,
  },
  oppChipState: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '800',
  },
  ctaWrap: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  privacyHint: {
    color: colors.textMuted,
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 15,
  },
  vsKicker: {
    color: colors.electricBlue,
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 2.5,
    textAlign: 'center',
  },
  vsHeading: {
    color: colors.white,
    fontSize: 32,
    fontWeight: '900',
    textAlign: 'center',
  },
  vsList: {
    gap: spacing.sm,
  },
  countdownBody: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  getReady: {
    color: colors.white,
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 1,
  },
  bigCountdown: {
    color: colors.neonLime,
    fontSize: 110,
    fontWeight: '900',
  },
  overlayCard: {
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xl,
  },
  overlayTitle: {
    fontSize: 24,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: 0.6,
  },
  bigEmoji: {
    fontSize: 64,
  },
  overlayItem: {
    color: colors.white,
    fontSize: 20,
    fontWeight: '900',
  },
  resultsList: {
    width: '100%',
    gap: spacing.xs,
  },
  resultLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface2,
    paddingVertical: 8,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
  },
  resultPlayer: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '800',
    flex: 1,
  },
  resultTime: {
    color: colors.neonLime,
    fontSize: 14,
    fontWeight: '900',
  },
  nextRound: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1,
  },
  cameraRoot: {
    flex: 1,
    backgroundColor: '#000',
    justifyContent: 'space-between',
  },
  cameraTop: {
    paddingTop: 54,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingBottom: spacing.md,
  },
  cameraHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  camIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(11,16,32,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  camItemPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(11,16,32,0.78)',
    borderRadius: radius.full,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  camItemEmoji: {
    fontSize: 18,
  },
  camItemText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '900',
    flexShrink: 1,
  },
  camTimerPill: {
    backgroundColor: colors.error,
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  camTimerText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '900',
  },
  camHint: {
    color: colors.neonLime,
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
  },
  cameraBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingBottom: 42,
    paddingTop: spacing.lg,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  shutterOuter: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 4,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(200,244,90,0.2)',
  },
  shutterInner: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.neonLime,
  },
  camSpacer: {
    width: 44,
  },
  permCard: {
    alignItems: 'center',
    gap: spacing.md,
  },
  permTitle: {
    color: colors.white,
    fontSize: 20,
    fontWeight: '900',
    textAlign: 'center',
  },
  permBody: {
    color: colors.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  confirmContent: {
    flex: 1,
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  confirmHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  confirmTitle: {
    color: colors.white,
    fontSize: 18,
    fontWeight: '900',
  },
  confirmTime: {
    color: colors.warning,
    fontSize: 18,
    fontWeight: '900',
  },
  previewWrap: {
    flex: 1,
    borderRadius: radius.xl,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.electricBlue,
  },
  previewImg: {
    width: '100%',
    height: '100%',
  },
  confirmActions: {
    gap: spacing.sm,
  },
  verifyCard: {
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xxl,
  },
  verifyTitle: {
    color: colors.white,
    fontSize: 18,
    fontWeight: '900',
    textAlign: 'center',
  },
  verifySlow: {
    color: colors.warning,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
});
