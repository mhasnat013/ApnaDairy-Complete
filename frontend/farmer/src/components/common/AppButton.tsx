// Pill button: forest primary, amber (selected role), outline, danger, red.
// v3: variant="red" was the crimson CTA/discount button. THEME 2026-12-04:
// the crimson token is now AMBER, so variant="red" renders the amber
// gradient with a DARK label (white on amber is 2.1:1). Primary stays
// forest; do not use red for main actions.
//
// v4 — COLOURFUL WITH DEPTH (user: buttons were too plain/simple). One
// consistent depth mechanism on both platforms: web gets a vertical
// (135deg) CSS gradient via the theme gradient helpers, native gets the
// solid palette fill + shadow/elevation. Props/API are UNCHANGED — every
// screen that uses AppButton keeps working untouched.
//   primary — forest gradient (#2e7d4f -> #1f4d36 -> #173a28 light;
//             #2e7d4f -> #2e7d4f -> #173a28 dark), white label 5.1:1.
//   yellow  — amber gradient (#f5c95c -> #e2a93b -> #d29e2f, both modes),
//             dark-green label (#173a28) 8.0:1 / 6.0:1 / 5.2:1 across the
//             gradient. SECONDARY CTA — never a white label on amber.
//   red     — amber gradient (was crimson; token flipped 2026-12-04),
//             dark-green label (#173a28) 6.0:1. CTA/discount ONLY
//             (Get started, splash CTA, discount actions) — never a main
//             action, never a white label on amber.
//   danger  — flat danger fill (no gradient: danger must read as danger,
//             not as a CTA). Light: white label on #a8402b, 6.1:1. Dark:
//             DARK label (#3d1a15) on the light danger fill #ffb4a2, 9.1:1
//             — white on that fill would be 1.7:1.
//   outline — transparent, 2px border; label/border are primary in light
//             mode, success green (#7ddba8) in dark mode (primary #2e7d4f
//             as text on deep green is 2.4:1; success is 7.3:1 on bg).
// Filled variants also carry a soft shadow (native elevation 4 + web/RN
// shadow props) so they lift off the deep-green surface; outline stays
// flat. Disabled state is unchanged (opacity 0.5).
import React from 'react';
import { Pressable, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { useGradient, useAmberGradient, useCrimsonGradient } from '../../theme/gradient';

interface Props {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'yellow' | 'outline' | 'danger' | 'red';
  loading?: boolean;
  disabled?: boolean;
}

// FIX: a non-string label crashes <Text> (same object-child class as the
// 6c143956 managers crash). Render an empty label instead of crashing.
/** Standard 56px pill button. Use variant="yellow" for secondary CTAs and
 *  selected role buttons. Use variant="red" only for red CTA/discount
 *  actions (Get started, Add more). Use variant="primary" for main actions.
 *  Use variant="danger" only for genuine danger (delete / remove / cancel).
 *  v4 usage guide for the coordinator's rewire pass:
 *  - primary: every main action — Save, Continue, Confirm, Order, Submit,
 *    Login/Sign up, Track delivery, Send, Apply.
 *  - yellow (amber secondary CTA): secondary actions next to a primary —
 *    "Add more", "See all" CTAs, role-selection cards, "Browse categories",
 *    "View offers", "Reorder" as a secondary, "Try again" — anywhere the
 *    action is a positive alternative, not the main step.
 *  - red: ONLY the splash "Get started" CTA, discount-banner / discount
 *    actions ("Add more" on a discounted item), and discount offers.
 *  - danger: delete / remove / clear / logout / cancel-order only.
 *  - outline: tertiary / ghost actions — Cancel (dialog), Back, Skip,
 *    "View details", filters. */
export function AppButton({ label, onPress, variant = 'primary', loading, disabled }: Props) {
  const { colors, dark } = useTheme();
  // Depth gradients — all three hooks run unconditionally; the variant
  // picks which style object is applied. Web: CSS gradient. Native: the
  // helper returns the solid palette fill; depth comes from styles.depth.
  const primaryGradient = useGradient();
  const amberGradient = useAmberGradient();
  const crimsonGradient = useCrimsonGradient();
  const text = typeof label === 'string' ? label : '';
  const isDisabled = disabled || loading;
  const spinnerColor =
    variant === 'primary' ? colors.surface
    : variant === 'red' ? colors.primaryDeep
    : variant === 'yellow' ? colors.primaryDeep
    : variant === 'danger' ? (dark ? colors.dangerTint : colors.surface)
    : colors.primary;
  // v4: filled variants get their gradient (web) / solid fill (native).
  // Outline keeps a transparent fill with a 2px border; danger stays a
  // flat fill so it never reads as a CTA gradient.
  const variantStyle =
    variant === 'primary' ? primaryGradient
    : variant === 'yellow' ? amberGradient
    : variant === 'red' ? crimsonGradient
    : variant === 'outline'
      ? { backgroundColor: 'transparent', borderWidth: 2, borderColor: dark ? colors.success : colors.primary }
      : { backgroundColor: colors.danger };
  const textStyle =
    variant === 'primary' ? { color: colors.surface }
    : variant === 'yellow' ? { color: colors.primaryDeep }
    : variant === 'red' ? { color: colors.primaryDeep }
    : variant === 'outline' ? { color: dark ? colors.success : colors.primary }
    : { color: dark ? colors.dangerTint : colors.surface };
  const isFilled = variant === 'primary' || variant === 'yellow' || variant === 'red' || variant === 'danger';
  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      style={[styles.base, isFilled && styles.depth, variantStyle, isDisabled && styles.dim]}
    >
      {loading ? <ActivityIndicator color={spinnerColor} /> : (
        <Text style={[styles.text, textStyle]}>{text}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { height: 56, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  // v4 depth: soft lift on filled buttons (native elevation + shadow;
  // RN Web renders the same shadow props). Outline stays flat.
  depth: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 4,
  },
  dim: { opacity: 0.5 },
  text: { fontSize: 17, fontFamily: 'BricolageGrotesque_700Bold' },
});
