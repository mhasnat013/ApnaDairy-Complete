// Shared "welcome seen" flag for the first-install story flow.
// Web: localStorage. Native: expo-secure-store (lazy require — the module
// throws on web, so it is loaded lazily and localStorage is used there).
// The flag is set ONLY when the user FINISHES the story flow or taps Skip,
// so quitting mid-flow shows the story again on the next cold start.
import { Platform } from 'react-native';

declare const require: { (id: string): any } | undefined;

const SEEN_KEY = 'ad_welcome_seen';

/** True once the user has finished (or skipped) the first-install story. */
export async function isWelcomeSeen(): Promise<boolean> {
  try {
    if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
      return localStorage.getItem(SEEN_KEY) === '1';
    }
    if (typeof require !== 'undefined') {
      const secureStore = require('expo-secure-store');
      return (await secureStore.getItemAsync(SEEN_KEY)) === '1';
    }
  } catch {
    // Storage unavailable — treat as not seen so the story still shows.
  }
  return false;
}

/** Mark the first-install story finished/skipped. Never throws. */
export async function markWelcomeSeen(): Promise<void> {
  try {
    if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
      localStorage.setItem(SEEN_KEY, '1');
      return;
    }
    if (typeof require !== 'undefined') {
      const secureStore = require('expo-secure-store');
      await secureStore.setItemAsync(SEEN_KEY, '1');
    }
  } catch {
    // Storage unavailable — the user still moves on.
  }
}
