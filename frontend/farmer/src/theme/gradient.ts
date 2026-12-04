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
//
// v4 — amberGradientBackground / useAmberGradient() are the amber
// equivalents for secondary CTAs (AppButton variant="yellow"): light amber
// -> amber -> deep amber. Same rules: web = CSS gradient, native = solid
// amber. Dark label text on the amber gradient is 6.0:1 (on #e2a93b) to
// 8.0:1 (on #f5c95c); never put white text on amber (~2.5:1 on the deep end).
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

/** v4 — static amber gradient for secondary CTAs (AppButton "yellow"). */
export const amberGradientBackground: ViewStyle =
  Platform.OS === 'web'
    ? ({
        backgroundImage:
          'linear-gradient(135deg, #f5c95c 0%, #e2a93b 55%, #d29e2f 100%)',
      } as unknown as ViewStyle)
    : { backgroundColor: colors.amber };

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
