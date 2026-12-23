import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { HowToPlayModal } from '@/components/HowToPlayModal';
import { InstallGuideModal } from '@/components/InstallAppBanner';
import { ThemePickerModal } from '@/components/ThemePickerModal';
import { Avatar, Button, Card, Screen, useToast } from '@/components/ui';
import { APP_VERSION, SUPPORT_EMAIL } from '@/config/app';
import {
  deleteAccount,
  getBlockedUsers,
  getFriendlyError,
  unblockUser,
  updateProfile,
} from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import { setHapticsEnabled, setSoundEnabled } from '@/lib/feedback';
import type { BlockedUser, Language, ProfileSettings } from '@/lib/types';
import { radius, spacing, THEME_LIST, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

export default function SettingsScreen() {
  const {
    profile,
    language,
    isAdmin,
    adminModeEnabled,
    setAdminModeEnabled,
    supabaseReady,
    t,
    setLanguageLocal,
    refreshProfile,
    signOut,
  } = useAuth();
  const { showToast } = useToast();
  const { colors, themeId, colorMode } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const [themePickerOpen, setThemePickerOpen] = useState(false);
  const [howToPlayOpen, setHowToPlayOpen] = useState(false);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);

  const [username, setUsername] = useState(profile?.username ?? '');
  const [settings, setSettings] = useState<ProfileSettings>({
    sound: profile?.settings?.sound ?? true,
    haptics: profile?.settings?.haptics ?? true,
    private_profile: profile?.settings?.private_profile ?? false,
    notif_friend: profile?.settings?.notif_friend ?? true,
    notif_invite: profile?.settings?.notif_invite ?? true,
    notif_match: profile?.settings?.notif_match ?? true,
    notif_achievement: profile?.settings?.notif_achievement ?? true,
  });
  const [blocked, setBlocked] = useState<BlockedUser[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!supabaseReady) return;
    getBlockedUsers()
      .then((list) => setBlocked(list ?? []))
      .catch(() => {});
  }, [supabaseReady]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateProfile({
        username:
          username.trim().toLowerCase() !== profile?.username
            ? username.trim().toLowerCase()
            : undefined,
        language,
        settings,
      });
      setHapticsEnabled(settings.haptics !== false);
      setSoundEnabled(settings.sound !== false);
      await refreshProfile();
      showToast(t('settings.saved'), 'success');
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleSetting = (key: keyof ProfileSettings, val: boolean) => {
    const next = { ...settings, [key]: val };
    setSettings(next);
    if (key === 'haptics') setHapticsEnabled(val);
    if (key === 'sound') setSoundEnabled(val);
    if (supabaseReady) {
      void updateProfile({ settings: next }).catch(() => {});
    }
  };

  const handleLanguage = async (lang: Language) => {
    await setLanguageLocal(lang);
    if (supabaseReady) {
      void updateProfile({ language: lang }).catch(() => {});
    }
  };

  const handleUnblock = async (userId: string) => {
    try {
      await unblockUser(userId);
      setBlocked((cur) => cur.filter((b) => b.id !== userId));
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    }
  };

  const handleSignOut = async () => {
    await signOut();
    router.replace('/auth');
  };

  const handleDeleteAccount = () => {
    Alert.alert(t('settings.deleteConfirm1Title'), t('settings.deleteConfirm1Body'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.yes'),
        style: 'destructive',
        onPress: () => {
          Alert.alert(t('settings.deleteConfirm2Title'), t('settings.deleteConfirm2Body'), [
            { text: t('common.cancel'), style: 'cancel' },
            {
              text: t('settings.deleteConfirmBtn'),
              style: 'destructive',
              onPress: () => {
                void deleteAccount()
                  .then(async () => {
                    await signOut();
                    router.replace('/onboarding');
                  })
                  .catch((err) => showToast(getFriendlyError(err, language), 'error'));
              },
            },
          ]);
        },
      },
    ]);
  };

  return (
    <Screen scroll edges={['top', 'bottom', 'left', 'right']} contentStyle={styles.content}>
      <View style={styles.navBar}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={colors.white} />
        </Pressable>
        <Text allowFontScaling style={styles.navTitle}>
          {t('settings.title')}
        </Text>
        <View style={styles.spacer} />
      </View>

      <Card style={styles.card}>
        <Text allowFontScaling style={styles.sectionLabel}>
          {t('settings.profileSection')}
        </Text>
        <Text allowFontScaling style={styles.label}>{t('settings.username')}</Text>
        <TextInput
          value={username}
          onChangeText={(v) => setUsername(v.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
          autoCapitalize="none"
          style={styles.input}
          placeholderTextColor={colors.textMuted}
        />
        <Text allowFontScaling style={styles.hint}>{t('settings.usernameCooldown')}</Text>
        <Pressable
          onPress={() => router.push('/(tabs)/profile')}
          style={styles.styleNoteRow}
        >
          <Ionicons name="sparkles-outline" size={14} color={colors.neonLime} />
          <Text allowFontScaling style={styles.styleNoteText}>
            {language === 'ru'
              ? 'Аватар и стиль: Профиль → Изменить или Магазин'
              : 'Avatar & style: Profile → Customize or Shop'}
          </Text>
        </Pressable>
        <Button title={t('common.save')} loading={saving} onPress={handleSave} style={styles.saveBtn} />
      </Card>

      <Card style={styles.card}>
        <Text allowFontScaling style={styles.sectionLabel}>
          {language === 'ru' ? 'ОФОРМЛЕНИЕ' : 'APPEARANCE'}
        </Text>
        <Pressable
          onPress={() => setThemePickerOpen(true)}
          style={styles.appearanceRow}
        >
          <View style={styles.appearanceLeft}>
            <View style={[styles.appearanceSwatch, { backgroundColor: colors.neonLime }]} />
            <Text allowFontScaling style={styles.appearanceTitle}>
              {(() => {
                const active = THEME_LIST.find((tm) => tm.id === themeId) ?? THEME_LIST[0];
                return language === 'ru' ? active.nameRu : active.nameEn;
              })()}
            </Text>
          </View>
          <View style={styles.appearanceChip}>
            <Ionicons
              name={colorMode === 'dark' ? 'moon' : 'sunny'}
              size={14}
              color={colors.neonLime}
            />
            <Text allowFontScaling style={styles.appearanceChipText}>
              {colorMode === 'dark'
                ? language === 'ru'
                  ? 'Тёмная'
                  : 'Dark'
                : language === 'ru'
                  ? 'Светлая'
                  : 'Light'}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </View>
        </Pressable>
      </Card>

      {Platform.OS === 'web' ? (
        <Card accentColor={colors.electricBlue} style={styles.card}>
          <View style={styles.pwaHeader}>
            <Ionicons name="phone-portrait-outline" size={18} color={colors.electricBlue} />
            <Text allowFontScaling style={[styles.sectionLabel, { color: colors.electricBlue }]}>
              {t('settings.pwaSection')}
            </Text>
          </View>
          <Text allowFontScaling style={styles.pwaTitle}>
            {t('settings.pwaTitle')}
          </Text>
          <Text allowFontScaling style={styles.hint}>
            {t('settings.pwaBody')}
          </Text>
          <Text allowFontScaling style={styles.pwaHint}>
            {t('settings.pwaIosHint')}
          </Text>
        </Card>
      ) : null}

      <Card style={styles.card}>
        <Text allowFontScaling style={styles.sectionLabel}>
          {t('settings.language')}
        </Text>
        <View style={styles.langRow}>
          {(['en', 'ru'] as Language[]).map((l) => (
            <Pressable
              key={l}
              onPress={() => void handleLanguage(l)}
              style={[styles.langBtn, language === l && styles.langActive]}
            >
              <Text allowFontScaling style={styles.langText}>
                {l === 'en' ? '🇬🇧 English' : '🇷🇺 Русский'}
              </Text>
            </Pressable>
          ))}
        </View>
      </Card>

      <Card style={styles.card}>
        <Text allowFontScaling style={styles.sectionLabel}>
          {t('settings.preferences')}
        </Text>
        {[
          { key: 'sound' as const, label: t('settings.sound') },
          { key: 'haptics' as const, label: t('settings.haptics') },
          { key: 'private_profile' as const, label: t('settings.privateProfile') },
        ].map((item) => (
          <View key={item.key} style={styles.switchRow}>
            <Text allowFontScaling style={styles.switchLabel}>{item.label}</Text>
            <Switch
              value={Boolean(settings[item.key])}
              onValueChange={(v) => toggleSetting(item.key, v)}
              trackColor={{ false: colors.surface2, true: colors.electricBlue }}
              thumbColor={colors.white}
            />
          </View>
        ))}
      </Card>

      <Card style={styles.card}>
        <Text allowFontScaling style={styles.sectionLabel}>
          {t('settings.notifications')}
        </Text>
        {[
          { key: 'notif_friend' as const, label: t('settings.notifFriend') },
          { key: 'notif_invite' as const, label: t('settings.notifInvite') },
          { key: 'notif_match' as const, label: t('settings.notifMatch') },
          { key: 'notif_achievement' as const, label: t('settings.notifAchievement') },
        ].map((item) => (
          <View key={item.key} style={styles.switchRow}>
            <Text allowFontScaling style={styles.switchLabel}>{item.label}</Text>
            <Switch
              value={Boolean(settings[item.key])}
              onValueChange={(v) => toggleSetting(item.key, v)}
              trackColor={{ false: colors.surface2, true: colors.neonLime }}
              thumbColor={colors.white}
            />
          </View>
        ))}
      </Card>

      <Card style={styles.card}>
        <Text allowFontScaling style={styles.sectionLabel}>
          {t('settings.blockedUsers')}
        </Text>
        {blocked.length === 0 ? (
          <Text allowFontScaling style={styles.hint}>{t('settings.noBlocked')}</Text>
        ) : (
          blocked.map((b) => (
            <View key={b.id} style={styles.blockedRow}>
              <Avatar avatarKey={b.avatar} size={32} />
              <Text allowFontScaling style={styles.blockedName}>@{b.username}</Text>
              <Button title={t('settings.unblock')} size="sm" variant="secondary" onPress={() => handleUnblock(b.id)} />
            </View>
          ))
        )}
      </Card>

      <Card style={styles.card}>
        <Text allowFontScaling style={styles.sectionLabel}>
          {t('settings.safety')}
        </Text>
        {[
          { title: t('settings.privacyPolicy'), slug: 'privacy' },
          { title: t('settings.terms'), slug: 'terms' },
          { title: t('settings.community'), slug: 'community' },
        ].map((link) => (
          <Pressable
            key={link.slug}
            onPress={() => router.push({ pathname: '/legal/[slug]', params: { slug: link.slug } })}
            style={styles.linkRow}
          >
            <Text allowFontScaling style={styles.linkText}>{link.title}</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>
        ))}
        <Pressable
          onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}
          style={styles.linkRow}
        >
          <Text allowFontScaling style={styles.linkText}>{t('settings.contactSupport')}</Text>
          <Ionicons name="mail-outline" size={18} color={colors.electricBlue} />
        </Pressable>
        {isAdmin ? (
          <Pressable onPress={() => router.push('/admin')} style={styles.linkRow}>
            <Text allowFontScaling style={[styles.linkText, { color: colors.neonLime }]}>
              {t('settings.adminPanel')}
            </Text>
            <Ionicons name="shield-checkmark-outline" size={18} color={colors.neonLime} />
          </Pressable>
        ) : null}
      </Card>

      {isAdmin ? (
        <Card accentColor={adminModeEnabled ? colors.neonLime : undefined} style={styles.card}>
          <Text allowFontScaling style={styles.sectionLabel}>
            {language === 'ru' ? 'РЕЖИМ АДМИНА' : 'ADMIN MODE'}
          </Text>
          <View style={styles.switchRow}>
            <View style={{ flex: 1, minWidth: 0, paddingRight: spacing.sm, gap: 2 }}>
              <Text allowFontScaling style={styles.switchLabel}>
                {language === 'ru' ? 'Режим админа' : 'Admin Mode'}
              </Text>
              <Text allowFontScaling style={styles.hint}>
                {language === 'ru'
                  ? 'Выключите, чтобы видеть игру глазами обычного игрока'
                  : 'Turn OFF to preview and play like a normal player'}
              </Text>
            </View>
            <Switch
              value={adminModeEnabled}
              onValueChange={(v) => void setAdminModeEnabled(v)}
              trackColor={{ false: colors.surface2, true: colors.neonLime }}
              thumbColor={colors.white}
            />
          </View>
        </Card>
      ) : null}

      <Card style={styles.card}>
        <Text allowFontScaling style={styles.sectionLabel}>
          {language === 'ru' ? 'ОБУЧЕНИЕ И УСТАНОВКА' : 'GUIDES & INSTALL'}
        </Text>
        <Pressable onPress={() => setHowToPlayOpen(true)} style={styles.linkRow}>
          <Text allowFontScaling style={styles.linkText}>
            {language === 'ru' ? '🎮 Как играть (обзор)' : '🎮 How to play (guide)'}
          </Text>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>
        <Pressable onPress={() => setInstallGuideOpen(true)} style={styles.linkRow}>
          <Text allowFontScaling style={styles.linkText}>
            {language === 'ru'
              ? '📲 Поставить на экран «Домой» (Safari / Chrome)'
              : '📲 Add to Home Screen (Safari / Chrome)'}
          </Text>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>
      </Card>

      <Card style={styles.card}>
        <Text allowFontScaling style={styles.sectionLabel}>
          {t('settings.dangerZone')}
        </Text>
        <Button title={t('settings.signOut')} variant="secondary" onPress={handleSignOut} />
        <Button title={t('settings.deleteAccount')} variant="danger" onPress={handleDeleteAccount} />
      </Card>

      <Text allowFontScaling={false} style={styles.versionFooter}>
        ROOM RUSH · v{APP_VERSION}
      </Text>

      <ThemePickerModal
        visible={themePickerOpen}
        onClose={() => setThemePickerOpen(false)}
      />

      <HowToPlayModal
        visible={howToPlayOpen}
        onClose={() => setHowToPlayOpen(false)}
        onOpenInstallGuide={() => setInstallGuideOpen(true)}
      />

      <InstallGuideModal
        visible={installGuideOpen}
        onClose={() => setInstallGuideOpen(false)}
      />
    </Screen>
  );
}

const makeStyles = (c: PaletteColors) => ({
  content: {
    paddingVertical: spacing.sm,
    gap: spacing.md,
  },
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
  navTitle: {
    color: c.textPrimary,
    fontSize: 16,
    fontWeight: '900' as const,
    letterSpacing: 1,
  },
  spacer: { width: 40 },
  card: { gap: spacing.sm },
  sectionLabel: {
    color: c.textSecondary,
    fontSize: 11,
    fontWeight: '900' as const,
    letterSpacing: 1,
  },
  appearanceRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    backgroundColor: c.surface2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
  },
  appearanceLeft: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
  },
  appearanceSwatch: {
    width: 18,
    height: 18,
    borderRadius: 9,
  },
  appearanceTitle: {
    color: c.textPrimary,
    fontSize: 15,
    fontWeight: '800' as const,
  },
  appearanceChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    backgroundColor: c.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
  },
  appearanceChipText: {
    color: c.neonLime,
    fontSize: 12,
    fontWeight: '800' as const,
  },
  label: { color: c.textSecondary, fontSize: 12, fontWeight: '700' as const },
  input: {
    backgroundColor: c.surface2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    color: c.textPrimary,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    fontSize: 15,
  },
  hint: { color: c.textMuted, fontSize: 12 },
  styleNoteRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    paddingVertical: 6,
  },
  styleNoteText: {
    color: c.textSecondary,
    fontSize: 12,
    fontWeight: '700' as const,
    flexShrink: 1,
  },
  saveBtn: { marginTop: spacing.xs },
  langRow: { flexDirection: 'row' as const, gap: spacing.sm },
  langBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: c.surface2,
    borderWidth: 1.5,
    borderColor: c.surfaceBorder,
    alignItems: 'center' as const,
  },
  langActive: { borderColor: c.neonLime },
  langText: { color: c.textPrimary, fontSize: 14, fontWeight: '700' as const },
  switchRow: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    paddingVertical: 4,
  },
  switchLabel: { color: c.textPrimary, fontSize: 14, fontWeight: '600' as const, flexShrink: 1 },
  blockedRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
  },
  blockedName: { color: c.textPrimary, fontSize: 14, fontWeight: '700' as const, flex: 1, minWidth: 0 },
  linkRow: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.surfaceBorder,
  },
  linkText: { color: c.textPrimary, fontSize: 14, fontWeight: '700' as const, flexShrink: 1 },
  pwaHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
  },
  pwaTitle: {
    color: c.textPrimary,
    fontSize: 14,
    fontWeight: '800' as const,
  },
  pwaHint: {
    color: c.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600' as const,
  },
  versionFooter: {
    color: c.textMuted,
    fontSize: 11,
    fontWeight: '700' as const,
    textAlign: 'center' as const,
    letterSpacing: 0.6,
    paddingVertical: spacing.sm,
  },
});
