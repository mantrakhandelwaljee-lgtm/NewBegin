import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform } from 'react-native';
import { createClient } from '@supabase/supabase-js';

/**
 * Add these keys to your .env file:
 *   EXPO_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
 *   EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
 */
const supabaseUrl =
  process.env.EXPO_PUBLIC_SUPABASE_URL ??
  (typeof import.meta !== 'undefined'
    ? (import.meta as ImportMeta & { env?: Record<string, string> }).env
        ?.EXPO_PUBLIC_SUPABASE_URL
    : undefined) ??
  '';

const supabaseAnonKey =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ??
  (typeof import.meta !== 'undefined'
    ? (import.meta as ImportMeta & { env?: Record<string, string> }).env
        ?.EXPO_PUBLIC_SUPABASE_ANON_KEY
    : undefined) ??
  '';

const normalizedUrl = supabaseUrl.replace(/\/rest\/v1\/?$/, '');

export const supabase = createClient(normalizedUrl || 'https://unconfigured.supabase.co', supabaseAnonKey || 'unconfigured', {
  auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', state => {
    if (state === 'active') supabase.auth.startAutoRefresh(); else supabase.auth.stopAutoRefresh();
  });
}
