// Animations removed v1.1.8 (Hasnat): static wrappers only.
// Kept API so callers unchanged. Splash bottle + press feedback remain.
import React from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';

export function useReducedMotion(): boolean { return true; }

export function FadeSlideIn({ children, style }: {
  children: React.ReactNode; delay?: number; style?: StyleProp<ViewStyle>;
}) {
  return <View style={style}>{children}</View>;
}

export function Pulse({ children, style }: {
  children: React.ReactNode; style?: StyleProp<ViewStyle>; min?: number;
}) {
  return <View style={style}>{children}</View>;
}

export function AnimatedTabIcon({ children }: { focused: boolean; children: React.ReactNode }) {
  return <View>{children}</View>;
}
