// Gradient/gloss helpers (redesign 2026-12-14). Web: CSS gradient.
// Native: solid brand colour + gloss overlay view (no new deps).
import { Platform, ViewStyle } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';

/** Forest brand gradient; cream/white text passes at both ends. */
export function useGradient(): ViewStyle {
  const { colors: c } = useTheme();
  if (Platform.OS === 'web') {
    return { backgroundImage: `linear-gradient(135deg, ${c.gradientStart} 0%, ${c.primary} 55%, ${c.gradientEnd} 100%)` } as unknown as ViewStyle;
  }
  return { backgroundColor: c.primary };
}
/** Amber secondary gradient; dark-green text only on it. */
export function useAmberGradient(): ViewStyle {
  const { colors: c } = useTheme();
  if (Platform.OS === 'web') {
    return { backgroundImage: `linear-gradient(135deg, ${c.warning} 0%, ${c.secondary} 60%, ${c.crimsonDeep} 100%)` } as unknown as ViewStyle;
  }
  return { backgroundColor: c.secondary };
}
/** Tasteful gloss strip to overlay on large coloured surfaces. */
export function useGloss(): ViewStyle {
  const { colors: c } = useTheme();
  return { position: 'absolute', top: 0, left: 0, right: 0, height: '18%', backgroundColor: c.gloss, borderTopLeftRadius: 20, borderTopRightRadius: 20 };
}
