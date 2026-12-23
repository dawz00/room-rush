import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, Share, Text, TextInput, View } from 'react-native';
import { ClubChatModal } from '@/components/ClubChatModal';
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  ModalSheet,
  RankBadge,
  Screen,
  useToast,
} from '@/components/ui';
import {
  addFriendByCode,
  createClub,
  createLobby,
  getClubs,
  getFriendlyError,
  getFriends,
  inviteToLobby,
  joinClub,
  leaveClub,
  respondFriendRequest,
  searchPlayers,
  sendFriendRequest,
} from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import { getCached, hydrateCache, setCached } from '@/lib/cache';
import { generateRandomClub } from '@/lib/randomName';
import type { Club, Friend, FriendRequest, PublicPlayer } from '@/lib/types';
import { radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

type SocialTab = 'friends' | 'clubs';

interface FriendsCache {
  friends: Friend[];
  incoming: FriendRequest[];
  outgoing: FriendRequest[];
}

const CLUB_ICONS = ['⚡', '🔥', '👑', '🛡️', '🚀', '🎯', '🐺', '💎'] as const;

export default function FriendsScreen() {
  const { profile, language, supabaseReady, t } = useAuth();
  const { showToast } = useToast();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);

  const [tab, setTab] = useState<SocialTab>('clubs');

  // Friends state (initialized synchronously from SWR cache)
  const initialFriends = getCached<FriendsCache>('friends:data');
  const [friends, setFriends] = useState<Friend[]>(() => initialFriends?.friends ?? []);
  const [incoming, setIncoming] = useState<FriendRequest[]>(() => initialFriends?.incoming ?? []);
  const [outgoing, setOutgoing] = useState<FriendRequest[]>(() => initialFriends?.outgoing ?? []);
  const [friendCodeInput, setFriendCodeInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PublicPlayer[]>([]);
  const [challengingId, setChallengingId] = useState<string | null>(null);

  // Clubs state (initialized synchronously from SWR cache)
  const [clubs, setClubs] = useState<Club[]>(() => getCached<Club[]>('clubs:list') ?? []);
  const [clubsBusyId, setClubsBusyId] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [clubName, setClubName] = useState('');
  const [clubTag, setClubTag] = useState('');
  const [clubIcon, setClubIcon] = useState<string>(CLUB_ICONS[0]);
  const [clubDesc, setClubDesc] = useState('');
  const [creatingClub, setCreatingClub] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (getCached<FriendsCache>('friends:data') === null) {
      void hydrateCache<FriendsCache>('friends:data').then((hydrated) => {
        if (!cancelled && hydrated) {
          setFriends((prev) => (prev.length === 0 ? hydrated.friends ?? [] : prev));
          setIncoming((prev) => (prev.length === 0 ? hydrated.incoming ?? [] : prev));
          setOutgoing((prev) => (prev.length === 0 ? hydrated.outgoing ?? [] : prev));
        }
      });
    }
    if (getCached<Club[]>('clubs:list') === null) {
      void hydrateCache<Club[]>('clubs:list').then((hydrated) => {
        if (!cancelled && hydrated) {
          setClubs((prev) => (prev.length === 0 ? hydrated : prev));
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, []);

  const loadFriends = useCallback(async () => {
    if (!supabaseReady) return;
    try {
      const data = await getFriends();
      const next: FriendsCache = {
        friends: data?.friends ?? [],
        incoming: data?.incoming ?? [],
        outgoing: data?.outgoing ?? [],
      };
      setFriends(next.friends);
      setIncoming(next.incoming);
      setOutgoing(next.outgoing);
      setCached('friends:data', next);
    } catch {
      // ignore transient error
    }
  }, [supabaseReady]);

  const loadClubs = useCallback(async () => {
    if (!supabaseReady) return;
    try {
      const list = await getClubs();
      const safe = list ?? [];
      setClubs(safe);
      setCached('clubs:list', safe);
    } catch {
      // ignore transient error
    }
  }, [supabaseReady]);

  useFocusEffect(
    useCallback(() => {
      void loadFriends();
      void loadClubs();
    }, [loadFriends, loadClubs])
  );

  const sortedClubs = useMemo(
    () => clubs.slice().sort((a, b) => (b.total_rating ?? 0) - (a.total_rating ?? 0)),
    [clubs]
  );

  const amInClub = useMemo(() => clubs.some((c) => c.is_member), [clubs]);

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

  const handleJoinClub = async (club: Club) => {
    setClubsBusyId(club.id);
    try {
      await joinClub(club.id);
      showToast(
        language === 'ru' ? `Вы вступили в [${club.tag}]!` : `Joined [${club.tag}]!`,
        'success'
      );
      await loadClubs();
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setClubsBusyId(null);
    }
  };

  const handleLeaveClub = async (club: Club) => {
    setClubsBusyId(club.id);
    try {
      await leaveClub();
      showToast(
        language === 'ru' ? `Вы покинули [${club.tag}]` : `Left [${club.tag}]`,
        'info'
      );
      await loadClubs();
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setClubsBusyId(null);
    }
  };

  const handleRandomizeClub = () => {
    const rnd = generateRandomClub(language);
    setClubName(rnd.name);
    setClubTag(rnd.tag);
    setClubIcon(rnd.icon);
    setClubDesc(rnd.description);
  };

  const handleCreateClub = async () => {
    let cleanName = clubName.trim();
    let cleanTag = clubTag.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    let cleanIcon = clubIcon;
    let cleanDesc = clubDesc.trim();

    if (!cleanName && !cleanTag) {
      const rnd = generateRandomClub(language);
      cleanName = rnd.name;
      cleanTag = rnd.tag;
      cleanIcon = rnd.icon;
      cleanDesc = cleanDesc || rnd.description;
    }

    if (cleanName.length < 3 || cleanName.length > 24) {
      showToast(
        language === 'ru' ? 'Название: 3–24 символа' : 'Name must be 3–24 chars',
        'error'
      );
      return;
    }
    if (cleanTag.length < 2 || cleanTag.length > 6) {
      showToast(
        language === 'ru' ? 'Тег: 2–6 букв/цифр' : 'Tag must be 2–6 letters/digits',
        'error'
      );
      return;
    }
    setCreatingClub(true);
    try {
      await createClub(cleanName, cleanTag, cleanIcon, cleanDesc);
      setCreateOpen(false);
      setClubName('');
      setClubTag('');
      setClubDesc('');
      showToast(
        language === 'ru' ? `Клуб [${cleanTag}] создан!` : `Club [${cleanTag}] created!`,
        'success'
      );
      await loadClubs();
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setCreatingClub(false);
    }
  };

  return (
    <Screen scroll contentStyle={styles.content}>
      <Text allowFontScaling style={styles.title}>
        {language === 'ru' ? 'СОЦИУМ' : 'SOCIAL'}
      </Text>

      {/* 2-tab segmented switcher — Clubs first! */}
      <View style={styles.segment}>
        {(
          [
            { id: 'clubs' as const, label: language === 'ru' ? '🛡️ Клубы' : '🛡️ Clubs' },
            { id: 'friends' as const, label: language === 'ru' ? '🤝 Друзья' : '🤝 Friends' },
          ]
        ).map((item) => {
          const active = tab === item.id;
          return (
            <Pressable
              key={item.id}
              onPress={() => setTab(item.id)}
              style={[styles.segBtn, active && styles.segActive]}
            >
              <Text allowFontScaling style={[styles.segText, active && styles.segTextActive]}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {tab === 'friends' ? (
        <>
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
        </>
      ) : (
        <View style={styles.section}>
          {(() => {
            const myClub = sortedClubs.find((c) => c.is_member) ?? null;
            if (myClub) {
              return (
                <Card accentColor={colors.neonLime} style={styles.clubCard}>
                  <View style={styles.clubTop}>
                    <View style={[styles.clubEmblem, { borderColor: colors.neonLime, borderWidth: 2, width: 54, height: 54, borderRadius: 16 }]}>
                      <Text style={{ fontSize: 28 }}>{myClub.icon || '🛡️'}</Text>
                    </View>
                    <View style={styles.flex}>
                      <Text allowFontScaling={false} style={{ color: colors.neonLime, fontSize: 10, fontWeight: '900', letterSpacing: 0.6 }}>
                        {language === 'ru' ? 'МОЙ КЛУБ' : 'MY CLUB'}
                      </Text>
                      <View style={styles.clubNameRow}>
                        <Text allowFontScaling={false} style={styles.clubTag}>
                          [{myClub.tag}]
                        </Text>
                        <Text allowFontScaling numberOfLines={1} style={[styles.clubName, { fontSize: 16 }]}>
                          {myClub.name}
                        </Text>
                      </View>
                      <Text allowFontScaling={false} style={styles.clubMeta}>
                        🏆 {myClub.total_rating} MMR · 👥 {myClub.member_count}
                      </Text>
                    </View>
                  </View>
                  {myClub.description ? (
                    <Text allowFontScaling style={styles.clubDesc}>
                      {myClub.description}
                    </Text>
                  ) : null}
                  <View style={styles.rowGap}>
                    <Button
                      title={language === 'ru' ? '💬 ЧАТ КЛУБА' : '💬 CLUB CHAT'}
                      variant="blue"
                      size="sm"
                      onPress={() => setChatOpen(true)}
                      style={styles.flex}
                    />
                    <Button
                      title={language === 'ru' ? 'ПОКИНУТЬ' : 'LEAVE'}
                      variant="secondary"
                      size="sm"
                      loading={clubsBusyId === myClub.id}
                      onPress={() => void handleLeaveClub(myClub)}
                    />
                  </View>
                </Card>
              );
            }
            return (
              <Card accentColor={colors.electricBlue} style={{ gap: spacing.sm }}>
                <Text allowFontScaling style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '900' }}>
                  {language === 'ru' ? '🛡️ Клубный хаб' : '🛡️ Club Hub'}
                </Text>
                <Text allowFontScaling style={{ color: colors.textSecondary, fontSize: 12 }}>
                  {language === 'ru'
                    ? 'Создайте свой клуб или вступите в топ-клан. Жмите «Случайный» для угарного названия из 680+ вариантов!'
                    : 'Create or join a club. Tap Random for a hilarious name from 680+ combos!'}
                </Text>
                <View style={styles.rowGap}>
                  <Button
                    title={language === 'ru' ? '+ СОЗДАТЬ' : '+ CREATE'}
                    size="sm"
                    onPress={() => setCreateOpen(true)}
                    style={styles.flex}
                  />
                  <Button
                    title={language === 'ru' ? '🎲 СЛУЧАЙНЫЙ' : '🎲 RANDOM'}
                    variant="blue"
                    size="sm"
                    onPress={() => {
                      handleRandomizeClub();
                      setCreateOpen(true);
                    }}
                    style={styles.flex}
                  />
                </View>
              </Card>
            );
          })()}

          <Text allowFontScaling style={styles.sectionLabel}>
            {language === 'ru' ? `ТОП КЛУБОВ (${sortedClubs.length})` : `TOP CLUBS (${sortedClubs.length})`}
          </Text>

          {sortedClubs.length === 0 ? (
            <EmptyState
              icon="🛡️"
              title={
                supabaseReady
                  ? language === 'ru'
                    ? 'Клубов пока нет — станьте первым!'
                    : 'No clubs yet — create the first one!'
                  : t('common.connectSupabase')
              }
            />
          ) : (
            sortedClubs.map((club, idx) => {
              const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;
              return (
                <Card
                  key={club.id}
                  accentColor={club.is_member ? colors.neonLime : undefined}
                  style={styles.clubCard}
                >
                  <View style={styles.clubTop}>
                    <View style={styles.clubEmblem}>
                      <Text style={styles.clubEmblemText}>{club.icon || '⚡'}</Text>
                    </View>
                    <View style={styles.flex}>
                      <View style={styles.clubNameRow}>
                        <Text allowFontScaling={false} style={styles.clubRank}>
                          {medal}
                        </Text>
                        <Text allowFontScaling={false} style={styles.clubTag}>
                          [{club.tag}]
                        </Text>
                        <Text allowFontScaling numberOfLines={1} style={styles.clubName}>
                          {club.name}
                        </Text>
                      </View>
                      <Text allowFontScaling={false} style={styles.clubMeta}>
                        🏆 {club.total_rating} · 👥 {club.member_count}
                      </Text>
                      {club.description ? (
                        <Text allowFontScaling numberOfLines={2} style={styles.clubDesc}>
                          {club.description}
                        </Text>
                      ) : null}
                    </View>
                  </View>

                  {club.is_member ? (
                    <Button
                      title={language === 'ru' ? 'ВЫЙТИ' : 'LEAVE'}
                      variant="secondary"
                      size="sm"
                      loading={clubsBusyId === club.id}
                      onPress={() => void handleLeaveClub(club)}
                    />
                  ) : (
                    <Button
                      title={language === 'ru' ? 'ВСТУПИТЬ' : 'JOIN'}
                      variant="blue"
                      size="sm"
                      disabled={amInClub}
                      loading={clubsBusyId === club.id}
                      onPress={() => void handleJoinClub(club)}
                    />
                  )}
                </Card>
              );
            })
          )}
        </View>
      )}

      <ModalSheet
        visible={createOpen}
        onClose={() => setCreateOpen(false)}
        title={language === 'ru' ? 'Создать клуб' : 'Create Club'}
      >
        <View style={styles.modalBody}>
          <Button
            title={language === 'ru' ? '🎲 РАНДОМ (ВСЁ СРАЗУ)' : '🎲 RANDOMIZE ALL'}
            variant="secondary"
            size="sm"
            onPress={handleRandomizeClub}
          />
          <Text allowFontScaling style={styles.sectionLabel}>
            {language === 'ru' ? 'ЭМБЛЕМА' : 'EMBLEM'}
          </Text>
          <View style={styles.iconGrid}>
            {CLUB_ICONS.map((icon) => {
              const active = clubIcon === icon;
              return (
                <Pressable
                  key={icon}
                  onPress={() => setClubIcon(icon)}
                  style={[styles.iconChoice, active && styles.iconChoiceActive]}
                >
                  <Text style={styles.iconChoiceText}>{icon}</Text>
                </Pressable>
              );
            })}
          </View>

          <TextInput
            value={clubName}
            onChangeText={setClubName}
            maxLength={24}
            placeholder={language === 'ru' ? 'Название клуба (3–24)' : 'Club name (3–24)'}
            placeholderTextColor={colors.textMuted}
            style={styles.modalInput}
          />
          <TextInput
            value={clubTag}
            onChangeText={(v) => setClubTag(v.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            maxLength={6}
            autoCapitalize="characters"
            placeholder={language === 'ru' ? 'Тег (2–6, напр. RUSH)' : 'Tag (2–6, e.g. RUSH)'}
            placeholderTextColor={colors.textMuted}
            style={styles.modalInput}
          />
          <TextInput
            value={clubDesc}
            onChangeText={setClubDesc}
            maxLength={120}
            placeholder={language === 'ru' ? 'Описание (необязательно)' : 'Description (optional)'}
            placeholderTextColor={colors.textMuted}
            style={styles.modalInput}
          />

          <Button
            title={language === 'ru' ? 'СОЗДАТЬ' : 'CREATE'}
            loading={creatingClub}
            onPress={() => void handleCreateClub()}
          />
        </View>
      </ModalSheet>

      <ClubChatModal
        visible={chatOpen}
        club={sortedClubs.find((c) => c.is_member) ?? null}
        onClose={() => setChatOpen(false)}
      />
    </Screen>
  );
}

const makeStyles = (c: PaletteColors) => ({
  content: {
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  flex: { flex: 1, minWidth: 0 },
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
    minWidth: 0,
  },
  name: {
    color: c.textPrimary,
    fontSize: 15,
    fontWeight: '800' as const,
    flexShrink: 1,
  },
  handle: {
    color: c.textSecondary,
    fontSize: 12,
    flexShrink: 1,
  },
  pendingTag: {
    color: c.textMuted,
    fontSize: 12,
    fontWeight: '700' as const,
  },
  segment: {
    flexDirection: 'row' as const,
    backgroundColor: c.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: c.surfaceBorder,
    padding: 3,
  },
  segBtn: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: radius.sm,
    alignItems: 'center' as const,
  },
  segActive: {
    backgroundColor: c.neonLime,
  },
  segText: {
    color: c.textSecondary,
    fontSize: 13,
    fontWeight: '800' as const,
    flexShrink: 1,
  },
  segTextActive: {
    color: c.inkOnLime,
  },
  clubCard: {
    gap: spacing.sm,
    padding: spacing.md,
  },
  clubTop: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
  },
  clubEmblem: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: c.surface2,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    flexShrink: 0,
  },
  clubEmblemText: {
    fontSize: 22,
  },
  clubNameRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    minWidth: 0,
  },
  clubRank: {
    color: c.textMuted,
    fontSize: 12,
    fontWeight: '900' as const,
    flexShrink: 0,
  },
  clubTag: {
    color: c.neonLime,
    fontSize: 13,
    fontWeight: '900' as const,
    flexShrink: 0,
  },
  clubName: {
    color: c.textPrimary,
    fontSize: 15,
    fontWeight: '800' as const,
    flexShrink: 1,
    minWidth: 0,
  },
  clubMeta: {
    color: c.textSecondary,
    fontSize: 12,
    fontWeight: '700' as const,
    marginTop: 2,
  },
  clubDesc: {
    color: c.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  modalBody: {
    gap: spacing.sm,
  },
  iconGrid: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: spacing.xs,
  },
  iconChoice: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: c.surface2,
    borderWidth: 1.5,
    borderColor: c.surfaceBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  iconChoiceActive: {
    borderColor: c.neonLime,
    backgroundColor: c.primarySoft,
  },
  iconChoiceText: {
    fontSize: 20,
  },
  modalInput: {
    backgroundColor: c.surface2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    color: c.textPrimary,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    fontSize: 14,
  },
});
