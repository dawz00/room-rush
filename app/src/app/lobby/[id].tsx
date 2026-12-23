import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Share, Text, View } from 'react-native';
import {
  Avatar,
  Button,
  Card,
  CategoryArtwork,
  LoadingState,
  PlayerCard,
  Screen,
  useToast,
} from '@/components/ui';
import { APP_SCHEME } from '@/config/app';
import {
  getFriendlyError,
  getFriends,
  getMatchState,
  inviteToLobby,
  leaveLobby,
  startLobby,
} from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import { useMatchRealtime } from '@/lib/realtime';
import type { Friend, MatchState } from '@/lib/types';
import { radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

export default function LobbyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, language, t } = useAuth();
  const { showToast } = useToast();
  const { colors, teamColors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);

  const [state, setState] = useState<MatchState | null>(null);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [invitedIds, setInvitedIds] = useState<Record<string, boolean>>({});
  const [starting, setStarting] = useState(false);

  const loadState = useCallback(async () => {
    if (!id) return;
    try {
      const next = await getMatchState(id);
      setState(next);
      if (next.status === 'starting' || next.status === 'active') {
        router.replace({ pathname: '/match/[id]', params: { id } });
      }
      if (next.status === 'completed') {
        router.replace({ pathname: '/result/[id]', params: { id } });
      }
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    }
  }, [id, language, showToast]);

  useEffect(() => {
    const tId = setTimeout(() => {
      void loadState();
    }, 0);
    getFriends()
      .then((res) => setFriends(res?.friends ?? []))
      .catch(() => {});
    return () => clearTimeout(tId);
  }, [loadState]);

  useMatchRealtime(id, (event) => {
    if (event === 'state') void loadState();
  });

  if (!state) {
    return (
      <Screen>
        <LoadingState label={t('common.loading')} />
      </Screen>
    );
  }

  const isHost = state.host_id === user?.id;
  const isFull = state.players.length >= state.max_players;
  const inviteCode = state.invite_code ?? '';
  const joinLink = `${APP_SCHEME}://join/${inviteCode}`;

  const handleCopy = async () => {
    if (!inviteCode) return;
    await Clipboard.setStringAsync(inviteCode);
    showToast(t('common.copied'), 'success');
  };

  const handleShare = async () => {
    if (!inviteCode) return;
    await Share.share({
      message: t('lobby.shareMessage', {
        mode: t(`modes.${state.mode}`),
        code: inviteCode,
        link: joinLink,
      }),
    });
  };

  const handleInvite = async (friendId: string) => {
    try {
      await inviteToLobby(state.id, friendId);
      setInvitedIds((prev) => ({ ...prev, [friendId]: true }));
      showToast(t('lobby.invited'), 'success');
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    }
  };

  const handleStart = async () => {
    setStarting(true);
    try {
      await startLobby(state.id);
      router.replace({ pathname: '/match/[id]', params: { id: state.id } });
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setStarting(false);
    }
  };

  const handleLeave = async () => {
    try {
      await leaveLobby(state.id);
    } catch {
      // ignore
    }
    router.replace('/(tabs)');
  };

  const slots = Array.from({ length: state.max_players }).map((_, idx) => {
    const p = state.players[idx];
    const team = state.mode === '2v2' ? (idx < 2 ? 1 : 2) : idx + 1;
    return { idx, player: p, team };
  });

  return (
    <Screen scroll edges={['top', 'bottom', 'left', 'right']} contentStyle={styles.content}>
      <View style={styles.header}>
        <Text allowFontScaling style={styles.modeTag}>
          {t(`modes.${state.mode}`).toUpperCase()} · {state.players.length}/{state.max_players}
        </Text>
        <Text allowFontScaling style={styles.title}>
          {t('lobby.title')}
        </Text>
      </View>

      {inviteCode ? (
        <Card accentColor={colors.neonLime} style={styles.codeCard}>
          <Text allowFontScaling style={styles.sectionLabel}>
            {t('lobby.inviteCode')}
          </Text>
          <Text allowFontScaling style={styles.code}>
            {inviteCode}
          </Text>
          <View style={styles.rowGap}>
            <Button title={t('lobby.copyCode')} variant="secondary" size="sm" onPress={handleCopy} style={styles.flex} />
            <Button title={t('lobby.shareLink')} variant="blue" size="sm" onPress={handleShare} style={styles.flex} />
          </View>
        </Card>
      ) : null}

      {state.allowed_categories && state.allowed_categories.length > 0 ? (
        <View style={styles.catSection}>
          <Text allowFontScaling style={styles.sectionLabel}>
            {t('lobby.activeCategories')}
          </Text>
          <View style={styles.catChipRow}>
            {state.allowed_categories.map((cat) => (
              <View key={cat} style={styles.catChip}>
                <CategoryArtwork category={cat} size={15} showFrame={false} />
                <Text allowFontScaling style={styles.catChipText}>
                  {t(`categories.${cat}`)}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      <View style={styles.section}>
        <Text allowFontScaling style={styles.sectionLabel}>
          {t('lobby.players')}
        </Text>
        {slots.map((s) =>
          s.player ? (
            <PlayerCard
              key={s.player.user_id ?? s.idx}
              username={s.player.username}
              displayName={s.player.display_name}
              avatar={s.player.avatar}
              rating={s.player.rating}
              rankTier={s.player.rank_tier}
              accentColor={teamColors[s.player.team] ?? colors.electricBlue}
              badgeText={
                s.player.user_id === state.host_id
                  ? t('common.host')
                  : state.mode === '2v2'
                    ? t('lobby.team', { num: s.player.team })
                    : undefined
              }
            />
          ) : (
            <View key={`empty-${s.idx}`} style={styles.emptySlot}>
              <Text allowFontScaling style={styles.emptyText}>
                {state.mode === '2v2' ? `${t('lobby.team', { num: s.team })} · ` : ''}
                {t('lobby.emptySlot')}
              </Text>
            </View>
          )
        )}
      </View>

      <Text allowFontScaling style={styles.note}>
        {t('lobby.autoStartNote')}
      </Text>

      <View style={styles.section}>
        <Text allowFontScaling style={styles.sectionLabel}>
          {t('lobby.inviteFriends')}
        </Text>
        {friends.length === 0 ? (
          <Text allowFontScaling style={styles.noFriends}>
            {t('lobby.noFriends')}
          </Text>
        ) : (
          friends.map((f) => {
            const alreadyIn = state.players.some((p) => p.user_id === f.id);
            const invited = invitedIds[f.id];
            return (
              <Card key={f.id} style={styles.friendRow}>
                <Avatar avatarKey={f.avatar} size={36} presence={f.presence} />
                <View style={styles.flex}>
                  <Text allowFontScaling style={styles.friendName}>
                    @{f.username}
                  </Text>
                  <Text allowFontScaling style={styles.friendSub}>
                    {t(`friends.${f.presence}`)}
                  </Text>
                </View>
                <Button
                  title={invited ? t('lobby.invited') : t('lobby.invite')}
                  size="sm"
                  variant={invited ? 'secondary' : 'blue'}
                  disabled={alreadyIn || invited}
                  onPress={() => void handleInvite(f.id)}
                />
              </Card>
            );
          })
        )}
      </View>

      <View style={styles.footer}>
        {isHost ? (
          <Button
            title={isFull ? t('lobby.startMatch') : t('lobby.waitingHost')}
            size="lg"
            disabled={!isFull}
            loading={starting}
            onPress={() => void handleStart()}
          />
        ) : null}
        <Button
          title={t('lobby.leaveLobby')}
          variant="danger"
          size="md"
          onPress={() => void handleLeave()}
        />
      </View>
    </Screen>
  );
}

const makeStyles = (c: PaletteColors) => ({
  content: {
    paddingVertical: spacing.lg,
    gap: spacing.md,
  },
  flex: { flex: 1 },
  header: {
    alignItems: 'center' as const,
    gap: 4,
  },
  modeTag: {
    color: c.electricBlue,
    fontSize: 12,
    fontWeight: '900' as const,
    letterSpacing: 1.5,
  },
  title: {
    color: c.textPrimary,
    fontSize: 26,
    fontWeight: '900' as const,
  },
  codeCard: {
    alignItems: 'center' as const,
    gap: spacing.sm,
  },
  sectionLabel: {
    color: c.textSecondary,
    fontSize: 11,
    fontWeight: '900' as const,
    letterSpacing: 1,
    textTransform: 'uppercase' as const,
  },
  code: {
    color: c.neonLime,
    fontSize: 34,
    fontWeight: '900' as const,
    letterSpacing: 5,
  },
  rowGap: {
    flexDirection: 'row' as const,
    gap: spacing.sm,
    width: '100%' as const,
  },
  section: {
    gap: spacing.sm,
  },
  emptySlot: {
    borderWidth: 1.5,
    borderStyle: 'dashed' as const,
    borderColor: c.surfaceBorder,
    borderRadius: radius.lg,
    padding: spacing.lg,
    alignItems: 'center' as const,
  },
  emptyText: {
    color: c.textMuted,
    fontSize: 14,
    fontWeight: '700' as const,
  },
  note: {
    color: c.textMuted,
    fontSize: 12,
    textAlign: 'center' as const,
  },
  noFriends: {
    color: c.textMuted,
    fontSize: 13,
  },
  friendRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    padding: spacing.md,
  },
  friendName: {
    color: c.textPrimary,
    fontSize: 14,
    fontWeight: '800' as const,
  },
  friendSub: {
    color: c.textSecondary,
    fontSize: 12,
  },
  catSection: {
    gap: spacing.xs,
  },
  catChipRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: spacing.xs,
  },
  catChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    backgroundColor: c.surface,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  catChipText: {
    color: c.textSecondary,
    fontSize: 11,
    fontWeight: '700' as const,
  },
  footer: {
    gap: spacing.sm,
    marginTop: spacing.md,
  },
});
