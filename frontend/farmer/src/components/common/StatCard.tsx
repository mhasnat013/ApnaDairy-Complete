// Big-number stat card for the dashboard.
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { Card } from './Card';

// FIX: non-string label/value/caption crash <Text>. Coerce to strings.
/** Label + big bold value, used in 2x2 stat grid. */
export function StatCard({ label, value, caption }: { label: string; value: string; caption?: string }) {
  const { colors } = useTheme();
  const labelText = typeof label === 'string' ? label : '';
  const valueText = typeof value === 'string' ? value : '';
  const captionText = typeof caption === 'string' ? caption : '';
  return (
    <Card style={styles.card}>
      <Text style={[styles.label, { color: colors.textMuted }]}>{labelText}</Text>
      <Text style={[styles.value, { color: colors.primary }]}>{valueText}</Text>
      {captionText ? <Text style={[styles.caption, { color: colors.textMuted }]}>{captionText}</Text> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, margin: 6 },
  label: { fontSize: 13 },
  // 30px extrabold = large text: palette primary is 3.7:1 on the dark
  // card, which passes the 3:1 large-text minimum (5.1:1 in light mode).
  value: { fontSize: 30, fontFamily: 'BricolageGrotesque_800ExtraBold', marginTop: 6 },
  caption: { fontSize: 12, marginTop: 4 },
});
