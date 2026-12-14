// src/theme/gradient.ts
// Theme-aware gradient background helpers. Web gets a CSS linear gradient;
// native gets a solid color (expo-linear-gradient is NOT installed —
// do not add it).
//
// Use the hook, never a static export: useGradient() is the Google-blue
// gradient (white text 4.51:1 at the light end, 7.85:1 at primaryDeep).
// (The unused yellow-gradient hooks from the forest/amber era were
// removed 2026-12-13; yellow surfaces use solid c.accent/c.crimson
// fills with DARK ink labels — never white on yellow, 1.9:1.)
import { Platform, ViewStyle } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';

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
