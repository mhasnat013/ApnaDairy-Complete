// AppButton — THE standard button (redesign 2026-12-14): forest primary,
// amber secondary, Google blue/red/yellow/green supporting roles.
// Rectangular radius 10, gloss top highlight, pressed state darkens.
import React from 'react';
import { Pressable, Text, StyleSheet, ActivityIndicator, View } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';

interface Props {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'info' | 'success' | 'warning' | 'error' | 'yellow' | 'outline' | 'google' | 'danger' | 'red' | 'order' | 'cart' | 'checkout' | 'pay' | 'continue';
  size?: 'md' | 'sm';
  loading?: boolean;
  disabled?: boolean;
  leftIcon?: React.ReactNode;
}

export function AppButton({ label, onPress, variant = 'primary', size = 'md', loading, disabled, leftIcon }: Props) {
  const { colors: c } = useTheme();
  const text = typeof label === 'string' ? label : '';
  const isDisabled = disabled || loading;
  const fills: Record<string, { bg: string; fg: string; border?: string }> = {
    primary: { bg: c.primary, fg: c.onPrimary },
    secondary: { bg: c.secondary, fg: c.onSecondary },
    yellow: { bg: c.secondary, fg: c.onSecondary },
    red: { bg: '#c93a3a', fg: '#ffffff', border: '#f0b3ad' },
    // Daraz-style commerce actions (Hasnat): each action own gloss colour.
    order: { bg: '#ea580c', fg: '#ffffff', border: '#9a3412' },
    cart: { bg: '#c93a3a', fg: '#ffffff', border: '#f0b3ad' },
    checkout: { bg: '#1f4d36', fg: '#ffffff', border: '#e2a93b' },
    pay: { bg: '#1a56c4', fg: '#ffffff', border: '#9db9ec' },
    continue: { bg: '#b91c1c', fg: '#ffffff', border: '#7f1d1d' },
    warning: { bg: c.warning, fg: c.primaryDeep },
    info: { bg: c.fillBlue, fg: c.white },
    success: { bg: c.fillGreen, fg: c.white },
    error: { bg: c.fillRed, fg: c.white },
    danger: { bg: c.fillRed, fg: c.white },
    outline: { bg: '#ffffff', fg: '#1f2937', border: '#6b7280' },
    // Official Google sign-in button: white, #747775 border, #1f1f1f text.
    google: { bg: '#ffffff', fg: '#1f1f1f', border: '#747775' },
  };
  const v = fills[variant] ?? fills.primary;
  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      style={({ pressed }) => [
        styles.base,
        size === 'sm' && styles.small,
        { backgroundColor: v.bg, borderColor: v.border ?? v.bg, borderWidth: variant === 'google' ? 1 : 2, shadowColor: v.bg },
        variant === 'google' && styles.google,
        variant !== 'outline' && variant !== 'google' && styles.depth,
        pressed && styles.pressed,
        isDisabled && styles.dim,
      ]}
    >
      {loading ? <ActivityIndicator color={v.fg} /> : (
        <View style={[styles.row, variant === 'google' && styles.rowLtr]}>
          {leftIcon}
          {variant === 'google' && text.includes('Google') ? (
            <Text style={[styles.text, size === 'sm' && styles.textSmall, { color: v.fg }]}>
              {text.split('Google')[0]}
              <Text style={{ color: '#4285F4' }}>G</Text>
              <Text style={{ color: '#EA4335' }}>o</Text>
              <Text style={{ color: '#FBBC05' }}>o</Text>
              <Text style={{ color: '#4285F4' }}>g</Text>
              <Text style={{ color: '#34A853' }}>l</Text>
              <Text style={{ color: '#EA4335' }}>e</Text>
              {text.split('Google').slice(1).join('Google')}
            </Text>
          ) : (
            <Text style={[styles.text, size === 'sm' && styles.textSmall, { color: v.fg }]}>{text}</Text>
          )}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { height: 56, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, overflow: 'hidden' },
  small: { height: 40, paddingHorizontal: 14 },
  gloss: { position: 'absolute', top: 0, left: 0, right: 0, height: '38%', opacity: 0.28 },
  depth: { shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.28, shadowRadius: 6, elevation: 4 },
  pressed: { opacity: 0.88 },
  dim: { opacity: 0.5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowLtr: { flexDirection: 'row', direction: 'ltr' },
  google: { borderRadius: 28, height: 52 },
  text: { fontSize: 17, fontFamily: 'BricolageGrotesque_800ExtraBold' },
  textSmall: { fontSize: 14 },
});
