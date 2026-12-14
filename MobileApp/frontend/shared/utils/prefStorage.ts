// prefStorage — small key/value preferences that persist on EVERY
// platform. expo-secure-store throws / no-ops on web, so dark mode and
// language choices made on the web build were lost on reload
// (2026-12-14 audit). Web uses localStorage, native uses SecureStore
// (lazy require — the module throws on web), same pattern as
// welcomeSeen.ts. Never throws: a storage failure just loses the pref.
import { Platform } from 'react-native';

declare const require: { (id: string): any } | undefined;

function webStore(): Storage | null {
  try {
    if (Platform.OS === 'web' && typeof localStorage !== 'undefined') return localStorage;
  } catch {
    /* localStorage blocked (private mode) — fall through */
  }
  return null;
}

function secureStore(): any | null {
  try {
    if (Platform.OS !== 'web' && typeof require !== 'undefined') {
      return require('expo-secure-store');
    }
  } catch {
    /* native module absent — memory-only session */
  }
  return null;
}

/** Read a saved preference, or null when absent/unreadable. */
export async function getPref(key: string): Promise<string | null> {
  try {
    const web = webStore();
    if (web) return web.getItem(key);
    const secure = secureStore();
    if (secure) return await secure.getItemAsync(key);
  } catch {
    /* unreadable — caller uses its default */
  }
  return null;
}

/** Save a preference (null deletes it). Fire-and-forget safe. */
export async function setPref(key: string, value: string | null): Promise<void> {
  try {
    const web = webStore();
    if (web) {
      if (value === null) web.removeItem(key);
      else web.setItem(key, value);
      return;
    }
    const secure = secureStore();
    if (secure) {
      if (value === null) await secure.deleteItemAsync(key);
      else await secure.setItemAsync(key, value);
    }
  } catch {
    /* a storage failure never blocks the UI */
  }
}
