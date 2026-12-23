import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session, User } from '@supabase/supabase-js';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { AppState } from 'react-native';
import { GAME_CONFIG } from '@/config/app';
import { detectDeviceLanguage, translate } from '@/i18n';
import { amIAdmin, getMyProfile, getNotifications, heartbeat } from './api';
import { setHapticsEnabled, setSoundEnabled } from './feedback';
import { registerForPushNotificationsAsync } from './push';
import { useUserRealtime } from './realtime';
import { isSupabaseConfigured, supabase } from './supabase';
import { syncServerTime } from './timeSync';
import type { Language, Profile } from './types';

const ONBOARDING_KEY = 'roomrush_onboarding_done';
const LANGUAGE_KEY = 'roomrush_language';
const ADMIN_MODE_KEY = 'roomrush:admin_mode_v1';
const CLEAN_UI_KEY = 'roomrush:clean_ui_v1';

interface AuthContextValue {
  ready: boolean;
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  language: Language;
  onboardingDone: boolean;
  unreadCount: number;
  isAdmin: boolean;
  adminModeEnabled: boolean;
  showAdminUI: boolean;
  cleanUiEnabled: boolean;
  supabaseReady: boolean;
  t: (key: string, params?: Record<string, string | number>) => string;
  setLanguageLocal: (lang: Language) => Promise<void>;
  setAdminModeEnabled: (enabled: boolean) => Promise<void>;
  setCleanUiEnabled: (v: boolean) => Promise<void>;
  markOnboardingDone: () => Promise<void>;
  refreshProfile: () => Promise<Profile | null>;
  refreshNotifications: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [language, setLanguage] = useState<Language>(detectDeviceLanguage());
  const [onboardingDone, setOnboardingDone] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminModeEnabled, setAdminModeEnabledState] = useState(true);
  const [cleanUiEnabled, setCleanUiEnabledState] = useState(false);

  const refreshProfile = useCallback(async (): Promise<Profile | null> => {
    if (!isSupabaseConfigured) return null;
    try {
      const p = await getMyProfile();
      setProfile(p);
      if (p?.language) {
        setLanguage(p.language);
        await AsyncStorage.setItem(LANGUAGE_KEY, p.language);
      }
      if (p?.settings?.haptics !== undefined) {
        setHapticsEnabled(p.settings.haptics !== false);
      }
      if (p?.settings?.sound !== undefined) {
        setSoundEnabled(p.settings.sound !== false);
      }
      if (p) {
        amIAdmin()
          .then((res) => setIsAdmin(Boolean(res)))
          .catch(() => setIsAdmin(false));
      }
      return p;
    } catch {
      return null;
    }
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!isSupabaseConfigured || !session?.user) return;
    try {
      const list = await getNotifications(30);
      setUnreadCount(list.filter((n) => !n.is_read).length);
    } catch {
      // Ignore notification fetch failures
    }
  }, [session?.user]);

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      try {
        const [storedOnboarding, storedLang, storedAdminMode, storedCleanUi] = await Promise.all([
          AsyncStorage.getItem(ONBOARDING_KEY),
          AsyncStorage.getItem(LANGUAGE_KEY),
          AsyncStorage.getItem(ADMIN_MODE_KEY),
          AsyncStorage.getItem(CLEAN_UI_KEY),
        ]);
        if (!mounted) return;
        setOnboardingDone(storedOnboarding === 'true');
        if (storedLang === 'en' || storedLang === 'ru') {
          setLanguage(storedLang);
        }
        if (storedAdminMode === 'false') {
          setAdminModeEnabledState(false);
        } else if (storedAdminMode === 'true') {
          setAdminModeEnabledState(true);
        }
        if (storedCleanUi === 'true') {
          setCleanUiEnabledState(true);
        } else if (storedCleanUi === 'false') {
          setCleanUiEnabledState(false);
        }

        if (isSupabaseConfigured) {
          const { data } = await supabase.auth.getSession();
          if (!mounted) return;
          setSession(data.session ?? null);
          if (data.session?.user) {
            await refreshProfile();
            void syncServerTime(true);
            void registerForPushNotificationsAsync();
          }
        }
      } finally {
        if (mounted) setReady(true);
      }
    };

    void init();

    if (!isSupabaseConfigured) {
      return () => {
        mounted = false;
      };
    }

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession ?? null);
      if (nextSession?.user) {
        void refreshProfile();
        void syncServerTime(true);
        void registerForPushNotificationsAsync();
      } else {
        setProfile(null);
        setUnreadCount(0);
        setIsAdmin(false);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [refreshProfile]);

  // Periodic time sync & idle heartbeat
  useEffect(() => {
    if (!isSupabaseConfigured || !session?.user) return;

    const initTimer = setTimeout(() => {
      void refreshNotifications();
      void heartbeat(null).catch(() => {});
    }, 0);

    const hbTimer = setInterval(() => {
      void heartbeat(null).catch(() => {});
    }, GAME_CONFIG.heartbeatIdleMs);

    const syncTimer = setInterval(() => {
      void syncServerTime(true);
    }, GAME_CONFIG.timeSyncIntervalMs);

    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void syncServerTime(true);
        void heartbeat(null).catch(() => {});
        void refreshNotifications();
      }
    });

    return () => {
      clearTimeout(initTimer);
      clearInterval(hbTimer);
      clearInterval(syncTimer);
      appSub.remove();
    };
  }, [session?.user, refreshNotifications]);

  useUserRealtime(session?.user?.id, (event) => {
    if (event === 'notification' || event === 'invite' || event === 'friend') {
      void refreshNotifications();
    }
  });

  const markOnboardingDone = useCallback(async () => {
    setOnboardingDone(true);
    await AsyncStorage.setItem(ONBOARDING_KEY, 'true');
  }, []);

  const setLanguageLocal = useCallback(async (lang: Language) => {
    setLanguage(lang);
    await AsyncStorage.setItem(LANGUAGE_KEY, lang);
  }, []);

  const setAdminModeEnabled = useCallback(async (enabled: boolean) => {
    setAdminModeEnabledState(enabled);
    await AsyncStorage.setItem(ADMIN_MODE_KEY, enabled ? 'true' : 'false');
  }, []);

  const setCleanUiEnabled = useCallback(async (v: boolean) => {
    setCleanUiEnabledState(v);
    await AsyncStorage.setItem(CLEAN_UI_KEY, v ? 'true' : 'false');
  }, []);

  const showAdminUI = isAdmin && adminModeEnabled;

  const signOut = useCallback(async () => {
    if (isSupabaseConfigured) {
      await supabase.auth.signOut().catch(() => {});
    }
    setSession(null);
    setProfile(null);
    setUnreadCount(0);
    setIsAdmin(false);
  }, []);

  const t = useCallback(
    (key: string, params?: Record<string, string | number>) =>
      translate(language, key, params),
    [language]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      ready,
      session,
      user: session?.user ?? null,
      profile,
      language,
      onboardingDone,
      unreadCount,
      isAdmin,
      adminModeEnabled,
      showAdminUI,
      cleanUiEnabled,
      supabaseReady: isSupabaseConfigured,
      t,
      setLanguageLocal,
      setAdminModeEnabled,
      setCleanUiEnabled,
      markOnboardingDone,
      refreshProfile,
      refreshNotifications,
      signOut,
    }),
    [
      ready,
      session,
      profile,
      language,
      onboardingDone,
      unreadCount,
      isAdmin,
      adminModeEnabled,
      showAdminUI,
      cleanUiEnabled,
      t,
      setLanguageLocal,
      setAdminModeEnabled,
      setCleanUiEnabled,
      markOnboardingDone,
      refreshProfile,
      refreshNotifications,
      signOut,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
