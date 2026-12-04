// Dark Mode preference for the Profile screens ONLY.
// Full-app dark theme is out of scope: this flag is read by the profile
// group screens (customer + farmer profile, language, security,
// appearance) and nowhere else. Persisted in expo-secure-store, which is
// already a dependency — no new storage library, no backend.
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { colors } from './colors';

const DARK_MODE_KEY = 'apnadairy.dark_mode';

/** Saved preference; false when never set or unreadable. */
export async function getDarkMode(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(DARK_MODE_KEY)) === '1';
  } catch {
    return false;
  }
}

/** Persist the preference. A storage failure never blocks the UI. */
export async function setDarkMode(enabled: boolean): Promise<void> {
  try {
    if (enabled) await SecureStore.setItemAsync(DARK_MODE_KEY, '1');
    else await SecureStore.deleteItemAsync(DARK_MODE_KEY);
  } catch {
    /* preference only */
  }
}

/** Dark palette for the Profile screens, built from the theme tokens. */
export const darkColors = {
  background: colors.forestDeep,
  surface: colors.forest,
  text: colors.ivory,
  muted: colors.chatTint,
  border: colors.success,
  dangerText: colors.dangerTint,
};

/**
 * Loads the saved preference on mount and every time the screen regains
 * focus, so toggling it in Appearance reflects on the Profile screens
 * as soon as the user goes back.
 */
export function useDarkMode(): [boolean, (value: boolean) => void] {
  const [dark, setDark] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void getDarkMode().then((v) => {
        if (alive) setDark(v);
      });
      return () => {
        alive = false;
      };
    }, []),
  );

  const update = useCallback((value: boolean) => {
    setDark(value);
    void setDarkMode(value);
  }, []);

  return [dark, update];
}
