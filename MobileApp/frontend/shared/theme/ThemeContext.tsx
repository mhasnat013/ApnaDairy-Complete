// ThemeContext — app-wide theme (light + fun layered-forest dark, v1.0.8).
// Every role (customer/farmer/rider + AI assistant) reads useTheme(),
// so the dark redesign reaches all of them from this one provider.
// Re-created by the v2 coordinator: the theme agent's staged files import
// this module but the file itself never landed in staging, so it is written
// here from the exact contract every agent was given. Single source of
// truth for the active palette; screens read it via useTheme() and never
// hardcode hex. Preference persists in expo-secure-store under the same
// key the v1 Profile-only dark flag used, so the saved choice carries over.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { CARD_COLOURS, CARD_COLOURS_DARK, darkPalette, lightPalette, Palette } from '@shared/theme/colors';

/** SecureStore key for the saved dark-mode preference (v1 key, kept). */
export const DARK_MODE_KEY = 'apnadairy.dark_mode';

export interface ThemeContextValue {
  /** True when dark mode is active. */
  dark: boolean;
  /** Active palette (lightPalette or darkPalette). */
  colors: Palette;
  /** Six fun card colours for the active mode (forest/amber + Google
   *  blue/red/yellow/green); dark mode gets the deep-gloss tints. */
  cardColours: typeof CARD_COLOURS | typeof CARD_COLOURS_DARK;
  /** Switch theme; persists the choice. */
  setDark: (value: boolean) => void;
  /** Flip the current theme. */
  toggleDark: () => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

/** Wraps the whole app (root layout). Loads the saved preference on mount. */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [dark, setDarkState] = useState(false);

  useEffect(() => {
    let alive = true;
    SecureStore.getItemAsync(DARK_MODE_KEY)
      .then((v) => {
        if (alive) setDarkState(v === '1');
      })
      .catch(() => {
        /* unreadable preference — stay light */
      });
    return () => {
      alive = false;
    };
  }, []);

  const setDark = useCallback((value: boolean) => {
    setDarkState(value);
    // Fire-and-forget: a storage failure never blocks the UI.
    if (value) {
      SecureStore.setItemAsync(DARK_MODE_KEY, '1').catch(() => {});
    } else {
      SecureStore.deleteItemAsync(DARK_MODE_KEY).catch(() => {});
    }
  }, []);

  const toggleDark = useCallback(() => {
    setDarkState((prev) => {
      const next = !prev;
      if (next) {
        SecureStore.setItemAsync(DARK_MODE_KEY, '1').catch(() => {});
      } else {
        SecureStore.deleteItemAsync(DARK_MODE_KEY).catch(() => {});
      }
      return next;
    });
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({ dark, colors: dark ? darkPalette : lightPalette, cardColours: dark ? CARD_COLOURS_DARK : CARD_COLOURS, setDark, toggleDark }),
    [dark, setDark, toggleDark],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** Active theme. Must be called inside <ThemeProvider> (root layout wraps the app). */
export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside <ThemeProvider>');
  }
  return ctx;
}
