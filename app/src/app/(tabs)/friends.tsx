import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Share, Text, TextInput, View } from 'react-native';
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  RankBadge,
  Screen,
  useToast,
} from '@/components/ui';
import {
  addFriendByCode,
  createLobby,
  getFriendlyError,
  getFriends,
  inviteToLobby,
  respondFriendRequest,
  searchPlayers,
  sendFriendRequest,
} from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import type { Friend, FriendRequest, PublicPlayer } from '@/lib/types';
import { radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

export default function FriendsScreen() {
  const { profile, language, supabaseReady, t } = useAuth();
  const { showToast } = useToast();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);

  const [friends, setFriends] = useState<Friend[]>([]);
  const [incoming, setIncoming] = useState<FriendRequest[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequest[]>([]);
  const [friendCodeInput, setFriendCodeInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PublicPlayer[]>([]);
  const [challengingId, setChallengingId] = useState<string | null>(null);

  const loadFriends = useCallback(async () => {
    if (!supabaseReady) return;
    try {
      const data = await getFriends();
      setFriends(data?.friends ?? []);
      setIncoming(data?.incoming ?? []);
      setOutgoing(data?.outgoing ?? []);
    } catch {
      // ignore transient error
    }
  }, [supabaseReady]);

  useFocusEffect(
    useCallback(() => {
      void loadFriends();
    }, [loadFriends])
  );

  useEffect(() => {
    if (!supabaseReady) return;
    if (searchQuery.trim().length < 2) {
      const clearTimer = setTimeout(() => setSearchResults([]), 0);
      return () => clearTimeout(clearTimer);
    }
    const timer = setTimeout(() => {
      searchPlayers(searchQuery, 15)
        .then((res) => setSearchResults(res ?? []))
        .catch(() => setSearchResults([]));
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery, supabaseReady]);

  const handleCopyCode = async () => {
    if (!profile?.friend_code) return;
    await Clipboard.setStringAsync(profile.friend_code);
    showToast(t('common.copied'), 'success');
  };

  const handleShareCode = async () => {
    if (!profile?.friend_code) return;
    await Share.share({
      message: `Add me on ROOM RUSH! Friend code: ${profile.friend_code}`,
    });
  };

  const handleAddByCode = async () => {
    const code = friendCodeInput.trim().toUpperCase();
    if (!code) return;
    try {
      await addFriendByCode(code);
      setFriendCodeInput('');
      showToast(t('friends.requestSent'), 'success');
      void loadFriends();
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    }
  };

  const handleChallenge = async (friend: Friend) => {
    setChallengingId(friend.id);
    try {
      const lobby = await createLobby('1v1', false);
      await inviteToLobby(lobby.match_id, friend.id);
      router.push({ pathname: '/lobby/[id]', params: { id: lobby.match_id } });
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setChallengingId(null);
    }
  };

  const handleRespond = async (reqId: string, accept: boolean) => {
    try {
      await respondFriendRequest(reqId, accept);
      void loadFriends();
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    }
  };

  const handleSendRequest = async (userId: string) => {
    try {
      await sendFriendRequest(userId);
      showToast(t('friends.requestSent'), 'success');
      void loadFriends();
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    }
  };

  return (
    <Screen scroll contentStyle={styles.content}>
      <Text allowFontScaling style={styles.title}>
        {t('friends.title')}
      </Text>

      {/* My Friend Code */}
      <Card style={styles.codeCard}>
        <Text allowFontScaling style={styles.sectionLabel}>
          {t('friends.myCode')}
        </Text>
        <Text allowFontScaling style={styles.myCode}>
          {profile?.friend_code ?? '——'}
        </Text>
        <View style={styles.rowGap}>
          <Button title={t('common.copy')} variant="secondary" size="sm" onPress={handleCopyCode} style={styles.flex} />
          <Button title={t('common.share')} variant="blue" size="sm" onPress={handleShareCode} style={styles.flex} />
        </View>
      </Card>

      {/* Add by Code */}
      <View style={styles.rowGap}>
        <TextInput
          value={friendCodeInput}
          onChangeText={(v) => setFriendCodeInput(v.toUpperCase())}
          placeholder={t('friends.codePlaceholder')}
          placeholderTextColor={colors.textMuted}
          autoCapitalize="characters"
          style={styles.input}
        />
        <Button title={t('friends.add')} size="sm" onPress={handleAddByCode} />
      </View>

      {/* Search */}
      <TextInput
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder={t('friends.searchPlaceholder')}
        placeholderTextColor={colors.textMuted}
        autoCapitalize="none"
        style={styles.input}
      />

      {searchResults.length > 0 ? (
        <View style={styles.section}>
          <Text allowFontScaling style={styles.sectionLabel}>
            {t('friends.searchResults')}
          </Text>
          {searchResults.map((p) => (
            <Card key={p.id} style={styles.personCard}>
              <Pressable
                style={styles.personLeft}
                onPress={() => router.push({ pathname: '/player/[id]', params: { id: p.id } })}
              >
                <Avatar avatarKey={p.avatar} size={38} />
                <View style={styles.flex}>
                  <Text allowFontScaling numberOfLines={1} style={styles.name}>
                    {p.display_name || p.username}
                  </Text>
                  <Text allowFontScaling style={styles.handle}>
                    @{p.username} · {p.rating}
                  </Text>
                </View>
              </Pressable>
              {!p.is_friend ? (
                <Button title="+" size="sm" onPress={() => handleSendRequest(p.id)} />
              ) : null}
            </Card>
          ))}
        </View>
      ) : null}

      {/* Incoming requests */}
      {incoming.length > 0 ? (
        <View style={styles.section}>
          <Text allowFontScaling style={styles.sectionLabel}>
            {t('friends.incoming')}
          </Text>
          {incoming.map((req) => (
            <Card key={req.id} accentColor={colors.electricBlue} style={styles.personCard}>
              <View style={styles.personLeft}>
                <Avatar avatarKey={req.user.avatar} size={38} />
                <View style={styles.flex}>
                  <Text allowFontScaling style={styles.name}>
                    @{req.user.username}
                  </Text>
                  <RankBadge tier={req.user.rank_tier} rating={req.user.rating} size="sm" />
                </View>
              </View>
              <View style={styles.rowGap}>
                <Button title="✓" size="sm" onPress={() => handleRespond(req.id, true)} />
                <Button title="✕" variant="secondary" size="sm" onPress={() => handleRespond(req.id, false)} />
              </View>
            </Card>
          ))}
        </View>
      ) : null}

      {/* Outgoing requests */}
      {outgoing.length > 0 ? (
        <View style={styles.section}>
          <Text allowFontScaling style={styles.sectionLabel}>
            {t('friends.outgoing')}
          </Text>
          {outgoing.map((req) => (
            <Card key={req.id} style={styles.personCard}>
              <View style={styles.personLeft}>
                <Avatar avatarKey={req.user.avatar} size={34} />
                <Text allowFontScaling style={styles.name}>
                  @{req.user.username}
                </Text>
              </View>
              <Text allowFontScaling style={styles.pendingTag}>
                {t('friends.pending')}
              </Text>
            </Card>
          ))}
        </View>
      ) : null}

      {/* Friends list */}
      <View style={styles.section}>
        <Text allowFontScaling style={styles.sectionLabel}>
          {t('friends.friendsList')} ({friends.length})
        </Text>
        {friends.length === 0 ? (
          <EmptyState
            icon="🤝"
            title={supabaseReady ? t('friends.empty') : t('common.connectSupabase')}
          />
        ) : (
          friends.map((f) => (
            <Card key={f.id} style={styles.personCard}>
              <Pressable
                style={styles.personLeft}
                onPress={() => router.push({ pathname: '/player/[id]', params: { id: f.id } })}
              >
                <Avatar avatarKey={f.avatar} size={42} presence={f.presence} />
                <View style={styles.flex}>
                  <Text allowFontScaling numberOfLines={1} style={styles.name}>
                    {f.display_name || f.username}
                  </Text>
                  <Text allowFontScaling style={styles.handle}>
                    @{f.username} · {f.rating} · {t(`friends.${f.presence}`)}
                  </Text>
                </View>
              </Pressable>
              <Button
                title={t('friends.challenge')}
                size="sm"
                loading={challengingId === f.id}
                onPress={() => void handleChallenge(f)}
              />
            </Card>
          ))
        )}
      </View>
    </Screen>
  );
}

const makeStyles = (c: PaletteColors) => ({
  content: {
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  flex: { flex: 1 },
  title: {
    color: c.textPrimary,
    fontSize: 26,
    fontWeight: '900' as const,
    letterSpacing: 0.6,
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
  myCode: {
    color: c.neonLime,
    fontSize: 28,
    fontWeight: '900' as const,
    letterSpacing: 4,
  },
  rowGap: {
    flexDirection: 'row' as const,
    gap: spacing.sm,
    alignItems: 'center' as const,
  },
  input: {
    flex: 1,
    backgroundColor: c.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    color: c.textPrimary,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    fontSize: 14,
  },
  section: {
    gap: spacing.sm,
  },
  personCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: spacing.sm,
    padding: spacing.md,
  },
  personLeft: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    flex: 1,
  },
  name: {
    color: c.textPrimary,
    fontSize: 15,
    fontWeight: '800' as const,
  },
  handle: {
    color: c.textSecondary,
    fontSize: 12,
  },
  pendingTag: {
    color: c.textMuted,
    fontSize: 12,
    fontWeight: '700' as const,
  },
});
