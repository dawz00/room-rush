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
import { PhotoFinishCard } from '@/components/PhotoFinishCard';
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
  adminForceNextRound,
  adminQuickPassRound,
  botClaimRound,
  concedeRound,
  forfeitMatch,

  getFriendlyError,
  getMatchState,
  heartbeat,
  requestSkip,
  submitPhoto,
  tickMatch,
} from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import { playSound, triggerHaptic } from '@/lib/feedback';
import { clampElapsedMs, formatElapsedMs, formatSeconds } from '@/lib/gameRules';
import { useMatchRealtime } from '@/lib/realtime';
import { getMonotonicMs, getServerNowMs, syncServerTime } from '@/lib/timeSync';
import type { MatchState, Round, SubmitPhotoResult } from '@/lib/types';
import { radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

type CapturePhase = 'idle' | 'camera' | 'confirm' | 'verifying';

interface CapturedPhoto {
  uri: string;
  base64: string;
  capturedElapsedMs: number;
  roundId: string;
}

interface BotRoundPlan {
  willFind: boolean;
  targetMs: number;
  verifyStartMs: number;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function getBotRoundPlan(roundId: string, botKey: string): BotRoundPlan {
  const h = hashSeed(`${roundId}:${botKey}`);
  const roll = (h % 100) / 100;
  // ~65% chance the bot actually finds the item within the round
  const willFind = roll < 0.65;
  // Natural realistic find time: 11s to 31s
  const targetMs = 11000 + ((h >>> 8) % 20000);
  const verifyStartMs = Math.max(4000, targetMs - 1400);
  return { willFind, targetMs, verifyStartMs };
}

export default function MatchScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, language, showAdminUI, t } = useAuth();
  const { showToast } = useToast();
  const { colors, teamColors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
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
  const [sandboxLoading, setSandboxLoading] = useState(false);

  const cameraRef = useRef<CameraView | null>(null);
  const itemShownRef = useRef<{ roundId: string; monoMs: number } | null>(null);
  const tickedRoundRef = useRef<string | null>(null);
  const botClaimedRef = useRef<string | null>(null);
  const navigatedResultRef = useRef(false);
  const lastCountdownSecRef = useRef<string | null>(null);
  const lastUrgentSecRef = useRef<string | null>(null);
  const lastRoundWinSoundRef = useRef<string | null>(null);
  const stateRef = useRef<MatchState | null>(null);
  const capturePhaseRef = useRef<CapturePhase>('idle');
  const userIdRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  useEffect(() => {
    capturePhaseRef.current = capturePhase;
  }, [capturePhase]);
  useEffect(() => {
    userIdRef.current = user?.id;
  }, [user?.id]);

  const fetchState = useCallback(async () => {
    if (!id) return;
    try {
      const next = await getMatchState(id);
      setState(next);
      if (next.status === 'lobby' && !navigatedResultRef.current) {
        navigatedResultRef.current = true;
        router.replace({ pathname: '/lobby/[id]', params: { id: next.id } });
        return;
      }
      if (next.status === 'completed' && !navigatedResultRef.current) {
        navigatedResultRef.current = true;
        router.replace({ pathname: '/result/[id]', params: { id: next.id } });
        return;
      }
      if (next.status === 'cancelled' && !navigatedResultRef.current) {
        navigatedResultRef.current = true;
        showToast(language === 'ru' ? 'Матч отменён' : 'Match cancelled', 'info');
        router.replace('/(tabs)');
        return;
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

      // Audio feedback for 3-2-1 countdown and final 5 seconds
      if (r.status === 'countdown') {
        const rem = Math.ceil(Math.max(0, (Date.parse(r.started_at) - serverNow) / 1000));
        if (rem >= 1 && rem <= 3) {
          const key = `${r.id}:cd:${rem}`;
          if (lastCountdownSecRef.current !== key) {
            lastCountdownSecRef.current = key;
            playSound('countdown');
          }
        }
      } else if (r.status === 'active') {
        const rem = Math.ceil(Math.max(0, (Date.parse(r.deadline_at) - serverNow) / 1000));
        if (rem >= 1 && rem <= 5) {
          const key = `${r.id}:tick:${rem}`;
          if (lastUrgentSecRef.current !== key) {
            lastUrgentSecRef.current = key;
            playSound('tick');
          }
        }
      }

      // In unranked [BOT] matches (test_mode), let a bot claim the round if it reaches its target time first
      if (
        cur.test_mode &&
        r.status === 'active' &&
        botClaimedRef.current !== r.id &&
        capturePhaseRef.current !== 'verifying'
      ) {
        const myRes = r.results.find((res) => res.user_id === userIdRef.current);
        const humanDone = myRes?.state === 'found' || myRes?.state === 'verifying';
        if (!humanDone) {
          const roundElapsed = serverNow - Date.parse(r.started_at);
          for (const bp of cur.players) {
            if (!bp.is_bot) continue;
            const plan = getBotRoundPlan(r.id, bp.username);
            if (plan.willFind && roundElapsed >= plan.targetMs) {
              botClaimedRef.current = r.id;
              void botClaimRound(r.id, bp.team)
                .then((updated) => setState(updated))
                .catch(() => {});
              break;
            }
          }
        }
      }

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

  // Play victory chime once when player wins the round
  useEffect(() => {
    if (!currentRound || !state || currentRound.status !== 'completed') return;
    const won =
      currentRound.winner_team !== null &&
      state.my_team !== null &&
      currentRound.winner_team === state.my_team;
    if (won && lastRoundWinSoundRef.current !== currentRound.id) {
      lastRoundWinSoundRef.current = currentRound.id;
      playSound('victory');
    }
  }, [currentRound, state]);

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
  const teamsAtMatchPoint = new Set(
    state.players
      .filter((p) => p.score === state.target_score - 1)
      .map((p) => p.team)
  );
  const isMatchPoint =
    (currentRound?.round_number ?? 0) >= 6 || teamsAtMatchPoint.size >= 2;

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

  const handleConcedeRound = async () => {
    if (!state || skipLoading) return;
    setSkipLoading(true);
    try {
      const updated = await concedeRound(state.id);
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

  const handleSandboxNextItem = async () => {
    if (sandboxLoading) return;
    setSandboxLoading(true);
    try {
      const updated = await adminForceNextRound(state.id);
      setState(updated);
      setFeedback(null);
      triggerHaptic('light');
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setSandboxLoading(false);
    }
  };

  const handleSandboxAutoPass = async () => {
    if (sandboxLoading || !currentRound) return;
    setSandboxLoading(true);
    try {
      const shownAt = itemShownRef.current?.roundId === currentRound.id
        ? itemShownRef.current.monoMs
        : getMonotonicMs();
      const elapsedMs = clampElapsedMs(getMonotonicMs() - shownAt, totalSeconds);
      const res = await adminQuickPassRound(currentRound.id, elapsedMs);
      setFeedback(res);
      triggerHaptic('success');
      await fetchState();
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setSandboxLoading(false);
    }
  };

  // Compute consecutive completed rounds won by my_team at the end of state.rounds
  let roundWinStreak = 0;
  if (state.my_team !== null) {
    const completedRounds = state.rounds.filter((r) => r.status === 'completed');
    for (let i = completedRounds.length - 1; i >= 0; i -= 1) {
      const r = completedRounds[i];
      if (!r.is_draw && r.winner_team === state.my_team) {
        roundWinStreak += 1;
      } else {
        break;
      }
    }
  }

  const detectedHint = (() => {
    const raw = feedback?.detected_object?.trim();
    if (!raw) return null;
    if (['none', 'unknown', 'error', 'duplicate', 'null'].includes(raw.toLowerCase())) {
      return null;
    }
    return raw;
  })();

  const testBanner = state.test_mode ? (
    <View style={styles.testBanner}>
      <Text allowFontScaling style={styles.testBannerText}>
        {t('match.testModeBanner')}
      </Text>
    </View>
  ) : null;

  const adminSandboxBar =
    showAdminUI && state.test_mode && currentRound?.status === 'active' ? (
      <View style={styles.sandboxBar}>
        <View style={styles.sandboxBadge}>
          <Ionicons name="flask" size={12} color={colors.neonLime} />
          <Text allowFontScaling={false} style={styles.sandboxBadgeText}>
            {t('match.sandboxBadge')}
          </Text>
        </View>
        <View style={styles.sandboxActions}>
          <Pressable
            onPress={() => void handleSandboxNextItem()}
            disabled={sandboxLoading}
            style={({ pressed }) => [styles.sandboxBtn, pressed && { opacity: 0.75 }]}
          >
            <Ionicons name="shuffle" size={14} color={colors.textPrimary} />
            <Text allowFontScaling={false} style={styles.sandboxBtnText}>
              {t('match.sandboxNextItem')}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => void handleSandboxAutoPass()}
            disabled={sandboxLoading || myState === 'found'}
            style={({ pressed }) => [
              styles.sandboxBtn,
              styles.sandboxPassBtn,
              (sandboxLoading || myState === 'found') && { opacity: 0.45 },
              pressed && { opacity: 0.75 },
            ]}
          >
            <Ionicons name="checkmark-done" size={14} color={colors.inkOnLime} />
            <Text allowFontScaling={false} style={[styles.sandboxBtnText, styles.sandboxPassText]}>
              {t('match.sandboxAutoPass')}
            </Text>
          </Pressable>
        </View>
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
              <Ionicons name="close" size={24} color={colors.pureWhite} />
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
              color={torch ? colors.neonLime : colors.pureWhite}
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
            {(() => {
              const botPlayers = state.players.filter((pl) => pl.is_bot || pl.user_id === null);
              let nullBotCursor = 0;
              return currentRound.results.map((r, idx) => {
                const p =
                  r.user_id !== null
                    ? state.players.find((pl) => pl.user_id === r.user_id)
                    : botPlayers[nullBotCursor++] ?? botPlayers[0];
                const isBotRow = Boolean(p?.is_bot || r.user_id === null);
                const botPlan = isBotRow && p ? getBotRoundPlan(currentRound.id, p.username) : null;
                const botWon = isBotRow && p && currentRound.winner_team === p.team;
                const timeText =
                  r.state === 'found'
                    ? formatElapsedMs(r.effective_ms)
                    : isBotRow && botWon && botPlan
                      ? formatElapsedMs(botPlan.targetMs)
                      : isBotRow && state.test_mode
                        ? botPlan?.willFind
                          ? language === 'ru'
                            ? 'Не успел'
                            : 'Too slow'
                          : statusLabel('missed')
                        : statusLabel(r.state);
                return (
                  <View key={`${r.user_id ?? 'bot'}-${idx}`} style={styles.resultLine}>
                    <Avatar avatarKey={p?.avatar} size={30} />
                    <Text allowFontScaling style={styles.resultPlayer}>
                      {p?.is_me
                        ? t('common.you')
                        : isBotRow
                          ? `[BOT] @${p?.username ?? 'bot'}`
                          : `@${p?.username ?? '?'}`}
                    </Text>
                    <Text allowFontScaling style={styles.resultTime}>
                      {timeText}
                    </Text>
                  </View>
                );
              });
            })()}
          </View>
          <PhotoFinishCard
            round={currentRound}
            language={language}
            accentColor={overlayColor}
          />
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
      {adminSandboxBar}

      <View style={styles.topRow}>
        <View style={styles.roundRow}>
          <Text allowFontScaling style={styles.roundBadge}>
            {isOvertime
              ? t('match.overtime', { num: currentRound.round_number - GAME_CONFIG.maxRegularRounds })
              : t('match.roundOf', { num: currentRound.round_number })}
          </Text>
          {isMatchPoint ? (
            <View style={styles.matchPointBadge}>
              <Text allowFontScaling={false} style={styles.matchPointBadgeText}>
                {language === 'ru' ? '🔥 РЕШАЮЩИЙ РАУНД' : '🔥 MATCH POINT · x2'}
              </Text>
            </View>
          ) : null}
          {roundWinStreak >= 2 ? (
            <View style={styles.streakBadge}>
              <Text allowFontScaling={false} style={styles.streakBadgeText}>
                {t('match.winStreak', { count: roundWinStreak })}
              </Text>
            </View>
          ) : null}
        </View>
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

      {/* Round Progress Tracker Dots */}
      <View style={styles.dotsRow}>
        {Array.from({ length: Math.max(state.rounds.length, GAME_CONFIG.maxRegularRounds) }).map(
          (_, idx) => {
            const num = idx + 1;
            const r = state.rounds.find((rd) => rd.round_number === num);
            const isCurrent = num === currentRound.round_number;
            const won =
              r && r.status === 'completed' && r.winner_team !== null && r.winner_team === state.my_team;
            const lost =
              r &&
              r.status === 'completed' &&
              r.winner_team !== null &&
              r.winner_team !== state.my_team;
            const draw = r && r.status === 'completed' && r.is_draw;
            const dotColor = won
              ? colors.success
              : lost
                ? colors.error
                : draw
                  ? colors.warning
                  : isCurrent
                    ? colors.neonLime
                    : colors.surfaceBorder;
            return (
              <View
                key={`dot-${num}`}
                style={[
                  styles.roundDot,
                  { backgroundColor: dotColor },
                  isCurrent && styles.roundDotCurrent,
                ]}
              >
                <Text
                  allowFontScaling={false}
                  style={[
                    styles.roundDotText,
                    (won || isCurrent) && { color: colors.inkOnLime },
                  ]}
                >
                  {num}
                </Text>
              </View>
            );
          }
        )}
      </View>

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
          size={112}
          unitLabel={t('match.secUnit')}
        />
        {(() => {
          const pct = totalSeconds > 0 ? Math.max(0, Math.min(100, (huntRemaining / totalSeconds) * 100)) : 0;
          const barColor = pct > 50 ? colors.success : pct > 25 ? colors.warning : colors.error;
          return (
            <View style={styles.timerBarTrack}>
              <View style={[styles.timerBarFill, { width: `${pct}%`, backgroundColor: barColor }]} />
            </View>
          );
        })()}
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
          {detectedHint ? (
            <Text allowFontScaling style={styles.aiHintText}>
              {t('match.aiSaw', { object: detectedHint })}
            </Text>
          ) : null}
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
          .map((p, idx) => {
            const r = currentRound.results.find((res) => res.user_id === p.user_id);
            let st: Round['results'][number]['state'] = r?.state ?? 'searching';
            if (p.is_bot && state.test_mode && currentRound.status === 'active') {
              const plan = getBotRoundPlan(currentRound.id, p.username);
              const elapsed = Math.max(0, nowMs - Date.parse(currentRound.started_at));
              if (plan.willFind) {
                if (elapsed >= plan.targetMs) st = 'found';
                else if (elapsed >= plan.verifyStartMs) st = 'verifying';
                else st = 'searching';
              } else {
                st = 'searching';
              }
            }
            return (
              <View key={p.user_id ?? `bot-${p.username}-${idx}`} style={styles.oppChip}>
                <Avatar avatarKey={p.avatar} size={26} />
                <Text allowFontScaling numberOfLines={1} style={styles.oppChipName}>
                  {p.is_bot ? `[BOT] ${p.display_name}` : `@${p.username}`}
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

        {(() => {
          const oppFound = state.players.some(
            (p) =>
              p.team !== state.my_team &&
              currentRound.results.some((r) => r.user_id === p.user_id && r.state === 'found')
          );
          const concedesLeft = Math.max(0, 2 - (me?.concedes_used ?? 0));
          const canConcede = oppFound && myState !== 'found' && concedesLeft > 0;
          if (canConcede) {
            return (
              <Button
                title={
                  language === 'ru'
                    ? `🏳️ Сдаться в раунде (осталось ${concedesLeft}/2)`
                    : `🏳️ Give up round (${concedesLeft}/2 left)`
                }
                variant="secondary"
                size="md"
                disabled={skipLoading}
                loading={skipLoading}
                onPress={() => void handleConcedeRound()}
              />
            );
          }
          return (
            <Button
              title={
                mySkipRequested
                  ? language === 'ru'
                    ? `Запрос скипа: ${skipVotes}/${state.players.length}`
                    : t('match.skipRequested', { votes: skipVotes, total: state.players.length })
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
          );
        })()}


        <Text allowFontScaling style={styles.privacyHint}>
          {t('match.privacyHint')}
        </Text>
      </View>
    </Screen>
  );
}

const makeStyles = (c: PaletteColors) => ({
  content: {
    paddingVertical: spacing.sm,
    gap: spacing.md,
  },
  centered: {
    flex: 1,
    justifyContent: 'center' as const,
    gap: spacing.lg,
    paddingVertical: spacing.lg,
  },
  testBanner: {
    backgroundColor: 'rgba(242, 181, 90, 0.16)',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.warning,
    paddingVertical: 6,
    paddingHorizontal: spacing.md,
    alignItems: 'center' as const,
  },
  testBannerText: {
    color: c.warning,
    fontSize: 11,
    fontWeight: '900' as const,
    letterSpacing: 0.4,
    textAlign: 'center' as const,
  },
  sandboxBar: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    flexWrap: 'wrap' as const,
    gap: spacing.xs,
    backgroundColor: c.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.neonLime,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
  },
  sandboxBadge: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
  },
  sandboxBadgeText: {
    color: c.neonLime,
    fontSize: 10,
    fontWeight: '900' as const,
    letterSpacing: 0.6,
  },
  sandboxActions: {
    flexDirection: 'row' as const,
    gap: spacing.xs,
  },
  sandboxBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    backgroundColor: c.surface2,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  sandboxPassBtn: {
    backgroundColor: c.neonLime,
    borderColor: c.neonLime,
  },
  sandboxBtnText: {
    color: c.textPrimary,
    fontSize: 11,
    fontWeight: '800' as const,
  },
  sandboxPassText: {
    color: c.inkOnLime,
  },
  topRow: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
  },
  roundRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    flexWrap: 'wrap' as const,
    flexShrink: 1,
    gap: spacing.sm,
  },
  roundBadge: {
    color: c.neonLime,
    fontSize: 13,
    fontWeight: '900' as const,
    letterSpacing: 1.5,
  },
  matchPointBadge: {
    backgroundColor: 'rgba(242,181,90,0.2)',
    borderWidth: 1,
    borderColor: c.warning,
    borderRadius: radius.full,
    paddingHorizontal: 9,
    paddingVertical: 2,
  },
  matchPointBadgeText: {
    color: c.warning,
    fontSize: 10,
    fontWeight: '900' as const,
    letterSpacing: 0.6,
  },
  streakBadge: {
    backgroundColor: c.accentSoft,
    borderWidth: 1,
    borderColor: c.electricBlue,
    borderRadius: radius.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  streakBadgeText: {
    color: c.electricBlue,
    fontSize: 11,
    fontWeight: '900' as const,
  },
  forfeitText: {
    color: c.textMuted,
    fontSize: 12,
    fontWeight: '700' as const,
  },
  dotsRow: {
    flexDirection: 'row' as const,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    gap: 8,
    marginVertical: 2,
  },
  roundDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  roundDotCurrent: {
    transform: [{ scale: 1.15 }],
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  roundDotText: {
    color: c.textPrimary,
    fontSize: 11,
    fontWeight: '900' as const,
  },
  timerBarTrack: {
    width: '82%' as const,
    height: 6,
    borderRadius: 3,
    backgroundColor: c.surfaceBorder,
    overflow: 'hidden' as const,
    marginTop: 8,
  },
  timerBarFill: {
    height: '100%' as const,
    borderRadius: 3,
  },
  timerWrap: {

    alignItems: 'center' as const,
    marginVertical: spacing.xs,
  },
  feedbackCard: {
    alignItems: 'center' as const,
    gap: 4,
    padding: spacing.md,
  },
  feedbackTitle: {
    fontSize: 15,
    fontWeight: '900' as const,
    textAlign: 'center' as const,
  },
  aiHintText: {
    color: c.textPrimary,
    fontSize: 13,
    fontWeight: '800' as const,
    textAlign: 'center' as const,
  },
  feedbackTime: {
    color: c.textPrimary,
    fontSize: 24,
    fontWeight: '900' as const,
  },
  feedbackSub: {
    color: c.textSecondary,
    fontSize: 12,
    fontWeight: '700' as const,
    textAlign: 'center' as const,
  },
  oppStrip: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: spacing.xs,
    justifyContent: 'center' as const,
  },
  oppChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    backgroundColor: c.surface,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  oppChipName: {
    color: c.textPrimary,
    fontSize: 12,
    fontWeight: '700' as const,
    maxWidth: 90,
  },
  oppChipState: {
    color: c.textSecondary,
    fontSize: 11,
    fontWeight: '800' as const,
  },
  ctaWrap: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  privacyHint: {
    color: c.textMuted,
    fontSize: 11,
    textAlign: 'center' as const,
    lineHeight: 15,
  },
  vsKicker: {
    color: c.electricBlue,
    fontSize: 14,
    fontWeight: '900' as const,
    letterSpacing: 2.5,
    textAlign: 'center' as const,
  },
  vsHeading: {
    color: c.textPrimary,
    fontSize: 32,
    fontWeight: '900' as const,
    textAlign: 'center' as const,
  },
  vsList: {
    gap: spacing.sm,
  },
  countdownBody: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: spacing.md,
  },
  getReady: {
    color: c.textPrimary,
    fontSize: 26,
    fontWeight: '900' as const,
    letterSpacing: 1,
  },
  bigCountdown: {
    color: c.neonLime,
    fontSize: 110,
    fontWeight: '900' as const,
  },
  overlayCard: {
    alignItems: 'center' as const,
    gap: spacing.md,
    paddingVertical: spacing.xl,
  },
  overlayTitle: {
    fontSize: 24,
    fontWeight: '900' as const,
    textAlign: 'center' as const,
    letterSpacing: 0.6,
  },
  bigEmoji: {
    fontSize: 64,
  },
  overlayItem: {
    color: c.textPrimary,
    fontSize: 20,
    fontWeight: '900' as const,
  },
  resultsList: {
    width: '100%' as const,
    gap: spacing.xs,
  },
  resultLine: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    backgroundColor: c.surface2,
    paddingVertical: 8,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
  },
  resultPlayer: {
    color: c.textPrimary,
    fontSize: 14,
    fontWeight: '800' as const,
    flex: 1,
  },
  resultTime: {
    color: c.neonLime,
    fontSize: 14,
    fontWeight: '900' as const,
  },
  nextRound: {
    color: c.textSecondary,
    fontSize: 13,
    fontWeight: '800' as const,
    letterSpacing: 1,
  },
  cameraRoot: {
    flex: 1,
    backgroundColor: '#000',
    justifyContent: 'space-between' as const,
  },
  cameraTop: {
    paddingTop: 54,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingBottom: spacing.md,
  },
  cameraHeaderRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: spacing.sm,
  },
  camIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(11,16,32,0.72)',
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  camItemPill: {
    flex: 1,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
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
    color: c.pureWhite,
    fontSize: 14,
    fontWeight: '900' as const,
    flexShrink: 1,
  },
  camTimerPill: {
    backgroundColor: c.error,
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  camTimerText: {
    color: c.pureWhite,
    fontSize: 14,
    fontWeight: '900' as const,
  },
  camHint: {
    color: c.neonLime,
    fontSize: 13,
    fontWeight: '800' as const,
    textAlign: 'center' as const,
  },
  cameraBottom: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-around' as const,
    paddingBottom: 42,
    paddingTop: spacing.lg,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  shutterOuter: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 4,
    borderColor: c.pureWhite,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: c.primarySoft,
  },
  shutterInner: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: c.neonLime,
  },
  camSpacer: {
    width: 44,
  },
  permCard: {
    alignItems: 'center' as const,
    gap: spacing.md,
  },
  permTitle: {
    color: c.textPrimary,
    fontSize: 20,
    fontWeight: '900' as const,
    textAlign: 'center' as const,
  },
  permBody: {
    color: c.textSecondary,
    fontSize: 14,
    textAlign: 'center' as const,
    lineHeight: 20,
  },
  confirmContent: {
    flex: 1,
    justifyContent: 'space-between' as const,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  confirmHeader: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
  },
  confirmTitle: {
    color: c.textPrimary,
    fontSize: 18,
    fontWeight: '900' as const,
  },
  confirmTime: {
    color: c.warning,
    fontSize: 18,
    fontWeight: '900' as const,
  },
  previewWrap: {
    flex: 1,
    borderRadius: radius.xl,
    overflow: 'hidden' as const,
    backgroundColor: c.surface,
    borderWidth: 2,
    borderColor: c.electricBlue,
  },
  previewImg: {
    width: '100%' as const,
    height: '100%' as const,
  },
  confirmActions: {
    gap: spacing.sm,
  },
  verifyCard: {
    alignItems: 'center' as const,
    gap: spacing.md,
    paddingVertical: spacing.xxl,
  },
  verifyTitle: {
    color: c.textPrimary,
    fontSize: 18,
    fontWeight: '900' as const,
    textAlign: 'center' as const,
  },
  verifySlow: {
    color: c.warning,
    fontSize: 13,
    fontWeight: '700' as const,
    textAlign: 'center' as const,
  },
});
