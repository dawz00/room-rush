import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Card, EmptyState, LoadingState, Screen } from '@/components/ui';
import { getNotifications, markNotificationsRead } from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import type { AppNotification } from '@/lib/types';
import { spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

export default function NotificationsScreen() {
  const { t, supabaseReady, refreshNotifications } = useAuth();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!supabaseReady) {
      setLoading(false);
      return;
    }
    try {
      const list = await getNotifications(50);
      setItems(list ?? []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [supabaseReady]);

  useEffect(() => {
    const tId = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(tId);
  }, [load]);

  const handleMarkAll = async () => {
    try {
      await markNotificationsRead();
      setItems((cur) => cur.map((n) => ({ ...n, is_read: true })));
      void refreshNotifications();
    } catch {
      // ignore
    }
  };

  const handleTap = (n: AppNotification) => {
    const p = n.payload ?? {};
    if (typeof p.match_id === 'string') {
      if (n.type === 'invite') {
        router.push({ pathname: '/lobby/[id]', params: { id: p.match_id } });
      } else {
        router.push({ pathname: '/result/[id]', params: { id: p.match_id } });
      }
      return;
    }
    if (typeof p.user_id === 'string') {
      router.push({ pathname: '/player/[id]', params: { id: p.user_id } });
      return;
    }
    if (n.type === 'friend_request') {
      router.push('/(tabs)/friends');
    }
  };

  return (
    <Screen scroll edges={['top', 'bottom', 'left', 'right']} contentStyle={styles.content}>
      <View style={styles.navBar}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
        </Pressable>
        <Text allowFontScaling style={styles.navTitle}>
          {t('notifications.title')}
        </Text>
        <Button title={t('notifications.markAllRead')} size="sm" variant="ghost" onPress={handleMarkAll} />
      </View>

      {loading ? (
        <LoadingState label={t('common.loading')} />
      ) : items.length === 0 ? (
        <EmptyState icon="🔔" title={t('notifications.empty')} />
      ) : (
        items.map((n) => (
          <Pressable key={n.id} onPress={() => handleTap(n)}>
            <Card accentColor={n.is_read ? undefined : colors.electricBlue} style={styles.item}>
              <View style={styles.row}>
                {!n.is_read ? <View style={styles.dot} /> : null}
                <Text allowFontScaling style={styles.itemTitle}>
                  {n.title}
                </Text>
              </View>
              <Text allowFontScaling style={styles.itemBody}>
                {n.body}
              </Text>
            </Card>
          </Pressable>
        ))
      )}
    </Screen>
  );
}

const makeStyles = (c: PaletteColors) => ({
  content: {
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  navBar: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    marginBottom: spacing.xs,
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
  navTitle: {
    color: c.textPrimary,
    fontSize: 16,
    fontWeight: '900' as const,
    letterSpacing: 1,
  },
  item: { gap: 4, padding: spacing.md },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: spacing.xs },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: c.neonLime,
  },
  itemTitle: { color: c.textPrimary, fontSize: 15, fontWeight: '800' as const },
  itemBody: { color: c.textSecondary, fontSize: 13 },
});
