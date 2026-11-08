// Order status chip — theme colors, no emojis.
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors } from '../../../src/theme/colors';
import { statusLabel, statusTone } from '../../../src/services/customer/orderService';

const TONE: Record<string, { bg: string; fg: string }> = {
  warning: { bg: colors.amberTint, fg: colors.amberDark },
  accepted: { bg: colors.chatTint, fg: colors.forest },
  preparing: { bg: colors.line, fg: colors.ink },
  info: { bg: '#dbe9f4', fg: '#1d5c8a' },
  success: { bg: '#dcefe3', fg: colors.success },
  danger: { bg: colors.dangerTint, fg: colors.danger },
  muted: { bg: '#e8e2d2', fg: colors.sage },
};

// Card tint for an order status: the same tone colors as the chip — the
// light tone background for the whole card and the tone foreground as its
// border — so the box matches its status pill without any new hex values.
export function statusColors(status: string): { bg: string; fg: string } {
  const s = typeof status === 'string' ? status : '';
  return TONE[statusTone(s)] ?? TONE.muted;
}

export function statusCardStyle(status: string): {
  backgroundColor: string;
  borderColor: string;
  borderWidth: number;
} {
  const c = statusColors(status);
  return { backgroundColor: c.bg, borderColor: c.fg, borderWidth: 1 };
}

// FIX: a non-string status falls through statusLabel to the raw value,
// which crashes <Text> when it is an object. Coerce first.
export function OrderStatusChip({ status }: { status: string }) {
  const s = typeof status === 'string' ? status : '';
  const c = TONE[statusTone(s)] ?? TONE.muted;
  return (
    <View style={[styles.pill, { backgroundColor: c.bg }]}>
      <Text style={[styles.text, { color: c.fg }]}>{statusLabel(s)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, alignSelf: 'flex-start' },
  text: { fontSize: 12, fontFamily: 'BricolageGrotesque_700Bold' },
});
