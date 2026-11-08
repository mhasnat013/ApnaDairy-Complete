// Malai surface card, 20px radius.
import React from 'react';
import { View, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { colors } from '../../theme/colors';
import { AnimatedPressable } from './AnimatedPressable';

/** Content card used across farmer screens. Pass onPress to make it tappable. */
export function Card({ children, style, onPress }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  if (onPress) {
    return (
      <AnimatedPressable style={[styles.card, style]} onPress={onPress}>
        {children}
      </AnimatedPressable>
    );
  }
  return <View style={[styles.card, style]}>{children}</View>;
}


const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.ivory, borderRadius: 20, padding: 16,
    shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 8, elevation: 2,
  },
});
