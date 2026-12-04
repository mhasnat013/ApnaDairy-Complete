// src/theme/gradient.ts
// Green-gradient background helper. Web gets a CSS linear gradient;
// native gets a solid green (expo-linear-gradient is NOT installed —
// do not add it). Use as: style={[styles.hero, gradientBackground]}.
//
// gradientBackground is the static light-theme export, kept working for
// existing importers. useGradient() returns the same shape for the
// ACTIVE theme — prefer it in any component that already uses useTheme().
//
// v3 — crimsonGradientBackground / useCrimsonGradient() are the red
// equivalents for discount banners (crimson -> crimsonDeep). Same rules:
// web = CSS gradient, native = solid crimson. The green helpers above
// are unchanged.
import { Platform, ViewStyle } from 'react-native';
import { colors } from './colors';
import { useTheme } from './ThemeContext';

export const gradientBackground: ViewStyle =
  Platform.OS === 'web'
    ? ({
        backgroundImage:
          'linear-gradient(135deg, #2e7d4f 0%, #1f4d36 55%, #173a28 100%)',
      } as unknown as ViewStyle)
    : { backgroundColor: colors.forest };

/** Theme-aware gradient: same shape as gradientBackground, colors from
 *  the active palette (native: solid primary, brighter in dark mode). */
export function useGradient(): ViewStyle {
  const { colors: c } = useTheme();
  if (Platform.OS === 'web') {
    return {
      backgroundImage: `linear-gradient(135deg, ${c.gradientStart} 0%, ${c.primary} 55%, ${c.gradientEnd} 100%)`,
    } as unknown as ViewStyle;
  }
  return { backgroundColor: c.primary };
}

/** v3 — static light-theme red gradient for discount banners. */
export const crimsonGradientBackground: ViewStyle =
  Platform.OS === 'web'
    ? ({
        backgroundImage:
          'linear-gradient(135deg, #c62a36 0%, #a8232e 55%, #8f1d27 100%)',
      } as unknown as ViewStyle)
    : { backgroundColor: colors.crimson };

/** v3 — theme-aware red gradient: same shape as useGradient(), colors
 *  from the active palette (native: solid crimson). White text on it is
 *  5.6:1 (light) / 4.6:1 (dark). */
export function useCrimsonGradient(): ViewStyle {
  const { colors: c } = useTheme();
  if (Platform.OS === 'web') {
    return {
      backgroundImage: `linear-gradient(135deg, ${c.crimson} 0%, ${c.crimson} 55%, ${c.crimsonDeep} 100%)`,
    } as unknown as ViewStyle;
  }
  return { backgroundColor: c.crimson };
}
