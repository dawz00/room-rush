import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Card, Screen, useToast } from '@/components/ui';
import { completeProfile, getFriendlyError } from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import { isValidUsername } from '@/lib/gameRules';
import type { Language } from '@/lib/types';
import { AVATARS, colors, radius, spacing } from '@/theme';

export default function ProfileSetupScreen() {
  const { t, language, setLanguageLocal, refreshProfile } = useAuth();
  const { showToast } = useToast();

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [avatar, setAvatar] = useState(AVATARS[0].key);
  const [lang, setLang] = useState<Language>(language);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLangChange = (next: Language) => {
    setLang(next);
    void setLanguageLocal(next);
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
        <Text allowFontScaling style={styles.label}>
          {t('profileSetup.username')}
        </Text>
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
          {AVATARS.map((a) => {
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

const styles = StyleSheet.create({
  content: {
    paddingVertical: spacing.xl,
    gap: spacing.lg,
  },
  header: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  title: {
    color: colors.white,
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: 14,
    textAlign: 'center',
  },
  card: {
    gap: spacing.sm,
  },
  label: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: spacing.sm,
  },
  handleInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    paddingHorizontal: spacing.md,
  },
  at: {
    color: colors.neonLime,
    fontSize: 18,
    fontWeight: '900',
    marginRight: 4,
  },
  handleInput: {
    flex: 1,
    color: colors.white,
    fontSize: 16,
    paddingVertical: 13,
  },
  hint: {
    color: colors.textMuted,
    fontSize: 12,
  },
  input: {
    backgroundColor: colors.surface2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    color: colors.white,
    paddingHorizontal: spacing.md,
    paddingVertical: 13,
    fontSize: 16,
  },
  avatarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    justifyContent: 'space-between',
    marginTop: spacing.xs,
  },
  avatarItem: {
    width: '22%',
    aspectRatio: 1,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  avatarActive: {
    borderColor: colors.neonLime,
    transform: [{ scale: 1.06 }],
  },
  avatarEmoji: {
    fontSize: 28,
  },
  langRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  langBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.md,
    backgroundColor: colors.surface2,
    borderWidth: 1.5,
    borderColor: colors.surfaceBorder,
    alignItems: 'center',
  },
  langBtnActive: {
    borderColor: colors.neonLime,
    backgroundColor: 'rgba(200, 244, 90, 0.1)',
  },
  langText: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '700',
  },
  langTextActive: {
    color: colors.white,
  },
  error: {
    color: colors.error,
    fontSize: 13,
    fontWeight: '700',
    marginTop: spacing.xs,
  },
  submit: {
    marginTop: spacing.lg,
  },
});
