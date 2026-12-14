// AppButton — THE standard button: rectangular (radius 8, never pill),
// same style on every page and role. Google-colour fills (identical in
// light and dark mode; ratios computed WCAG):
//   primary — fillBlue #1f4d36 + white label (4.51:1). Every main
//             action (Save, Continue, Confirm, Order, Submit, Login/
//             Sign up, Track delivery, Send, Apply).
//   success — fillGreen #2e7d4f + white label (5.02:1). Confirm /
//             approve / complete actions where green is the meaning.
//   yellow  — fillYellow #e2a93b + primaryDeep label (4.59:1; ink
//             would be 9.43:1). Secondary CTA next to a primary
//             ("Add more", "See all", "Browse categories", "Reorder").
//   red     — deal/offer CTA: same fillYellow + primaryDeep label
//             (stable variant name; the fill is yellow, never white
//             text — white on yellow is 1.9:1). Get started / discount
//             actions only, never a main action.
//   danger  — fillRed #a8402b + white label (4.77:1) in BOTH modes.
//             (Dark-mode c.danger is a light text colour #ffb4a2, so
//             it is never used as a fill; fillRed keeps one correct
//             pairing everywhere.) Delete / remove / clear / logout /
//             cancel-order only.
//   outline — secondary/ghost action (Cancel in dialogs, Back, Skip,
//             "View details", filters): blueTint fill, 2px blueText
//             border, blueText label (5.52:1 on the tint light,
//             6.66:1 on the dark tint).
// Filled variants carry a soft shadow so they lift off the surface;
// outline stays flat. Disabled state is unchanged (opacity 0.5).
// `size="sm"` is the compact 40px button for tight rows; default 56px.
import React from 'react';
import { Pressable, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';

interface Props {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'success' | 'yellow' | 'outline' | 'danger' | 'red';
  size?: 'md' | 'sm';
  loading?: boolean;
  disabled?: boolean;
}

// FIX: a non-string label crashes <Text> (same object-child class as the
// 6c143956 managers crash). Render an empty label instead of crashing.
export function AppButton({ label, onPress, variant = 'primary', size = 'md', loading, disabled }: Props) {
  const { colors } = useTheme();
  const text = typeof label === 'string' ? label : '';
  const isDisabled = disabled || loading;
  // Label/spinner colour per variant (see header for ratios): white on
  // blue/green/red fills, primaryDeep on yellow, blueText on outline.
  const labelColor =
    variant === 'outline' ? colors.blueText
    : variant === 'yellow' || variant === 'red' ? colors.primaryDeep
    : colors.white;
  const spinnerColor = labelColor;
  const variantStyle =
    variant === 'danger'
      ? { backgroundColor: colors.fillRed }
      : variant === 'success'
        ? { backgroundColor: colors.fillGreen }
        : variant === 'yellow' || variant === 'red'
          ? { backgroundColor: colors.fillYellow }
          : variant === 'outline'
            ? { backgroundColor: colors.blueTint, borderWidth: 2, borderColor: colors.blueText }
            : { backgroundColor: colors.fillBlue };
  const textStyle = { color: labelColor };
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
  // Depth: soft lift on filled buttons (native elevation + shadow;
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
