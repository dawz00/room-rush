import * as AppleAuthentication from 'expo-apple-authentication';
import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Platform, Pressable, Text, TextInput, View } from 'react-native';
import { Button, Card, Screen, useToast } from '@/components/ui';
import { APP_NAME, APP_SCHEME } from '@/config/app';
import { useAuth } from '@/lib/authContext';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

WebBrowser.maybeCompleteAuthSession();

export default function AuthScreen() {
  const { t, refreshProfile } = useAuth();
  const { showToast } = useToast();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState<'google' | 'apple' | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const goAfterAuth = async () => {
    const profile = await refreshProfile();
    router.replace(profile ? '/(tabs)' : '/profile-setup');
  };

  const handleEmailAuth = async () => {
    setMessage(null);
    if (!isSupabaseConfigured) {
      setMessage(t('auth.supabaseMissing'));
      return;
    }
    const cleanEmail = email.trim();
    if (!cleanEmail.includes('@') || password.length < 6) {
      setMessage(t('auth.invalidCredentials'));
      return;
    }
    setLoading(true);
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) {
          setMessage(error.message);
          return;
        }
        await goAfterAuth();
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
        });
        if (error) {
          setMessage(error.message);
          return;
        }
        if (data.session) {
          await goAfterAuth();
        } else {
          setMessage(t('auth.checkEmail'));
          showToast(t('auth.checkEmail'), 'info');
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setMessage(null);
    if (!isSupabaseConfigured) {
      setMessage(t('auth.supabaseMissing'));
      return;
    }
    setOauthLoading('google');
    try {
      const redirectTo = AuthSession.makeRedirectUri({
        scheme: APP_SCHEME,
        path: 'auth-callback',
      });
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: Platform.OS !== 'web',
        },
      });
      if (error) {
        setMessage(
          /provider|disabled|not enabled/i.test(error.message)
            ? t('auth.providerNotConfigured')
            : error.message
        );
        return;
      }
      if (Platform.OS !== 'web' && data?.url) {
        const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
        if (res.type === 'success' && res.url) {
          const parsed = new URL(res.url);
          const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
          const accessToken = hashParams.get('access_token') ?? parsed.searchParams.get('access_token');
          const refreshToken = hashParams.get('refresh_token') ?? parsed.searchParams.get('refresh_token');
          const code = parsed.searchParams.get('code');
          if (accessToken && refreshToken) {
            await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
            await goAfterAuth();
          } else if (code) {
            await supabase.auth.exchangeCodeForSession(code);
            await goAfterAuth();
          }
        } else if (res.type === 'cancel') {
          setMessage(t('auth.authCancelled'));
        }
      }
    } catch {
      setMessage(t('auth.providerNotConfigured'));
    } finally {
      setOauthLoading(null);
    }
  };

  const handleApple = async () => {
    setMessage(null);
    if (!isSupabaseConfigured) {
      setMessage(t('auth.supabaseMissing'));
      return;
    }
    setOauthLoading('apple');
    try {
      const available = await AppleAuthentication.isAvailableAsync();
      if (!available) {
        setMessage(t('auth.providerNotConfigured'));
        return;
      }
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });
      if (!credential.identityToken) {
        setMessage(t('auth.providerNotConfigured'));
        return;
      }
      const { error } = await supabase.auth.signInWithIdToken({
        provider: 'apple',
        token: credential.identityToken,
      });
      if (error) {
        setMessage(
          /provider|disabled|not enabled/i.test(error.message)
            ? t('auth.providerNotConfigured')
            : error.message
        );
        return;
      }
      await goAfterAuth();
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'ERR_REQUEST_CANCELED') {
        setMessage(t('auth.authCancelled'));
      } else {
        setMessage(t('auth.providerNotConfigured'));
      }
    } finally {
      setOauthLoading(null);
    }
  };

  return (
    <Screen scroll keyboard edges={['top', 'bottom', 'left', 'right']} contentStyle={styles.content}>
      <View style={styles.header}>
        <Text allowFontScaling style={styles.logo}>
          {APP_NAME}
        </Text>
        <Text allowFontScaling style={styles.title}>
          {mode === 'signin' ? t('auth.titleSignIn') : t('auth.titleSignUp')}
        </Text>
        <Text allowFontScaling style={styles.subtitle}>
          {t('auth.subtitle')}
        </Text>
      </View>

      {!isSupabaseConfigured ? (
        <Card accentColor={colors.warning} style={styles.warnCard}>
          <Text allowFontScaling style={styles.warnText}>
            {t('auth.supabaseMissing')}
          </Text>
        </Card>
      ) : null}

      <Card style={styles.form}>
        <Text allowFontScaling style={styles.label}>
          {t('auth.email')}
        </Text>
        <TextInput
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
          style={styles.input}
        />

        <Text allowFontScaling style={styles.label}>
          {t('auth.password')}
        </Text>
        <TextInput
          value={password}
          onChangeText={setPassword}
          placeholder="••••••••"
          placeholderTextColor={colors.textMuted}
          secureTextEntry
          autoCapitalize="none"
          style={styles.input}
        />

        {message ? (
          <Text allowFontScaling style={styles.error}>
            {message}
          </Text>
        ) : null}

        <Button
          title={mode === 'signin' ? t('auth.signIn') : t('auth.signUp')}
          size="lg"
          loading={loading}
          onPress={handleEmailAuth}
          style={styles.submitBtn}
        />

        <Pressable
          onPress={() => {
            setMessage(null);
            setMode((m) => (m === 'signin' ? 'signup' : 'signin'));
          }}
          style={styles.switchBtn}
        >
          <Text allowFontScaling style={styles.switchText}>
            {mode === 'signin' ? t('auth.switchToSignUp') : t('auth.switchToSignIn')}
          </Text>
        </Pressable>
      </Card>

      <View style={styles.dividerRow}>
        <View style={styles.divider} />
        <Text allowFontScaling style={styles.dividerText}>
          {t('auth.or')}
        </Text>
        <View style={styles.divider} />
      </View>

      <View style={styles.oauthWrap}>
        <Button
          title={t('auth.google')}
          variant="secondary"
          size="lg"
          loading={oauthLoading === 'google'}
          onPress={handleGoogle}
        />
        {Platform.OS === 'ios' ? (
          <Button
            title={t('auth.apple')}
            variant="secondary"
            size="lg"
            loading={oauthLoading === 'apple'}
            onPress={handleApple}
          />
        ) : null}
      </View>
    </Screen>
  );
}

const makeStyles = (c: PaletteColors) => ({
  content: {
    flexGrow: 1,
    justifyContent: 'center' as const,
    paddingVertical: spacing.xxl,
    gap: spacing.lg,
  },
  header: {
    alignItems: 'center' as const,
    gap: spacing.xs,
  },
  logo: {
    color: c.neonLime,
    fontSize: 16,
    fontWeight: '900' as const,
    letterSpacing: 2.4,
  },
  title: {
    color: c.textPrimary,
    fontSize: 30,
    fontWeight: '900' as const,
    letterSpacing: 0.6,
  },
  subtitle: {
    color: c.textSecondary,
    fontSize: 14,
    textAlign: 'center' as const,
  },
  warnCard: {
    padding: spacing.md,
    backgroundColor: 'rgba(242, 181, 90, 0.1)',
  },
  warnText: {
    color: c.warning,
    fontSize: 13,
    fontWeight: '600' as const,
    textAlign: 'center' as const,
  },
  form: {
    gap: spacing.sm,
  },
  label: {
    color: c.textSecondary,
    fontSize: 12,
    fontWeight: '800' as const,
    textTransform: 'uppercase' as const,
    letterSpacing: 0.6,
    marginTop: spacing.xs,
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
  error: {
    color: c.error,
    fontSize: 13,
    fontWeight: '600' as const,
    marginTop: spacing.xs,
  },
  submitBtn: {
    marginTop: spacing.md,
  },
  switchBtn: {
    alignItems: 'center' as const,
    paddingVertical: spacing.sm,
  },
  switchText: {
    color: c.electricBlue,
    fontSize: 14,
    fontWeight: '700' as const,
  },
  dividerRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.md,
  },
  divider: {
    flex: 1,
    height: 1,
    backgroundColor: c.surfaceBorder,
  },
  dividerText: {
    color: c.textMuted,
    fontSize: 12,
    fontWeight: '800' as const,
  },
  oauthWrap: {
    gap: spacing.sm,
  },
});
