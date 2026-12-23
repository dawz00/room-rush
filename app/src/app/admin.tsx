import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { ThemePickerModal } from '@/components/ThemePickerModal';
import {
  AdminBadge,
  ALL_CATEGORIES,
  Button,
  Card,
  CategoryArtwork,
  EmptyState,
  LoadingState,
  Screen,
  useToast,
} from '@/components/ui';
import { APP_VERSION, MODE_LIST } from '@/config/app';
import {
  adminBanUser,
  adminCreateSandboxMatch,
  adminGrantCoins,
  adminListConfig,
  adminListItems,
  adminListReports,
  adminListUsers,
  adminMetrics,
  adminResolveReport,
  adminSetItemActive,
  adminSetRating,
  adminUpdateConfig,
  adminVerificationFailures,
  getFriendlyError,
} from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import type {
  AdminConfigItem,
  AdminItem,
  AdminMetrics,
  AdminReport,
  AdminUser,
  AdminVerificationFailure,
  Category,
  Mode,
} from '@/lib/types';
import { radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

type AdminTab = 'sandbox' | 'config' | 'metrics' | 'items' | 'reports' | 'failures' | 'users';

const TAB_ORDER: AdminTab[] = ['sandbox', 'config', 'metrics', 'items', 'reports', 'failures', 'users'];

export default function AdminScreen() {
  const {
    isAdmin,
    language,
    adminModeEnabled,
    setAdminModeEnabled,
    t,
  } = useAuth();
  const { showToast } = useToast();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);

  const [tab, setTab] = useState<AdminTab>('sandbox');
  const [loading, setLoading] = useState(false);

  // Sandbox state
  const [sandboxMode, setSandboxMode] = useState<Mode>('1v1');
  const [sandboxCats, setSandboxCats] = useState<Category[]>(() => [...ALL_CATEGORIES]);
  const [startingSandbox, setStartingSandbox] = useState(false);
  const [themePickerOpen, setThemePickerOpen] = useState(false);

  // Live config state
  const [configs, setConfigs] = useState<AdminConfigItem[]>([]);
  const [draftConfig, setDraftConfig] = useState<Record<string, string>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);

  // Existing admin tabs state
  const [items, setItems] = useState<AdminItem[]>([]);
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [failures, setFailures] = useState<AdminVerificationFailure[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);
  const [userSearch, setUserSearch] = useState('');

  const loadTab = useCallback(async () => {
    if (!isAdmin || tab === 'sandbox') return;
    setLoading(true);
    try {
      switch (tab) {
        case 'config': {
          const list = (await adminListConfig()) ?? [];
          setConfigs(list);
          const drafts: Record<string, string> = {};
          for (const item of list) {
            drafts[item.key] = String(item.value ?? '');
          }
          setDraftConfig(drafts);
          break;
        }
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
    if (tab === 'sandbox') return;
    const tId = setTimeout(() => {
      void loadTab();
    }, 0);
    return () => clearTimeout(tId);
  }, [loadTab, tab]);

  const toggleSandboxCat = (cat: Category) => {
    setSandboxCats((prev) => {
      if (prev.includes(cat)) {
        if (prev.length <= 1) return prev;
        return prev.filter((c) => c !== cat);
      }
      return [...prev, cat];
    });
  };

  const handleStartSandbox = async () => {
    setStartingSandbox(true);
    try {
      const catsArg =
        sandboxCats.length > 0 && sandboxCats.length < ALL_CATEGORIES.length
          ? sandboxCats
          : undefined;
      const res = await adminCreateSandboxMatch(sandboxMode, catsArg);
      router.push({ pathname: '/match/[id]', params: { id: res.match_id } });
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setStartingSandbox(false);
    }
  };

  const handleSaveConfig = async (key: string) => {
    const raw = (draftConfig[key] ?? '').trim();
    const num = Number(raw);
    if (!Number.isFinite(num)) {
      showToast(t('common.error'), 'error');
      return;
    }
    setSavingKey(key);
    try {
      await adminUpdateConfig(key, num);
      showToast(t('admin.configSaved'), 'success');
      await loadTab();
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setSavingKey(null);
    }
  };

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
        <View style={styles.navTitleWrap}>
          <Text allowFontScaling style={styles.navTitle}>
            {t('admin.title')}
          </Text>
          <AdminBadge compact />
          <View style={styles.versionBadge}>
            <Text allowFontScaling={false} style={styles.versionBadgeText}>
              v{APP_VERSION}
            </Text>
          </View>
        </View>
        <View style={styles.spacer} />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabsScroll}
      >
        {TAB_ORDER.map((k) => (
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
      </ScrollView>

      {/* TAB 1: SANDBOX (DEFAULT) */}
      {tab === 'sandbox' ? (
        <>
          <Card accentColor={colors.neonLime} style={styles.sandboxCard}>
            <Text allowFontScaling style={styles.sectionLabel}>
              {t('admin.sandboxTitle')}
            </Text>
            <Text allowFontScaling style={styles.sandboxDesc}>
              {t('admin.sandboxDesc')}
            </Text>

            <Text allowFontScaling style={styles.subLabel}>
              {t('admin.sandboxMode')}
            </Text>
            <View style={styles.modeGrid}>
              {MODE_LIST.map((m) => {
                const active = sandboxMode === m.id;
                return (
                  <Pressable
                    key={m.id}
                    onPress={() => setSandboxMode(m.id)}
                    style={[styles.modePill, active && styles.modePillActive]}
                  >
                    <Text allowFontScaling={false} style={styles.modeIcon}>
                      {m.icon}
                    </Text>
                    <Text
                      allowFontScaling={false}
                      style={[styles.modeText, active && styles.modeTextActive]}
                    >
                      {t(m.labelKey)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.catHeader}>
              <Text allowFontScaling style={styles.subLabel}>
                {t('admin.sandboxCategories')}
              </Text>
              <Pressable
                onPress={() => setSandboxCats([...ALL_CATEGORIES])}
                style={styles.resetChip}
              >
                <Text allowFontScaling style={styles.resetChipText}>
                  {t('lobby.categoriesReset')}
                </Text>
              </Pressable>
            </View>
            <View style={styles.catWrap}>
              {ALL_CATEGORIES.map((cat) => {
                const active = sandboxCats.includes(cat);
                return (
                  <Pressable
                    key={cat}
                    onPress={() => toggleSandboxCat(cat)}
                    style={[styles.catChip, active && styles.catChipActive]}
                  >
                    <CategoryArtwork category={cat} size={14} showFrame={false} />
                    <Text
                      allowFontScaling
                      style={[styles.catChipText, active && styles.catChipTextActive]}
                    >
                      {t(`categories.${cat}`)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Button
              title={t('admin.sandboxStart')}
              size="xl"
              loading={startingSandbox}
              leftIcon={<Ionicons name="flask" size={22} color={colors.inkOnLime} />}
              onPress={() => void handleStartSandbox()}
              style={styles.sandboxBtn}
            />
          </Card>

          <Card style={styles.colCard}>
            <Text allowFontScaling style={styles.sectionLabel}>
              {t('admin.quickLinks')}
            </Text>
            <View style={styles.quickRow}>
              <Button
                title={t('admin.openDaily')}
                variant="blue"
                size="md"
                leftIcon={<Ionicons name="flame" size={18} color={colors.pureWhite} />}
                onPress={() => router.push('/daily')}
                style={styles.flex}
              />
              <Button
                title={t('admin.openTheme')}
                variant="secondary"
                size="md"
                leftIcon={<Ionicons name="color-palette-outline" size={18} color={colors.neonLime} />}
                onPress={() => setThemePickerOpen(true)}
                style={styles.flex}
              />
            </View>
          </Card>

          <Card style={styles.colCard}>
            <Text allowFontScaling style={styles.sectionLabel}>
              {language === 'ru' ? 'БЫСТРЫЕ ПЕРЕКЛЮЧАТЕЛИ' : 'QUICK UI TOGGLES'}
            </Text>
            <View style={styles.toggleRow}>
              <Text allowFontScaling style={styles.rowTitle}>
                {language === 'ru' ? 'Показывать значок админа' : 'Show Admin Badge'}
              </Text>
              <Switch
                value={adminModeEnabled}
                onValueChange={(v) => void setAdminModeEnabled(v)}
                trackColor={{ false: colors.surface2, true: colors.neonLime }}
                thumbColor={colors.white}
              />
            </View>
            <Text allowFontScaling style={styles.rowSub}>
              v{APP_VERSION} · Tags: v1.1.0-stable, v1.4.1, v1.5.0
            </Text>
          </Card>
        </>
      ) : null}

      {loading ? <LoadingState label={t('common.loading')} /> : null}

      {/* TAB 2: LIVE GAME CONFIG */}
      {!loading && tab === 'config' ? (
        <View style={styles.configList}>
          <Card style={styles.colCard}>
            <Text allowFontScaling style={styles.sectionLabel}>
              {t('admin.configTitle')}
            </Text>
            <Text allowFontScaling style={styles.sandboxDesc}>
              {t('admin.configDesc')}
            </Text>
          </Card>
          {configs.map((cfg) => (
            <Card key={cfg.key} style={styles.configCard}>
              <View style={styles.flex}>
                <Text allowFontScaling style={styles.rowTitle}>
                  {cfg.key}
                </Text>
                {cfg.description ? (
                  <Text allowFontScaling style={styles.rowSub}>
                    {cfg.description}
                  </Text>
                ) : null}
              </View>
              <TextInput
                value={draftConfig[cfg.key] ?? ''}
                onChangeText={(v) =>
                  setDraftConfig((prev) => ({ ...prev, [cfg.key]: v }))
                }
                keyboardType="decimal-pad"
                style={styles.configInput}
                placeholderTextColor={colors.textMuted}
              />
              <Button
                title={t('common.save')}
                size="sm"
                loading={savingKey === cfg.key}
                onPress={() => void handleSaveConfig(cfg.key)}
              />
            </Card>
          ))}
        </View>
      ) : null}

      {/* TAB 3: METRICS */}
      {!loading && tab === 'metrics' && metrics ? (
        <View style={styles.grid}>
          {Object.entries(metrics).map(([k, v]) => (
            <Card key={k} style={styles.metricBox}>
              <Text allowFontScaling style={styles.metricVal}>
                {String(v ?? '—')}
              </Text>
              <Text allowFontScaling style={styles.metricKey}>
                {k}
              </Text>
            </Card>
          ))}
        </View>
      ) : null}

      {/* TAB 4: ITEMS */}
      {!loading && tab === 'items'
        ? items.map((it) => {
            const active = it.active ?? it.is_active ?? true;
            return (
              <Card key={it.id} style={styles.rowCard}>
                <Text style={styles.emoji}>{it.icon}</Text>
                <View style={styles.flex}>
                  <Text allowFontScaling style={styles.rowTitle}>
                    {it.name_en}
                  </Text>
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

      {/* TAB 5: REPORTS */}
      {!loading && tab === 'reports'
        ? reports.map((r) => (
            <Card key={r.id} style={styles.colCard}>
              <Text allowFontScaling style={styles.rowTitle}>
                {r.reason}
              </Text>
              {r.details ? (
                <Text allowFontScaling style={styles.rowSub}>
                  {r.details}
                </Text>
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

      {/* TAB 6: AI FAILURES */}
      {!loading && tab === 'failures'
        ? failures.map((f) => (
            <Card key={f.id} style={styles.colCard}>
              <Text allowFontScaling style={styles.rowTitle}>
                {f.reason_code}
              </Text>
              <Text allowFontScaling style={styles.rowSub}>
                {f.item_name ?? '—'} · detected: {f.detected_object ?? '—'} · {f.provider ?? '—'}
              </Text>
            </Card>
          ))
        : null}

      {/* TAB 7: USERS */}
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
              <Card
                key={u.id}
                accentColor={banned ? colors.error : undefined}
                style={styles.colCard}
              >
                <Pressable
                  onPress={() => router.push({ pathname: '/player/[id]', params: { id: u.id } })}
                  style={styles.rowCard}
                >
                  <View style={styles.flex}>
                    <Text allowFontScaling style={styles.rowTitle}>
                      @{u.username} {banned ? '🚫' : ''}
                    </Text>
                    <Text allowFontScaling style={styles.rowSub}>
                      {u.display_name} · 🏆 {u.rating} MMR · 🪙 {u.coins ?? 0} · W{u.wins ?? 0}/L{u.losses ?? 0}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                </Pressable>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: 4 }}>
                  <Button
                    title="+500 🪙"
                    size="sm"
                    variant="secondary"
                    onPress={() =>
                      void adminGrantCoins(u.id, 500)
                        .then((r) => {
                          showToast(`@${u.username}: ${r.coins} 🪙`, 'success');
                          return loadTab();
                        })
                        .catch((err) => showToast(getFriendlyError(err, language), 'error'))
                    }
                  />
                  <Button
                    title="+100 MMR"
                    size="sm"
                    variant="blue"
                    onPress={() =>
                      void adminSetRating(u.id, (u.rating ?? 1000) + 100)
                        .then((r) => {
                          showToast(`@${u.username}: ${r.rating} MMR`, 'success');
                          return loadTab();
                        })
                        .catch((err) => showToast(getFriendlyError(err, language), 'error'))
                    }
                  />
                  <Button
                    title={banned ? t('admin.unban') : t('admin.ban')}
                    size="sm"
                    variant={banned ? 'secondary' : 'danger'}
                    onPress={() =>
                      void adminBanUser(u.id, !banned)
                        .then(() => loadTab())
                        .catch((err) => showToast(getFriendlyError(err, language), 'error'))
                    }
                  />
                </View>
              </Card>
            );
          })
        : null}

      <ThemePickerModal
        visible={themePickerOpen}
        onClose={() => setThemePickerOpen(false)}
      />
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
  navTitleWrap: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    flexWrap: 'wrap' as const,
    gap: spacing.xs,
    flex: 1,
    minWidth: 0,
  },
  navTitle: { color: c.textPrimary, fontSize: 16, fontWeight: '900' as const, letterSpacing: 1 },
  versionBadge: {
    backgroundColor: c.surface2,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  versionBadgeText: {
    color: c.textMuted,
    fontSize: 10,
    fontWeight: '800' as const,
  },
  spacer: { width: 40 },
  tabsScroll: {
    flexDirection: 'row' as const,
    gap: spacing.xs,
    paddingVertical: 2,
  },
  tabBtn: {
    backgroundColor: c.surface,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  tabActive: { backgroundColor: c.neonLime, borderColor: c.neonLime },
  tabText: { color: c.textSecondary, fontSize: 12, fontWeight: '800' as const },
  tabTextActive: { color: c.inkOnLime },
  sectionLabel: {
    color: c.neonLime,
    fontSize: 12,
    fontWeight: '900' as const,
    letterSpacing: 1,
  },
  subLabel: {
    color: c.textSecondary,
    fontSize: 11,
    fontWeight: '900' as const,
    letterSpacing: 0.8,
    marginTop: spacing.xs,
  },
  sandboxCard: {
    gap: spacing.sm,
    padding: spacing.lg,
  },
  sandboxDesc: {
    color: c.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  modeGrid: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: spacing.xs,
  },
  modePill: {
    width: '48.5%' as const,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 6,
    paddingVertical: 11,
    borderRadius: radius.md,
    backgroundColor: c.surface2,
    borderWidth: 1.5,
    borderColor: c.surfaceBorder,
  },
  modePillActive: {
    borderColor: c.neonLime,
    backgroundColor: c.primarySoft,
  },
  modeIcon: { fontSize: 16 },
  modeText: { color: c.textSecondary, fontSize: 13, fontWeight: '900' as const },
  modeTextActive: { color: c.neonLime },
  catHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    marginTop: spacing.xs,
  },
  resetChip: {
    backgroundColor: c.surface2,
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
  },
  resetChipText: {
    color: c.neonLime,
    fontSize: 11,
    fontWeight: '800' as const,
  },
  catWrap: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: spacing.xs,
  },
  catChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    backgroundColor: c.surface2,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    paddingHorizontal: 10,
    paddingVertical: 5,
    opacity: 0.55,
  },
  catChipActive: {
    opacity: 1,
    borderColor: c.neonLime,
    backgroundColor: c.primarySoft,
  },
  catChipText: {
    color: c.textSecondary,
    fontSize: 11,
    fontWeight: '700' as const,
  },
  catChipTextActive: {
    color: c.textPrimary,
    fontWeight: '800' as const,
  },
  sandboxBtn: {
    marginTop: spacing.sm,
  },
  quickRow: {
    flexDirection: 'row' as const,
    gap: spacing.sm,
  },
  configList: {
    gap: spacing.sm,
  },
  configCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    padding: spacing.md,
  },
  configInput: {
    width: 78,
    backgroundColor: c.surface2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    color: c.textPrimary,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    fontWeight: '800' as const,
    textAlign: 'center' as const,
  },
  grid: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: spacing.sm },
  metricBox: { width: '48%' as const, alignItems: 'center' as const, gap: 4 },
  metricVal: { color: c.neonLime, fontSize: 22, fontWeight: '900' as const },
  metricKey: { color: c.textSecondary, fontSize: 11, fontWeight: '700' as const, textAlign: 'center' as const },
  rowCard: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: spacing.sm, padding: spacing.md },
  colCard: { gap: spacing.xs, padding: spacing.md },
  toggleRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: spacing.sm,
    paddingVertical: 2,
  },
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
