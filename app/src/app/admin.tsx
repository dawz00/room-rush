import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Button, Card, EmptyState, LoadingState, Screen, useToast } from '@/components/ui';
import {
  adminBanUser,
  adminListItems,
  adminListReports,
  adminListUsers,
  adminMetrics,
  adminResolveReport,
  adminSetItemActive,
  adminVerificationFailures,
  getFriendlyError,
} from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import type {
  AdminItem,
  AdminMetrics,
  AdminReport,
  AdminUser,
  AdminVerificationFailure,
} from '@/lib/types';
import { radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

type AdminTab = 'items' | 'reports' | 'failures' | 'users' | 'metrics';

export default function AdminScreen() {
  const { isAdmin, language, t } = useAuth();
  const { showToast } = useToast();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);

  const [tab, setTab] = useState<AdminTab>('metrics');
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<AdminItem[]>([]);
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [failures, setFailures] = useState<AdminVerificationFailure[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);
  const [userSearch, setUserSearch] = useState('');

  const loadTab = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      switch (tab) {
        case 'items':
          setItems((await adminListItems()) ?? []);
          break;
        case 'reports':
          setReports((await adminListReports('open')) ?? []);
          break;
        case 'failures':
          setFailures((await adminVerificationFailures(50)) ?? []);
          break;
        case 'users':
          setUsers((await adminListUsers(userSearch, 0)) ?? []);
          break;
        case 'metrics':
          setMetrics(await adminMetrics());
          break;
      }
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, tab, userSearch, language, showToast]);

  useEffect(() => {
    const tId = setTimeout(() => {
      void loadTab();
    }, 0);
    return () => clearTimeout(tId);
  }, [loadTab]);

  if (!isAdmin) {
    return (
      <Screen edges={['top', 'bottom', 'left', 'right']}>
        <EmptyState
          icon="🛡️"
          title={t('admin.notAuthorized')}
          actionTitle={t('common.back')}
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  return (
    <Screen scroll edges={['top', 'bottom', 'left', 'right']} contentStyle={styles.content}>
      <View style={styles.navBar}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
        </Pressable>
        <Text allowFontScaling style={styles.navTitle}>
          {t('admin.title')}
        </Text>
        <View style={styles.spacer} />
      </View>

      <View style={styles.tabs}>
        {(['metrics', 'items', 'reports', 'failures', 'users'] as AdminTab[]).map((k) => (
          <Pressable
            key={k}
            onPress={() => setTab(k)}
            style={[styles.tabBtn, tab === k && styles.tabActive]}
          >
            <Text allowFontScaling style={[styles.tabText, tab === k && styles.tabTextActive]}>
              {t(`admin.tabs.${k}`)}
            </Text>
          </Pressable>
        ))}
      </View>

      {loading ? (
        <LoadingState label={t('common.loading')} />
      ) : null}

      {!loading && tab === 'metrics' && metrics ? (
        <View style={styles.grid}>
          {Object.entries(metrics).map(([k, v]) => (
            <Card key={k} style={styles.metricBox}>
              <Text allowFontScaling style={styles.metricVal}>{String(v ?? '—')}</Text>
              <Text allowFontScaling style={styles.metricKey}>{k}</Text>
            </Card>
          ))}
        </View>
      ) : null}

      {!loading && tab === 'items'
        ? items.map((it) => {
            const active = it.active ?? it.is_active ?? true;
            return (
              <Card key={it.id} style={styles.rowCard}>
                <Text style={styles.emoji}>{it.icon}</Text>
                <View style={styles.flex}>
                  <Text allowFontScaling style={styles.rowTitle}>{it.name_en}</Text>
                  <Text allowFontScaling style={styles.rowSub}>
                    {it.name_ru} · {it.category} · {it.difficulty}
                  </Text>
                </View>
                <Button
                  title={active ? t('admin.active') : t('admin.inactive')}
                  size="sm"
                  variant={active ? 'secondary' : 'danger'}
                  onPress={() => {
                    void adminSetItemActive(it.id, !active).then(() => loadTab());
                  }}
                />
              </Card>
            );
          })
        : null}

      {!loading && tab === 'reports'
        ? reports.map((r) => (
            <Card key={r.id} style={styles.colCard}>
              <Text allowFontScaling style={styles.rowTitle}>{r.reason}</Text>
              {r.details ? (
                <Text allowFontScaling style={styles.rowSub}>{r.details}</Text>
              ) : null}
              <View style={styles.btnRow}>
                <Button
                  title={t('admin.resolve')}
                  size="sm"
                  onPress={() => void adminResolveReport(r.id, 'resolved').then(() => loadTab())}
                  style={styles.flex}
                />
                <Button
                  title={t('admin.dismiss')}
                  size="sm"
                  variant="secondary"
                  onPress={() => void adminResolveReport(r.id, 'dismissed').then(() => loadTab())}
                  style={styles.flex}
                />
              </View>
            </Card>
          ))
        : null}

      {!loading && tab === 'failures'
        ? failures.map((f) => (
            <Card key={f.id} style={styles.colCard}>
              <Text allowFontScaling style={styles.rowTitle}>{f.reason_code}</Text>
              <Text allowFontScaling style={styles.rowSub}>
                {f.item_name ?? '—'} · detected: {f.detected_object ?? '—'} · {f.provider ?? '—'}
              </Text>
            </Card>
          ))
        : null}

      {tab === 'users' ? (
        <TextInput
          value={userSearch}
          onChangeText={setUserSearch}
          placeholder={t('leaderboard.searchPlaceholder')}
          placeholderTextColor={colors.textMuted}
          style={styles.search}
        />
      ) : null}

      {!loading && tab === 'users'
        ? users.map((u) => {
            const banned = Boolean(u.is_banned ?? u.banned);
            return (
              <Card key={u.id} style={styles.rowCard}>
                <View style={styles.flex}>
                  <Text allowFontScaling style={styles.rowTitle}>@{u.username}</Text>
                  <Text allowFontScaling style={styles.rowSub}>
                    {u.display_name} · {u.rating}
                  </Text>
                </View>
                <Button
                  title={banned ? t('admin.unban') : t('admin.ban')}
                  size="sm"
                  variant={banned ? 'secondary' : 'danger'}
                  onPress={() => void adminBanUser(u.id, !banned).then(() => loadTab())}
                />
              </Card>
            );
          })
        : null}
    </Screen>
  );
}

const makeStyles = (c: PaletteColors) => ({
  content: { paddingVertical: spacing.sm, gap: spacing.sm },
  flex: { flex: 1 },
  navBar: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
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
  navTitle: { color: c.textPrimary, fontSize: 16, fontWeight: '900' as const, letterSpacing: 1 },
  spacer: { width: 40 },
  tabs: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: spacing.xs },
  tabBtn: {
    backgroundColor: c.surface,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  tabActive: { backgroundColor: c.neonLime, borderColor: c.neonLime },
  tabText: { color: c.textSecondary, fontSize: 12, fontWeight: '800' as const },
  tabTextActive: { color: c.inkOnLime },
  grid: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: spacing.sm },
  metricBox: { width: '48%' as const, alignItems: 'center' as const, gap: 4 },
  metricVal: { color: c.neonLime, fontSize: 22, fontWeight: '900' as const },
  metricKey: { color: c.textSecondary, fontSize: 11, fontWeight: '700' as const, textAlign: 'center' as const },
  rowCard: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: spacing.sm, padding: spacing.md },
  colCard: { gap: spacing.xs, padding: spacing.md },
  btnRow: { flexDirection: 'row' as const, gap: spacing.sm, marginTop: spacing.xs },
  emoji: { fontSize: 24 },
  rowTitle: { color: c.textPrimary, fontSize: 14, fontWeight: '800' as const },
  rowSub: { color: c.textSecondary, fontSize: 12 },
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
});
