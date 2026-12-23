import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Button, Card, Screen, useToast } from '@/components/ui';
import { completeProfile, getFriendlyError } from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import { isValidUsername } from '@/lib/gameRules';
import { generateRandomIdentity } from '@/lib/randomName';
import type { Language } from '@/lib/types';
import { radius, spacing, STARTER_AVATARS, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

export default function ProfileSetupScreen() {
  const { t, language, setLanguageLocal, refreshProfile } = useAuth();
  const { showToast } = useToast();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [avatar, setAvatar] = useState(STARTER_AVATARS[0].key);
  const [lang, setLang] = useState<Language>(language);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLangChange = (next: Language) => {
    setLang(next);
    void setLanguageLocal(next);
  };

  const handleRandomName = () => {
    const id = generateRandomIdentity();
    setUsername(id.username);
    setDisplayName(id.displayName);
    setError(null);
  };

  const handleSubmit = async () => {
    setError(null);
    const cleanUsername = username.trim().toLowerCase().replace(/^@/, '');
    if (!isValidUsername(cleanUsername)) {
      setError(t('profileSetup.usernameInvalid'));
      return;
    }
    const cleanDisplay = displayName.trim() || cleanUsername;
    setLoading(true);
    try {
      await completeProfile(cleanUsername, cleanDisplay, avatar, lang);
      await refreshProfile();
      showToast('🎉', 'success');
      router.replace('/(tabs)');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err ?? '');
      if (/USERNAME_TAKEN/i.test(msg)) {
        const retry = generateRandomIdentity();
        try {
          await completeProfile(retry.username, retry.displayName, avatar, lang);
          setUsername(retry.username);
          setDisplayName(retry.displayName);
          await refreshProfile();
          showToast('🎉', 'success');
          router.replace('/(tabs)');
          return;
        } catch (retryErr) {
          setError(getFriendlyError(retryErr, lang));
          return;
        }
      }
      setError(getFriendlyError(err, lang));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen scroll keyboard edges={['top', 'bottom', 'left', 'right']} contentStyle={styles.content}>
      <View style={styles.header}>
        <Text allowFontScaling style={styles.title}>
          {t('profileSetup.title')}
        </Text>
        <Text allowFontScaling style={styles.subtitle}>
          {t('profileSetup.subtitle')}
        </Text>
      </View>

      <Card style={styles.card}>
        <View style={styles.usernameHeader}>
          <Text allowFontScaling style={[styles.label, { marginTop: 0 }]}>
            {t('profileSetup.username')}
          </Text>
          <Pressable
            onPress={handleRandomName}
            style={({ pressed }) => [styles.randomBtn, pressed && { opacity: 0.78 }]}
          >
            <Text allowFontScaling={false} style={styles.randomBtnText}>
              {lang === 'ru' ? '🎲 Случайный ник' : '🎲 Random'}
            </Text>
          </Pressable>
        </View>
        <View style={styles.handleInputWrap}>
          <Text style={styles.at}>@</Text>
          <TextInput
            value={username}
            onChangeText={(v) => setUsername(v.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
            placeholder="speedhunter"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={20}
            style={styles.handleInput}
          />
        </View>
        <Text allowFontScaling style={styles.hint}>
          {t('profileSetup.usernameHint')}
        </Text>

        <Text allowFontScaling style={styles.label}>
          {t('profileSetup.displayName')}
        </Text>
        <TextInput
          value={displayName}
          onChangeText={setDisplayName}
          placeholder={t('profileSetup.displayNamePlaceholder')}
          placeholderTextColor={colors.textMuted}
          maxLength={28}
          style={styles.input}
        />

        <Text allowFontScaling style={styles.label}>
          {t('profileSetup.avatar')}
        </Text>
        <View style={styles.avatarGrid}>
          {STARTER_AVATARS.map((a) => {
            const active = a.key === avatar;
            return (
              <Pressable
                key={a.key}
                onPress={() => setAvatar(a.key)}
                style={[
                  styles.avatarItem,
                  { backgroundColor: a.bg },
                  active && styles.avatarActive,
                ]}
              >
                <Text style={styles.avatarEmoji}>{a.emoji}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text allowFontScaling style={styles.hint}>
          {lang === 'ru' ? 'Больше аватарок — в Магазине' : 'More avatars unlock in Shop'}
        </Text>

        <Text allowFontScaling style={styles.label}>
          {t('profileSetup.language')}
        </Text>
        <View style={styles.langRow}>
          {(['en', 'ru'] as Language[]).map((l) => (
            <Pressable
              key={l}
              onPress={() => handleLangChange(l)}
              style={[styles.langBtn, lang === l && styles.langBtnActive]}
            >
              <Text allowFontScaling style={[styles.langText, lang === l && styles.langTextActive]}>
                {l === 'en' ? '🇬🇧 English' : '🇷🇺 Русский'}
              </Text>
            </Pressable>
          ))}
        </View>

        {error ? (
          <Text allowFontScaling style={styles.error}>
            {error}
          </Text>
        ) : null}

        <Button
          title={t('profileSetup.submit')}
          size="lg"
          loading={loading}
          onPress={handleSubmit}
          style={styles.submit}
        />
      </Card>
    </Screen>
  );
}

const makeStyles = (c: PaletteColors) => ({
  content: {
    paddingVertical: spacing.xl,
    gap: spacing.lg,
  },
  header: {
    alignItems: 'center' as const,
    gap: spacing.xs,
  },
  title: {
    color: c.textPrimary,
    fontSize: 28,
    fontWeight: '900' as const,
    letterSpacing: 0.6,
  },
  subtitle: {
    color: c.textSecondary,
    fontSize: 14,
    textAlign: 'center' as const,
  },
  card: {
    gap: spacing.sm,
  },
  label: {
    color: c.textSecondary,
    fontSize: 12,
    fontWeight: '800' as const,
    textTransform: 'uppercase' as const,
    letterSpacing: 0.6,
    marginTop: spacing.sm,
  },
  usernameHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  randomBtn: {
    backgroundColor: c.primarySoft,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: c.neonLime,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  randomBtnText: {
    color: c.neonLime,
    fontSize: 11,
    fontWeight: '900' as const,
  },
  handleInputWrap: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    backgroundColor: c.surface2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    paddingHorizontal: spacing.md,
  },
  at: {
    color: c.neonLime,
    fontSize: 18,
    fontWeight: '900' as const,
    marginRight: 4,
  },
  handleInput: {
    flex: 1,
    color: c.textPrimary,
    fontSize: 16,
    paddingVertical: 13,
  },
  hint: {
    color: c.textMuted,
    fontSize: 12,
  },
  input: {
    backgroundColor: c.surface2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    color: c.textPrimary,
    paddingHorizontal: spacing.md,
    paddingVertical: 13,
    fontSize: 16,
  },
  avatarGrid: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: spacing.sm,
    justifyContent: 'space-between' as const,
    marginTop: spacing.xs,
  },
  avatarItem: {
    width: '22%' as const,
    aspectRatio: 1,
    borderRadius: radius.full,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  avatarActive: {
    borderColor: c.neonLime,
    transform: [{ scale: 1.06 }],
  },
  avatarEmoji: {
    fontSize: 28,
  },
  langRow: {
    flexDirection: 'row' as const,
    gap: spacing.sm,
  },
  langBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.md,
    backgroundColor: c.surface2,
    borderWidth: 1.5,
    borderColor: c.surfaceBorder,
    alignItems: 'center' as const,
  },
  langBtnActive: {
    borderColor: c.neonLime,
    backgroundColor: c.primarySoft,
  },
  langText: {
    color: c.textSecondary,
    fontSize: 14,
    fontWeight: '700' as const,
  },
  langTextActive: {
    color: c.textPrimary,
  },
  error: {
    color: c.error,
    fontSize: 13,
    fontWeight: '700' as const,
    marginTop: spacing.xs,
  },
  submit: {
    marginTop: spacing.lg,
  },
});
