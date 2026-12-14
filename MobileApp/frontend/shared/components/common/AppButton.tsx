// AppButton — THE standard button (redesign 2026-12-14): forest primary,
// amber secondary, Google blue/red/yellow/green supporting roles.
// Rectangular radius 10, gloss top highlight, pressed state darkens.
import React, { useRef } from 'react';
import { Pressable, Text, StyleSheet, ActivityIndicator, View, Animated } from 'react-native';
import { useReducedMotion } from '@shared/components/common/Animated';
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
import { useTheme } from '@shared/theme/ThemeContext';

interface Props {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'info' | 'success' | 'warning' | 'error' | 'yellow' | 'outline' | 'danger' | 'red' | 'order' | 'cart' | 'checkout' | 'pay' | 'continue';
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
    order: { bg: '#f85606', fg: '#ffffff', border: '#ffb38a' },
    cart: { bg: '#c93a3a', fg: '#ffffff', border: '#f0b3ad' },
    checkout: { bg: '#1f4d36', fg: '#ffffff', border: '#e2a93b' },
    pay: { bg: '#1a56c4', fg: '#ffffff', border: '#9db9ec' },
    continue: { bg: '#c93a3a', fg: '#ffffff', border: '#f0b3ad' },
    warning: { bg: c.warning, fg: c.primaryDeep },
    info: { bg: c.fillBlue, fg: c.white },
    success: { bg: c.fillGreen, fg: c.white },
    error: { bg: c.fillRed, fg: c.white },
    danger: { bg: c.fillRed, fg: c.white },
    outline: { bg: c.surface, fg: c.accentText, border: c.secondary }, // dark-safe: primary on deep-green surface failed contrast
  };
  const v = fills[variant] ?? fills.primary;
  const reduced = useReducedMotion();
  const pressScale = useRef(new Animated.Value(1)).current;
  const springTo = (to: number) => { if (!reduced) Animated.spring(pressScale, { toValue: to, friction: 6, tension: 220, useNativeDriver: false }).start(); };
  return (
    <AnimatedPressable
      onPress={onPress}
      onPressIn={() => springTo(0.96)}
      onPressOut={() => springTo(1)}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      style={({ pressed }) => [
        styles.base,
        size === 'sm' && styles.small,
        { backgroundColor: v.bg, borderColor: v.border ?? 'transparent', borderWidth: v.border ? 2 : 0, shadowColor: v.bg },
        variant !== 'outline' && styles.depth,
        pressed && styles.pressed,
        isDisabled && styles.dim,
        { transform: [{ scale: pressScale }] },
      ]}
    >
      <View pointerEvents="none" style={[styles.gloss, { backgroundColor: c.gloss }]} />
      {loading ? <ActivityIndicator color={v.fg} /> : (
        <View style={styles.row}>
          {leftIcon}
          <Text style={[styles.text, size === 'sm' && styles.textSmall, { color: v.fg }]}>{text}</Text>
        </View>
      )}
    </AnimatedPressable>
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
  text: { fontSize: 17, fontFamily: 'BricolageGrotesque_800ExtraBold' },
  textSmall: { fontSize: 14 },
});
