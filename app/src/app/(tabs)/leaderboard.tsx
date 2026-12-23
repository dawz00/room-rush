import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AdminBadge, Avatar, EmptyState, RankBadge, Screen } from '@/components/ui';
import { getLeaderboard, getMyRank } from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import type { LeaderRow } from '@/lib/types';
import { radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

type Scope = 'global' | 'friends' | 'weekly';
const PAGE_SIZE = 50;

export default function LeaderboardScreen() {
  const { t, supabaseReady } = useAuth();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const [scope, setScope] = useState<Scope>('global');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<LeaderRow[]>([]);
  const [myRank, setMyRank] = useState<LeaderRow | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);

  const loadPage = useCallback(
    async (offset: number, replace: boolean) => {
      if (!supabaseReady) return;
      if (replace) setLoading(true);
      else setLoadingMore(true);
      try {
        const list = await getLeaderboard(scope, offset, PAGE_SIZE, search);
        const safe = list ?? [];
        setRows((prev) => (replace ? safe : [...prev, ...safe]));
        setHasMore(safe.length >= PAGE_SIZE);
      } catch {
        if (replace) setRows([]);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [scope, search, supabaseReady]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadPage(0, true);
    }, search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [loadPage, search]);

  useEffect(() => {
    if (!supabaseReady) return;
    getMyRank(scope)
      .then((r) => setMyRank(r))
      .catch(() => setMyRank(null));
  }, [scope, supabaseReady]);

  const renderRow = ({ item }: { item: LeaderRow }) => (
    <Pressable
      onPress={() => router.push({ pathname: '/player/[id]', params: { id: item.user_id } })}
      style={[styles.row, item.is_me && styles.rowMe]}
    >
      <Text
        allowFontScaling
        style={[
          styles.rank,
          item.rank === 1 && { color: '#FFC83D' },
          item.rank === 2 && { color: '#C0C7D1' },
          item.rank === 3 && { color: '#CD7F32' },
        ]}
      >
        #{item.rank}
      </Text>
      <Avatar avatarKey={item.avatar} size={38} />
      <View style={styles.meta}>
        <View style={styles.nameRow}>
          <Text allowFontScaling numberOfLines={1} style={styles.name}>
            {item.display_name || item.username}
          </Text>
          {item.is_admin ? <AdminBadge compact /> : null}
        </View>
        <Text allowFontScaling numberOfLines={1} style={styles.handle}>
          @{item.username} · {t('leaderboard.winsShort', { count: item.wins })}
        </Text>
      </View>
      <View style={styles.scoreCol}>
        <Text allowFontScaling style={styles.rating}>
          {scope === 'weekly' && item.weekly_points !== undefined
            ? item.weekly_points
            : item.rating}
        </Text>
        <RankBadge tier={item.rank_tier} size="sm" showLabel={false} />
      </View>
    </Pressable>
  );

  return (
    <Screen padded={false}>
      <View style={styles.header}>
        <Text allowFontScaling style={styles.title}>
          {t('leaderboard.title')}
        </Text>
        <View style={styles.segment}>
          {(['global', 'friends', 'weekly'] as Scope[]).map((s) => {
            const active = s === scope;
            return (
              <Pressable
                key={s}
                onPress={() => setScope(s)}
                style={[styles.segBtn, active && styles.segActive]}
              >
                <Text allowFontScaling style={[styles.segText, active && styles.segTextActive]}>
                  {t(`leaderboard.${s}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={t('leaderboard.searchPlaceholder')}
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          style={styles.search}
        />
      </View>

      <FlatList
        data={rows}
        keyExtractor={(item) => `${item.user_id}-${item.rank}`}
        renderItem={renderRow}
        contentContainerStyle={styles.listContent}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (!loading && !loadingMore && hasMore && rows.length > 0) {
            void loadPage(rows.length, false);
          }
        }}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={colors.neonLime} style={styles.loader} />
          ) : (
            <EmptyState
              icon="🏆"
              title={supabaseReady ? t('leaderboard.empty') : t('common.connectSupabase')}
            />
          )
        }
        ListFooterComponent={
          loadingMore ? <ActivityIndicator color={colors.neonLime} style={styles.loader} /> : undefined
        }
      />

      {myRank ? (
        <View style={styles.stickyWrap}>
          <Text allowFontScaling style={styles.stickyLabel}>
            {t('leaderboard.yourPosition')}
          </Text>
          {renderRow({ item: myRank })}
        </View>
      ) : null}
    </Screen>
  );
}

const makeStyles = (c: PaletteColors) => ({
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    gap: spacing.sm,
  },
  title: {
    color: c.textPrimary,
    fontSize: 26,
    fontWeight: '900' as const,
    letterSpacing: 0.6,
  },
  segment: {
    flexDirection: 'row' as const,
    backgroundColor: c.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    padding: 3,
  },
  segBtn: {
    flex: 1,
    paddingVertical: 8,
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
  },
  segTextActive: {
    color: c.inkOnLime,
  },
  search: {
    backgroundColor: c.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    color: c.textPrimary,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: 14,
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: 110,
    gap: spacing.xs,
  },
  row: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    backgroundColor: c.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
  },
  rowMe: {
    borderColor: c.neonLime,
    backgroundColor: c.primarySoft,
  },
  rank: {
    width: 38,
    color: c.textSecondary,
    fontSize: 14,
    fontWeight: '900' as const,
  },
  meta: {
    flex: 1,
    gap: 1,
  },
  nameRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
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
  },
  scoreCol: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
  },
  rating: {
    color: c.neonLime,
    fontSize: 16,
    fontWeight: '900' as const,
  },
  loader: {
    marginVertical: spacing.lg,
  },
  stickyWrap: {
    borderTopWidth: 1,
    borderTopColor: c.surfaceBorder,
    backgroundColor: c.bg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: 4,
  },
  stickyLabel: {
    color: c.neonLime,
    fontSize: 10,
    fontWeight: '900' as const,
    letterSpacing: 1,
  },
});
