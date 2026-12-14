// Card — ivory/deep-green surface, subtle border, optional coloured
// top accent edge (forest/amber/Google roles) + soft gloss shadow.
import React from 'react';
import { View, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';
import { FadeSlideIn } from '@shared/components/common/Animated';

export function Card({ children, style, accent }: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  accent?: 'primary' | 'secondary' | 'info' | 'success' | 'warning' | 'error';
}) {
  const { colors: c } = useTheme();
  const edge = accent ? { primary: c.primary, secondary: c.secondary, info: c.info, success: c.gGreen, warning: c.warning, error: c.error }[accent] : undefined;
  return (
    <FadeSlideIn>
    <View style={[styles.card, { backgroundColor: c.card, borderColor: c.sectionBorder, shadowColor: c.shadow },
      edge ? { borderTopWidth: 4, borderTopColor: edge } : null, style]}>
      {children}
    </View>
    </FadeSlideIn>
  );
}
const styles = StyleSheet.create({
  card: { borderRadius: 20, padding: 16, borderWidth: 1, shadowOpacity: 0.08, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
});
