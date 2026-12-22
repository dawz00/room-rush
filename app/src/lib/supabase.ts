import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from '@/config/app';

const isWebSSR = Platform.OS === 'web' && typeof window === 'undefined';

const noopStorage = {
  getItem: async (_key: string) => null,
  setItem: async (_key: string, _value: string) => {},
  removeItem: async (_key: string) => {},
};

const safeUrl = isSupabaseConfigured ? SUPABASE_URL : 'https://placeholder.supabase.co';
const safeKey = isSupabaseConfigured ? SUPABASE_ANON_KEY : 'placeholder-anon-key';

export const supabase: SupabaseClient = createClient(safeUrl, safeKey, {
  auth: {
    storage: isWebSSR ? noopStorage : AsyncStorage,
    autoRefreshToken: !isWebSSR,
    persistSession: !isWebSSR,
    detectSessionInUrl: Platform.OS === 'web' && !isWebSSR,
  },
});

export { isSupabaseConfigured };
