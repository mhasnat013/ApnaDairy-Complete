// Order status chip — themed through ThemeContext, no emojis, no hardcoded hex.
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { statusLabel, statusTone } from '../../services/customer/orderService';

type Palette = ReturnType<typeof useTheme>['colors'];

type Tone = { bg: string; fg: string };

// Tone colors are built from the theme palette at call time (dark = true
// black background, light = bright forest + amber), never hardcoded.
export function statusColors(status: string, c: Palette): Tone {
  const s = typeof status === 'string' ? status : '';
  switch (statusTone(s)) {
    case 'warning':
      return { bg: c.amberTint, fg: c.amberDark };
    case 'accepted':
      return { bg: c.chatTint, fg: c.primary };
    case 'preparing':
      return { bg: c.surfaceAlt, fg: c.text };
    case 'info':
      return { bg: c.surfaceAlt, fg: c.verifiedBlue };
    case 'success':
      return { bg: c.successTint, fg: c.success };
    case 'danger':
      return { bg: c.dangerTint, fg: c.danger };
    default:
      return { bg: c.surfaceAlt, fg: c.textMuted };
  }
}

// Card tint for an order status: the same tone colors as the chip — the
// light tone background for the whole card and the tone foreground as its
// border — so the box matches its status pill.
export function statusCardStyle(status: string, c: Palette): {
  backgroundColor: string;
  borderColor: string;
  borderWidth: number;
} {
  const tone = statusColors(status, c);
  return { backgroundColor: tone.bg, borderColor: tone.fg, borderWidth: 1 };
}

// FIX: a non-string status falls through statusLabel to the raw value,
// which crashes <Text> when it is an object. Coerce first.
export function OrderStatusChip({ status }: { status: string }) {
  const { colors: c } = useTheme();
  const s = typeof status === 'string' ? status : '';
  const tone = statusColors(s, c);
  return (
    <View style={[styles.pill, { backgroundColor: tone.bg }]}>
      <Text style={[styles.text, { color: tone.fg }]}>{statusLabel(s)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, alignSelf: 'flex-start' },
  text: { fontSize: 12, fontFamily: 'BricolageGrotesque_700Bold' },
});
