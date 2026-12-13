// src/theme/gradient.ts
// Theme-aware gradient background helpers. Web gets a CSS linear gradient;
// native gets a solid color (expo-linear-gradient is NOT installed —
// do not add it).
//
// Use the hooks, never a static export: useGradient() is the Google-blue
// gradient (white text 4.51:1 at the light end, 7.85:1 at primaryDeep),
// useCrimsonGradient() the Google-yellow deal gradient, useAmberGradient()
// the same yellow gradient for secondary CTAs (AppButton variant="yellow"
// / "red"). Yellow gradients take DARK labels only: ink #202124 is
// 9.43:1 on #FBBC04 and 8.32:1 on crimsonDeep #f9ab00; primaryDeep
// #174ea6 is 4.59:1 on #FBBC04 but only 4.05:1 on #f9ab00, so labels
// spanning the full gradient should be ink. Never white on yellow
// (1.9:1). Names are stable aliases from the forest/amber era.
import { Platform, ViewStyle } from 'react-native';
import { useTheme } from './ThemeContext';

/** Theme-aware Google-blue gradient; white text passes at both ends. */
export function useGradient(): ViewStyle {
  const { colors: c } = useTheme();
  if (Platform.OS === 'web') {
    return {
      backgroundImage: `linear-gradient(135deg, ${c.gradientStart} 0%, ${c.primary} 55%, ${c.gradientEnd} 100%)`,
    } as unknown as ViewStyle;
  }
  return { backgroundColor: c.primary };
}

/** Google-yellow deal gradient (stable name; native: solid yellow).
 *  DARK label text only — ink 9.43:1 on #FBBC04; white is 1.9:1. */
export function useCrimsonGradient(): ViewStyle {
  const { colors: c } = useTheme();
  if (Platform.OS === 'web') {
    return {
      backgroundImage: `linear-gradient(135deg, ${c.crimson} 0%, ${c.crimson} 55%, ${c.crimsonDeep} 100%)`,
    } as unknown as ViewStyle;
  }
  return { backgroundColor: c.crimson };
}

/** Google-yellow gradient for secondary CTAs (native: solid yellow).
 *  Identical in both palettes. DARK label only — never white. */
export function useAmberGradient(): ViewStyle {
  const { colors: c } = useTheme();
  if (Platform.OS === 'web') {
    // Yellow in both modes: gYellow -> accent (same #FBBC04) -> crimsonDeep.
    return {
      backgroundImage: `linear-gradient(135deg, ${c.gYellow} 0%, ${c.accent} 55%, ${c.crimsonDeep} 100%)`,
    } as unknown as ViewStyle;
  }
  return { backgroundColor: c.accent };
}
