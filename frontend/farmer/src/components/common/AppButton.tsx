// Pill button: forest primary, amber (selected role), outline, danger, red.
// v3: variant="red" is the crimson CTA/discount button — Get started,
// discount actions, "Add more". White label on crimson is 5.6:1 (light)
// / 4.6:1 (dark). Primary stays forest; do not use red for main actions.
import React from 'react';
import { Pressable, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';

interface Props {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'yellow' | 'outline' | 'danger' | 'red';
  loading?: boolean;
  disabled?: boolean;
}

// FIX: a non-string label crashes <Text> (same object-child class as the
// 6c143956 managers crash). Render an empty label instead of crashing.
/** Standard 56px pill button. Use variant="yellow" for selected role buttons.
 *  Use variant="red" only for red CTA/discount actions (Get started, Add more). */
export function AppButton({ label, onPress, variant = 'primary', loading, disabled }: Props) {
  const { colors, dark } = useTheme();
  const text = typeof label === 'string' ? label : '';
  const isDisabled = disabled || loading;
  const spinnerColor =
    variant === 'primary' || variant === 'danger' || variant === 'red' ? colors.surface
    : variant === 'yellow' ? colors.primaryDeep
    : colors.primary;
  // Outline label: primary in light mode. In dark mode the palette
  // primary (#2e7d4f) is only 4.2:1 on black, so the lighter same-hue
  // success green is used for the text (border stays primary).
  const variantStyle =
    variant === 'primary' ? { backgroundColor: colors.primary }
    : variant === 'yellow' ? { backgroundColor: colors.accent }
    : variant === 'red' ? { backgroundColor: colors.crimson }
    : variant === 'outline' ? { backgroundColor: 'transparent', borderWidth: 2, borderColor: colors.primary }
    : { backgroundColor: colors.danger };
  const textStyle =
    variant === 'primary' ? { color: colors.surface }
    : variant === 'yellow' ? { color: colors.primaryDeep }
    : variant === 'red' ? { color: colors.surface }
    : variant === 'outline' ? { color: dark ? colors.success : colors.primary }
    : { color: colors.surface };
  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      style={[styles.base, variantStyle, isDisabled && styles.dim]}
    >
      {loading ? <ActivityIndicator color={spinnerColor} /> : (
        <Text style={[styles.text, textStyle]}>{text}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { height: 56, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  dim: { opacity: 0.5 },
  text: { fontSize: 17, fontFamily: 'BricolageGrotesque_700Bold' },
});
