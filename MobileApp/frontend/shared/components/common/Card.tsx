// Surface card, 20px radius.
// v4 CONTRAST FIX (root cause): the card previously had NO border, so a
// white card vanished on the near-white page. Every Card now carries a
// 1px theme border — one fix here heals every screen that uses Card.
import React from 'react';
import { View, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';

/** Content card used across farmer screens. */
export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20, padding: 16, borderWidth: 1,
    shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 8, elevation: 2,
  },
});
