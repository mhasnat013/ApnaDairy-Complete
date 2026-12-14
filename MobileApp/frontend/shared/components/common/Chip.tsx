// Chip — selectable/status pill in semantic roles (EN+UR label passed in).
import React from 'react';
import { Pressable, Text, StyleSheet, View } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';

export function Chip({ label, selected, onPress, tone = 'primary' }: {
  label: string; selected?: boolean; onPress?: () => void;
  tone?: 'primary' | 'info' | 'success' | 'warning' | 'error';
}) {
  const { colors: c } = useTheme();
  const tones = {
    primary: { bg: c.primary, fg: c.onPrimary, tint: c.greenTint, ink: c.greenText },
    info: { bg: c.fillBlue, fg: c.white, tint: c.infoTint, ink: c.infoText },
    success: { bg: c.fillGreen, fg: c.white, tint: c.successTint, ink: c.greenText },
    warning: { bg: c.warning, fg: c.primaryDeep, tint: c.warningTint, ink: c.warningText },
    error: { bg: c.fillRed, fg: c.white, tint: c.errorTint, ink: c.errorText },
  }[tone];
  const body = <Text style={[styles.text, { color: selected ? tones.fg : tones.ink }]}>{typeof label === 'string' ? label : ''}</Text>;
  const style = [styles.chip, { backgroundColor: selected ? tones.bg : tones.tint, borderColor: selected ? tones.bg : tones.ink }];
  return onPress
    ? <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!selected }} style={({ pressed }) => [...style, pressed && { opacity: 0.8 }]}>{body}</Pressable>
    : <View style={style}>{body}</View>;
}
const styles = StyleSheet.create({
  chip: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 8, alignSelf: 'flex-start' },
  text: { fontSize: 13, fontFamily: 'BricolageGrotesque_700Bold' },
});
