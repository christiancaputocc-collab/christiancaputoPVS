import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Session storage for supabase-js in the phone's secure storage (STACK: expo-secure-store).
 * SecureStore values are limited to about 2 KB, so long values are split into chunks.
 * On web (only the screenshot harness runs the app there) it falls back to sessionStorage.
 */
const CHUNK = 1800;
const web = Platform.OS === 'web';
const key = (k: string) => k.replace(/[^A-Za-z0-9._-]/g, '_');

export const secureStorage = {
  async getItem(k: string): Promise<string | null> {
    if (web) return globalThis.sessionStorage?.getItem(k) ?? null;
    const count = await SecureStore.getItemAsync(`${key(k)}.n`);
    if (!count) return null;
    let out = '';
    for (let i = 0; i < Number(count); i++)
      out += (await SecureStore.getItemAsync(`${key(k)}.${i}`)) ?? '';
    return out;
  },
  async setItem(k: string, value: string): Promise<void> {
    if (web) return void globalThis.sessionStorage?.setItem(k, value);
    await secureStorage.removeItem(k);
    const parts = Math.ceil(value.length / CHUNK);
    for (let i = 0; i < parts; i++)
      await SecureStore.setItemAsync(`${key(k)}.${i}`, value.slice(i * CHUNK, (i + 1) * CHUNK));
    await SecureStore.setItemAsync(`${key(k)}.n`, String(parts));
  },
  async removeItem(k: string): Promise<void> {
    if (web) return void globalThis.sessionStorage?.removeItem(k);
    const count = await SecureStore.getItemAsync(`${key(k)}.n`);
    for (let i = 0; i < Number(count ?? 0); i++)
      await SecureStore.deleteItemAsync(`${key(k)}.${i}`);
    await SecureStore.deleteItemAsync(`${key(k)}.n`);
  },
};
