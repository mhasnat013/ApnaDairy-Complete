// src/theme/gradient.ts
// Theme-aware gradient background helpers. Web gets a CSS linear gradient;
// native gets a solid color (expo-linear-gradient is NOT installed —
// do not add it).
//
// Use the hooks, never a static export: useGradient() returns the shape
// for the ACTIVE theme, useCrimsonGradient() the amber equivalent for
// discount banners, useAmberGradient() the amber equivalent for secondary
// CTAs (AppButton variant="yellow"). Dark label text on the amber gradient
// is 6.0:1 (on #e2a93b) to 8.0:1 (on #f5c95c); never put white text on
// amber (~2.1:1 on #e2a93b). NOTE (2026-12-04 UI feedback, red->yellow):
// useCrimsonGradient keeps its STABLE name but now renders AMBER — the
// red gradient is gone; it is kept as an alias so existing discount-banner
// callers flip with the token change instead of being renamed.
import { Platform, ViewStyle } from 'react-native';
import { useTheme } from './ThemeContext';

/** Theme-aware gradient: green in light mode, brighter primary in dark. */
export function useGradient(): ViewStyle {
  const { colors: c } = useTheme();
  if (Platform.OS === 'web') {
    return {
      backgroundImage: `linear-gradient(135deg, ${c.gradientStart} 0%, ${c.primary} 55%, ${c.gradientEnd} 100%)`,
    } as unknown as ViewStyle;
  }
  return { backgroundColor: c.primary };
}

/** v4 — theme-aware AMBER gradient (was red; 2026-12-04 UI feedback
 *  red->yellow, name kept stable so discount-banner callers flip with
 *  the token change). Same shape as useGradient(), colors from the
 *  active palette (native: solid amber). DARK label text on it is
 *  6.0:1 (on #e2a93b); WHITE text on it is 2.1:1 — never use white. */
export function useCrimsonGradient(): ViewStyle {
  const { colors: c } = useTheme();
  if (Platform.OS === 'web') {
    return {
      backgroundImage: `linear-gradient(135deg, ${c.crimson} 0%, ${c.crimson} 55%, ${c.crimsonDeep} 100%)`,
    } as unknown as ViewStyle;
  }
  return { backgroundColor: c.crimson };
}

/** v4 — theme-aware amber gradient: same shape as useGradient(), colors
 *  from the active palette (native: solid amber). Amber is identical in
 *  both palettes, so this is the same gradient in light and dark mode.
 *  Dark label text on it is 6.0:1 (#173a28 on #e2a93b); white text on
 *  amber fails (~2.5:1 on the deep end) — never use a white label here. */
export function useAmberGradient(): ViewStyle {
  const { colors: c } = useTheme();
  if (Platform.OS === 'web') {
    // Start is the literal light amber #f5c95c in both modes — c.accentText
    // is #6b4a00 (dark amber) in light mode and must never be a fill here.
    return {
      backgroundImage: `linear-gradient(135deg, #f5c95c 0%, ${c.accent} 55%, #d29e2f 100%)`,
    } as unknown as ViewStyle;
  }
  return { backgroundColor: c.accent };
}
