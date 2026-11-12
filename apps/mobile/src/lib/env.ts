import Constants from 'expo-constants';
import { resolveSupabaseUrl } from './supabaseUrl';

/** Public values only (EXPO_PUBLIC_*), from apps/mobile/.env.local. See .env.example. */
export const SUPABASE_URL = resolveSupabaseUrl({
  envUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
  isDev: __DEV__,
  hostUri: Constants.expoConfig?.hostUri,
});
export const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';
