// AppButton — THE standard button: rectangular (radius 8, never pill),
// gold/amber fill with dark text, same style on every page and role.
// THEME 2026-12-09: primary/yellow/red all render the amber gradient
// with a DARK label (#173a28, 6.0:1 on amber; white on amber is 2.1:1
// and must never be used). The variants are kept as aliases so every
// existing caller keeps working untouched:
//   primary — every main action (Save, Continue, Confirm, Order, Submit,
//             Login/Sign up, Track delivery, Send, Apply).
//   yellow  — secondary CTA next to a primary ("Add more", "See all",
//             role-selection cards, "Browse categories", "Reorder").
//   red     — CTA/discount ONLY (Get started, discount-banner / discount
//             actions). Never a main action, never a white label on amber.
//   danger  — flat danger fill (no gradient: danger must read as danger,
//             not as a CTA). Light: white label on #a8402b, 6.1:1. Dark:
//             DARK label (#3d1a15) on the light danger fill #ffb4a2, 9.1:1
//             — white on that fill would be 1.7:1. Delete / remove /
//             clear / logout / cancel-order only.
//   outline — secondary/ghost action (Cancel in dialogs, Back, Skip,
//             "View details", filters): transparent, 2px GOLD border,
//             gold-dark label (accentText, 7.9:1 light / 7.8:1 dark).
// Filled variants carry a soft shadow (native elevation 4 + web/RN
// shadow props) so they lift off the surface; outline stays flat.
// Disabled state is unchanged (opacity 0.5).
// `size="sm"` is the compact 40px button for tight rows (e.g. the
// address-page Edit / Set default / Delete actions); default is 56px.
import React from 'react';
import { Pressable, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { useAmberGradient } from '../../theme/gradient';

interface Props {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'yellow' | 'outline' | 'danger' | 'red';
  size?: 'md' | 'sm';
  loading?: boolean;
  disabled?: boolean;
}

// FIX: a non-string label crashes <Text> (same object-child class as the
// 6c143956 managers crash). Render an empty label instead of crashing.
export function AppButton({ label, onPress, variant = 'primary', size = 'md', loading, disabled }: Props) {
  const { colors, dark } = useTheme();
  // One gold fill for every non-danger, non-outline variant (web: CSS
  // gradient; native: solid amber). Depth comes from styles.depth.
  const amberGradient = useAmberGradient();
  const text = typeof label === 'string' ? label : '';
  const isDisabled = disabled || loading;
  const spinnerColor =
    variant === 'danger' ? (dark ? colors.dangerTint : colors.surface)
    : variant === 'outline' ? colors.accentText
    : colors.primaryDeep;
  // v4: filled variants get the amber gradient (web) / solid amber
  // (native). Outline keeps a transparent fill with a 2px gold border;
  // danger stays a flat fill so it never reads as a CTA gradient.
  const variantStyle =
    variant === 'danger'
      ? { backgroundColor: colors.danger }
      : variant === 'outline'
        ? { backgroundColor: 'transparent', borderWidth: 2, borderColor: colors.accent }
        : amberGradient;
  const textStyle =
    variant === 'danger'
      ? { color: dark ? colors.dangerTint : colors.surface }
      : variant === 'outline'
        ? { color: colors.accentText }
        : { color: colors.primaryDeep };
  const isFilled = variant !== 'outline';
  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      style={[
        styles.base,
        size === 'sm' && styles.small,
        isFilled && styles.depth,
        variantStyle,
        isDisabled && styles.dim,
      ]}
    >
      {loading ? <ActivityIndicator color={spinnerColor} /> : (
        <Text style={[styles.text, size === 'sm' && styles.textSmall, textStyle]}>{text}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { height: 56, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  small: { height: 40, paddingHorizontal: 14 },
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
  textSmall: { fontSize: 14 },
});
