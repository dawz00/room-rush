import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  AdminBadge,
  Avatar,
  Button,
  Card,
  CategoryArtwork,
  EmptyState,
  LoadingState,
  ProgressBar,
  Screen,
  useToast,
} from '@/components/ui';
import { WebCameraView } from '@/components/WebCameraView';
import { GAME_CONFIG } from '@/config/app';
import { localizeItemName } from '@/i18n';
import {
  claimDailyQuest,
  getDailyChallenge,
  getDailyQuests,
  getFriendlyError,
  submitDailyPhoto,
} from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import { getCached, hydrateCache, setCached } from '@/lib/cache';
import { playSound, triggerHaptic } from '@/lib/feedback';
import { formatElapsedMs } from '@/lib/gameRules';
import { getMonotonicMs } from '@/lib/timeSync';
import type { DailyChallengeState, DailyQuest, SubmitPhotoResult } from '@/lib/types';
import { radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

type DailyCapturePhase = 'idle' | 'camera' | 'confirm' | 'verifying';

interface DailyCapturedPhoto {
  uri: string;
  base64: string;
  elapsedMs: number;
  itemIndex: number;
}

const IGNORED_DETECTED_VALUES = new Set(['none', 'unknown', 'error', 'duplicate', 'null']);

function getCleanDetectedObject(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || IGNORED_DETECTED_VALUES.has(trimmed.toLowerCase())) return null;
  return trimmed;
}

export default function DailyScreen() {
  const { language, supabaseReady, t, refreshProfile } = useAuth();
  const { showToast } = useToast();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  const [daily, setDaily] = useState<DailyChallengeState | null>(() => getCached<DailyChallengeState>('daily:state'));
  const [quests, setQuests] = useState<DailyQuest[]>(() => getCached<DailyQuest[]>('daily:quests') ?? []);
  const [claimingCode, setClaimingCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(() => getCached<DailyChallengeState>('daily:state') === null);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [phase, setPhase] = useState<DailyCapturePhase>('idle');
  const [torch, setTorch] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [photo, setPhoto] = useState<DailyCapturedPhoto | null>(null);
  const [liveSec, setLiveSec] = useState(0);
  const [feedback, setFeedback] = useState<SubmitPhotoResult | null>(null);

  const cameraRef = useRef<CameraView | null>(null);
  const startMonoRef = useRef<number>(0);

  useEffect(() => {
    let cancelled = false;
    if (getCached<DailyChallengeState>('daily:state') === null) {
      void hydrateCache<DailyChallengeState>('daily:state').then((hydrated) => {
        if (!cancelled && hydrated) {
          setDaily((prev) => prev ?? hydrated);
          setLoading(false);
        }
      });
    }
    if (getCached<DailyQuest[]>('daily:quests') === null) {
      void hydrateCache<DailyQuest[]>('daily:quests').then((hydrated) => {
        if (!cancelled && hydrated) {
          setQuests((prev) => (prev.length === 0 ? hydrated : prev));
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, []);

  const loadDaily = useCallback(async () => {
    if (!supabaseReady) {
      setLoading(false);
      return;
    }
    try {
      const [data, qList] = await Promise.all([
        getDailyChallenge(),
        getDailyQuests().catch(() => []),
      ]);
      const safeQuests = qList ?? [];
      setDaily(data);
      setQuests(safeQuests);
      setCached('daily:state', data);
      setCached('daily:quests', safeQuests);
    } catch (err) {
      if (getCached<DailyChallengeState>('daily:state') === null) {
        showToast(getFriendlyError(err, language), 'error');
      }
    } finally {
      setLoading(false);
    }
  }, [supabaseReady, language, showToast]);

  const handleClaimQuest = async (code: string) => {
    if (claimingCode) return;
    setClaimingCode(code);
    try {
      const res = await claimDailyQuest(code);
      playSound('success');
      triggerHaptic('success');
      showToast(
        language === 'ru'
          ? `+${res.reward_coins} 🪙 получено!`
          : `+${res.reward_coins} 🪙 claimed!`,
        'success'
      );
      await Promise.all([refreshProfile(), loadDaily()]);
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setClaimingCode(null);
    }
  };

  useEffect(() => {
    const tId = setTimeout(() => {
      void loadDaily();
    }, 0);
    return () => clearTimeout(tId);
  }, [loadDaily]);

  // Live timer while camera is active
  useEffect(() => {
    if (phase !== 'camera') return;
    const timer = setInterval(() => {
      const elapsed = Math.max(0, (getMonotonicMs() - startMonoRef.current) / 1000);
      setLiveSec(elapsed);
    }, 200);
    return () => clearInterval(timer);
  }, [phase]);

  const handleStartFind = async (idx: number) => {
    setFeedback(null);
    setPhoto(null);
    setActiveIndex(idx);
    startMonoRef.current = getMonotonicMs();
    setLiveSec(0);

    if (Platform.OS !== 'web') {
      if (!cameraPermission?.granted) {
        const res = await requestCameraPermission();
        if (!res.granted) {
          setPhase('camera');
          return;
        }
      }
    }
    triggerHaptic('medium');
    setPhase('camera');
  };

  const handleNativeSnap = async () => {
    if (!cameraRef.current || activeIndex === null || capturing) return;
    setCapturing(true);
    try {
      const pic = await cameraRef.current.takePictureAsync({
        quality: 0.75,
        skipProcessing: false,
      });
      const elapsedMs = Math.max(300, Math.round(getMonotonicMs() - startMonoRef.current));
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
      if (!saved.base64) throw new Error('Could not encode photo');

      triggerHaptic('light');
      setPhoto({
        uri: saved.uri,
        base64: saved.base64,
        elapsedMs,
        itemIndex: activeIndex,
      });
      setTorch(false);
      setPhase('confirm');
    } catch {
      showToast(t('verify.BAD_REQUEST'), 'error');
    } finally {
      setCapturing(false);
    }
  };

  const handleSubmit = async () => {
    if (!photo || !daily) return;
    setPhase('verifying');
    try {
      const res = await submitDailyPhoto({
        daily_challenge_date: daily.challenge_date,
        daily_item_index: photo.itemIndex,
        captured_elapsed_ms: photo.elapsedMs,
        image_base64: photo.base64,
      });
      setFeedback(res);
      setPhase('idle');
      setPhoto(null);

      if (res.status === 'accepted') {
        const prevFound = new Set(daily.my_run.found_indices ?? []);
        prevFound.add(photo.itemIndex);
        if (prevFound.size >= (daily.items.length || 3)) {
          playSound('victory');
          triggerHaptic('success');
        } else {
          playSound('success');
          triggerHaptic('success');
        }
        await loadDaily();
      } else {
        playSound('error');
        triggerHaptic('error');
      }
    } catch (err) {
      playSound('error');
      setPhase('idle');
      showToast(getFriendlyError(err, language), 'error');
    }
  };

  const activeItem = activeIndex !== null && daily ? daily.items[activeIndex] ?? null : null;

  // --- Phase: Camera ---
  if (phase === 'camera' && activeItem) {
    const itemName = localizeItemName(activeItem, language);
    if (Platform.OS === 'web') {
      return (
        <WebCameraView
          maxWidth={GAME_CONFIG.imageMaxWidth}
          quality={GAME_CONFIG.imageQuality}
          itemIcon={activeItem.icon}
          itemLabel={itemName}
          hintText={t('match.cameraHint')}
          timeText={`${liveSec.toFixed(1)}s`}
          cancelLabel={t('common.back')}
          errorTitle={t('match.cameraPermissionTitle')}
          errorBody={t('match.cameraPermissionBody')}
          onCancel={() => setPhase('idle')}
          onCapture={({ uri, base64 }) => {
            const elapsedMs = Math.max(300, Math.round(getMonotonicMs() - startMonoRef.current));
            triggerHaptic('light');
            setPhoto({
              uri,
              base64,
              elapsedMs,
              itemIndex: activeIndex ?? 0,
            });
            setPhase('confirm');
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
            <Button title={t('common.cancel')} variant="ghost" onPress={() => setPhase('idle')} />
          </Card>
        </Screen>
      );
    }

    return (
      <View style={styles.cameraRoot}>
        <CameraView
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          facing="back"
          autofocus="off"
          enableTorch={torch}
        />
        <View style={styles.cameraTop}>
          <View style={styles.cameraHeaderRow}>
            <Pressable onPress={() => setPhase('idle')} style={styles.camIconBtn}>
              <Ionicons name="close" size={24} color={colors.pureWhite} />
            </Pressable>
            <View style={styles.camItemPill}>
              <Text style={styles.camItemEmoji}>{activeItem.icon}</Text>
              <Text allowFontScaling numberOfLines={1} style={styles.camItemText}>
                {itemName.toUpperCase()}
              </Text>
            </View>
            <View style={styles.camTimerPill}>
              <Text allowFontScaling={false} style={styles.camTimerText}>
                {liveSec.toFixed(1)}s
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
            onPress={() => void handleNativeSnap()}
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
  if (phase === 'confirm' && photo && activeItem) {
    return (
      <Screen edges={['top', 'bottom', 'left', 'right']} contentStyle={styles.confirmContent}>
        <View style={styles.confirmHeader}>
          <Text allowFontScaling style={styles.confirmTitle}>
            {localizeItemName(activeItem, language).toUpperCase()}
          </Text>
          <Text allowFontScaling style={styles.confirmTime}>
            {formatElapsedMs(photo.elapsedMs)}
          </Text>
        </View>
        <View style={styles.previewWrap}>
          <Image source={{ uri: photo.uri }} style={styles.previewImg} resizeMode="cover" />
        </View>
        <View style={styles.confirmActions}>
          <Button
            title={t('match.confirmSubmit')}
            size="lg"
            onPress={() => void handleSubmit()}
          />
          <Button
            title={t('match.retake')}
            variant="secondary"
            size="md"
            onPress={() => {
              setPhoto(null);
              setPhase('camera');
            }}
          />
        </View>
      </Screen>
    );
  }

  // --- Phase: Verifying ---
  if (phase === 'verifying') {
    return (
      <Screen edges={['top', 'bottom', 'left', 'right']} contentStyle={styles.centered}>
        <Card style={styles.verifyCard}>
          <ActivityIndicator size="large" color={colors.neonLime} />
          <Text allowFontScaling style={styles.verifyTitle}>
            {t('daily.verifying')}
          </Text>
        </Card>
      </Screen>
    );
  }

  const foundIndices = new Set(daily?.my_run.found_indices ?? []);
  const totalItems = daily?.items.length || 3;
  const doneCount = foundIndices.size;
  const allDone = doneCount >= totalItems && totalItems > 0;
  const detectedHint = feedback?.status === 'rejected' ? getCleanDetectedObject(feedback.detected_object) : null;

  return (
    <Screen scroll edges={['top', 'bottom', 'left', 'right']} contentStyle={styles.content}>
      {/* Nav Bar */}
      <View style={styles.navBar}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
        </Pressable>
        <View style={styles.navCenter}>
          <Text allowFontScaling style={styles.navTitle}>
            {t('daily.title')}
          </Text>
          {daily?.challenge_date ? (
            <Text allowFontScaling style={styles.navDate}>
              {daily.challenge_date}
            </Text>
          ) : null}
        </View>
        <View style={styles.streakPill}>
          <Text allowFontScaling={false} style={styles.streakText}>
            {t('daily.streak', { count: daily?.daily_streak ?? 0 })}
          </Text>
        </View>
      </View>

      {loading && !daily ? (
        <LoadingState label={t('common.loading')} />
      ) : !daily ? (
        <EmptyState
          icon="🔥"
          title={supabaseReady ? t('common.error') : t('common.connectSupabase')}
          actionTitle={t('common.retry')}
          onAction={() => void loadDaily()}
        />
      ) : (
        <>
          {/* Progress Card */}
          <Card accentColor={allDone ? colors.success : colors.electricBlue} style={styles.progressCard}>
            <View style={styles.progressTop}>
              <Text allowFontScaling style={styles.progressLabel}>
                {allDone ? t('daily.completedTitle') : t('daily.progress', { done: doneCount, total: totalItems })}
              </Text>
              {daily.my_run.total_ms !== null ? (
                <Text allowFontScaling style={styles.totalTime}>
                  {formatElapsedMs(daily.my_run.total_ms)}
                </Text>
              ) : (
                <Text allowFontScaling style={styles.progressCount}>
                  {doneCount}/{totalItems}
                </Text>
              )}
            </View>
            <ProgressBar
              value={totalItems > 0 ? doneCount / totalItems : 0}
              color={allDone ? colors.success : colors.neonLime}
              height={9}
            />
          </Card>

          {/* Last AI Feedback */}
          {feedback && feedback.status === 'rejected' ? (
            <Card accentColor={colors.error} style={styles.feedbackCard}>
              <Text allowFontScaling style={[styles.feedbackTitle, { color: colors.error }]}>
                {t(`verify.${feedback.reason_code}`)}
              </Text>
              {detectedHint ? (
                <Text allowFontScaling style={styles.feedbackHint}>
                  {t('match.aiSaw', { object: detectedHint })}
                </Text>
              ) : null}
            </Card>
          ) : null}

          {/* 3 Daily Item Cards */}
          <View style={styles.itemsList}>
            {daily.items.map((item, idx) => {
              const isFound = foundIndices.has(idx);
              const foundMs = daily.my_run.item_times_ms?.[String(idx)] ?? null;
              const diffColor =
                item.difficulty === 'hard'
                  ? colors.error
                  : item.difficulty === 'medium'
                    ? colors.warning
                    : colors.success;

              return (
                <Card
                  key={item.id}
                  accentColor={isFound ? colors.success : undefined}
                  style={styles.itemCard}
                >
                  <CategoryArtwork category={item.category} size={50} />
                  <View style={styles.itemMeta}>
                    <View style={styles.itemTitleRow}>
                      <Text style={styles.itemEmoji}>{item.icon}</Text>
                      <Text allowFontScaling numberOfLines={1} style={styles.itemName}>
                        {localizeItemName(item, language)}
                      </Text>
                    </View>
                    <View style={styles.itemSubRow}>
                      <Text allowFontScaling style={styles.itemCat}>
                        {t(`categories.${item.category}`)}
                      </Text>
                      <View style={[styles.diffChip, { borderColor: diffColor, backgroundColor: `${diffColor}22` }]}>
                        <Text allowFontScaling style={[styles.diffText, { color: diffColor }]}>
                          {t(`difficulty.${item.difficulty}`)}
                        </Text>
                      </View>
                    </View>
                  </View>

                  {isFound ? (
                    <View style={styles.foundPill}>
                      <Text allowFontScaling style={styles.foundPillText}>
                        {t('daily.foundBadge', { time: formatElapsedMs(foundMs) })}
                      </Text>
                    </View>
                  ) : (
                    <Button
                      title={t('daily.findIt')}
                      size="sm"
                      onPress={() => void handleStartFind(idx)}
                    />
                  )}
                </Card>
              );
            })}
          </View>

          {/* Daily Quests */}
          {quests.length > 0 ? (
            <Card style={styles.questsCard}>
              <Text allowFontScaling style={styles.sectionLabel}>
                {language === 'ru' ? 'ЕЖЕДНЕВНЫЕ КВЕСТЫ' : 'DAILY QUESTS'}
              </Text>
              <View style={styles.questsList}>
                {quests.map((q) => {
                  const title = language === 'ru' ? q.title_ru : q.title_en;
                  const target = Math.max(1, q.target);
                  const prog = Math.min(target, q.progress);
                  const ratio = prog / target;
                  const canClaim = !q.claimed && q.progress >= target;
                  return (
                    <View key={q.code} style={styles.questRow}>
                      <View style={styles.questTop}>
                        <Text style={styles.questIcon}>{q.icon || '🎯'}</Text>
                        <View style={styles.questMeta}>
                          <Text allowFontScaling numberOfLines={2} style={styles.questTitle}>
                            {title}
                          </Text>
                          <Text allowFontScaling style={styles.questProgressText}>
                            {prog}/{target}
                          </Text>
                        </View>
                        <View style={styles.questRewardPill}>
                          <Text allowFontScaling={false} style={styles.questRewardText}>
                            +{q.reward_coins} 🪙
                          </Text>
                        </View>
                      </View>
                      <ProgressBar
                        value={ratio}
                        color={q.claimed ? colors.success : canClaim ? colors.neonLime : colors.electricBlue}
                        height={7}
                      />
                      {q.claimed ? (
                        <Text allowFontScaling={false} style={styles.questClaimedText}>
                          {language === 'ru' ? '✓ Получено' : '✓ Claimed'}
                        </Text>
                      ) : canClaim ? (
                        <Button
                          title={language === 'ru' ? 'ЗАБРАТЬ' : 'CLAIM'}
                          size="sm"
                          loading={claimingCode === q.code}
                          onPress={() => void handleClaimQuest(q.code)}
                          style={styles.questClaimBtn}
                        />
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </Card>
          ) : null}

          {/* Today's Leaderboard */}
          <Card style={styles.boardCard}>
            <Text allowFontScaling style={styles.sectionLabel}>
              {t('daily.leaderboardTitle')}
            </Text>
            {daily.leaderboard.length === 0 ? (
              <Text allowFontScaling style={styles.emptyBoard}>
                {t('daily.leaderboardEmpty')}
              </Text>
            ) : (
              daily.leaderboard.map((row) => (
                <Pressable
                  key={`${row.user_id}-${row.rank}`}
                  onPress={() => router.push({ pathname: '/player/[id]', params: { id: row.user_id } })}
                  style={[styles.boardRow, row.is_me && styles.boardRowMe]}
                >
                  <Text
                    allowFontScaling
                    style={[
                      styles.boardRank,
                      row.rank === 1 && { color: '#FFC83D' },
                      row.rank === 2 && { color: '#C0C7D1' },
                      row.rank === 3 && { color: '#CD7F32' },
                    ]}
                  >
                    #{row.rank}
                  </Text>
                  <Avatar avatarKey={row.avatar} size={34} />
                  <View style={styles.boardMeta}>
                    <View style={styles.boardNameRow}>
                      <Text allowFontScaling numberOfLines={1} style={styles.boardName}>
                        @{row.username}
                      </Text>
                      {row.is_admin ? <AdminBadge compact /> : null}
                    </View>
                  </View>
                  <Text allowFontScaling style={styles.boardTime}>
                    {formatElapsedMs(row.total_ms)}
                  </Text>
                </Pressable>
              ))
            )}
          </Card>
        </>
      )}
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
    paddingVertical: spacing.lg,
  },
  navBar: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: spacing.sm,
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
  navCenter: {
    flex: 1,
    alignItems: 'center' as const,
  },
  navTitle: {
    color: c.textPrimary,
    fontSize: 17,
    fontWeight: '900' as const,
    letterSpacing: 1,
  },
  navDate: {
    color: c.textMuted,
    fontSize: 11,
    fontWeight: '700' as const,
  },
  streakPill: {
    backgroundColor: c.accentSoft,
    borderWidth: 1,
    borderColor: c.electricBlue,
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  streakText: {
    color: c.electricBlue,
    fontSize: 12,
    fontWeight: '900' as const,
  },
  progressCard: {
    gap: spacing.sm,
  },
  progressTop: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
  },
  progressLabel: {
    color: c.textPrimary,
    fontSize: 13,
    fontWeight: '900' as const,
    letterSpacing: 0.7,
  },
  progressCount: {
    color: c.neonLime,
    fontSize: 14,
    fontWeight: '900' as const,
  },
  totalTime: {
    color: c.success,
    fontSize: 16,
    fontWeight: '900' as const,
  },
  feedbackCard: {
    alignItems: 'center' as const,
    gap: 4,
    padding: spacing.md,
  },
  feedbackTitle: {
    fontSize: 14,
    fontWeight: '900' as const,
    textAlign: 'center' as const,
  },
  feedbackHint: {
    color: c.textSecondary,
    fontSize: 12,
    fontWeight: '700' as const,
  },
  itemsList: {
    gap: spacing.sm,
  },
  itemCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    padding: spacing.md,
  },
  itemMeta: {
    flex: 1,
    gap: 4,
  },
  itemTitleRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
  },
  itemEmoji: {
    fontSize: 18,
  },
  itemName: {
    color: c.textPrimary,
    fontSize: 15,
    fontWeight: '900' as const,
    flexShrink: 1,
  },
  itemSubRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.xs,
  },
  itemCat: {
    color: c.textSecondary,
    fontSize: 12,
    fontWeight: '600' as const,
  },
  diffChip: {
    borderRadius: radius.full,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 1,
  },
  diffText: {
    fontSize: 9,
    fontWeight: '900' as const,
    letterSpacing: 0.5,
  },
  foundPill: {
    backgroundColor: 'rgba(70, 199, 146, 0.16)',
    borderWidth: 1,
    borderColor: c.success,
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  foundPillText: {
    color: c.success,
    fontSize: 12,
    fontWeight: '900' as const,
  },
  questsCard: {
    gap: spacing.sm,
  },
  questsList: {
    gap: spacing.sm,
  },
  questRow: {
    backgroundColor: c.surface2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    padding: spacing.sm,
    gap: 6,
  },
  questTop: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
  },
  questIcon: {
    fontSize: 20,
  },
  questMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  questTitle: {
    color: c.textPrimary,
    fontSize: 13,
    fontWeight: '800' as const,
    flexShrink: 1,
  },
  questProgressText: {
    color: c.textSecondary,
    fontSize: 11,
    fontWeight: '700' as const,
  },
  questRewardPill: {
    backgroundColor: 'rgba(235, 183, 59, 0.16)',
    borderWidth: 1,
    borderColor: '#EBB73B',
    borderRadius: radius.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
    flexShrink: 0,
  },
  questRewardText: {
    color: '#EBB73B',
    fontSize: 11,
    fontWeight: '900' as const,
  },
  questClaimedText: {
    color: c.success,
    fontSize: 11,
    fontWeight: '800' as const,
    textAlign: 'right' as const,
  },
  questClaimBtn: {
    alignSelf: 'flex-end' as const,
  },
  boardCard: {
    gap: spacing.sm,
  },
  sectionLabel: {
    color: c.textSecondary,
    fontSize: 11,
    fontWeight: '900' as const,
    letterSpacing: 1,
  },
  emptyBoard: {
    color: c.textMuted,
    fontSize: 13,
    paddingVertical: spacing.xs,
  },
  boardRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    backgroundColor: c.surface2,
    borderRadius: radius.md,
    paddingVertical: 8,
    paddingHorizontal: spacing.sm,
  },
  boardRowMe: {
    borderWidth: 1,
    borderColor: c.neonLime,
    backgroundColor: c.primarySoft,
  },
  boardRank: {
    width: 30,
    color: c.textSecondary,
    fontSize: 13,
    fontWeight: '900' as const,
  },
  boardMeta: {
    flex: 1,
  },
  boardNameRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
  },
  boardName: {
    color: c.textPrimary,
    fontSize: 14,
    fontWeight: '800' as const,
    flexShrink: 1,
  },
  boardTime: {
    color: c.neonLime,
    fontSize: 14,
    fontWeight: '900' as const,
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
    backgroundColor: c.electricBlue,
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  camTimerText: {
    color: c.pureWhite,
    fontSize: 13,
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
    color: c.neonLime,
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
});
