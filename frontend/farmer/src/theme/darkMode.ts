// Dark Mode preference — thin compatibility shim over ThemeContext.
// getDarkMode/setDarkMode keep working on the same SecureStore key
// ('apnadairy.dark_mode'); useDarkMode delegates to useTheme() so the
// whole app (not just the Profile screens) follows one live flag.
import * as SecureStore from 'expo-secure-store';
import { DARK_MODE_KEY, useTheme } from './ThemeContext';
import { darkPalette } from './colors';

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

/** Dark palette for legacy importers, built from the theme tokens. */
export const darkColors = {
  background: darkPalette.background,
  surface: darkPalette.surface,
  text: darkPalette.text,
  muted: darkPalette.textMuted,
  border: darkPalette.border,
  dangerText: darkPalette.danger,
};

/** Live app-wide flag: [dark, setDark]. Replaces the old focus-reload
 *  version — the ThemeProvider already holds the current value. */
export function useDarkMode(): [boolean, (value: boolean) => void] {
  const { dark, setDark } = useTheme();
  return [dark, setDark];
}
