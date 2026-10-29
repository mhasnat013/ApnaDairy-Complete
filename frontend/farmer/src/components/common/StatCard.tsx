// Big-number stat card for the dashboard.
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors } from '../../theme/colors';
import { Card } from './Card';

// FIX: non-string label/value/caption crash <Text>. Coerce to strings.
/** Label + big bold value, used in 2x2 stat grid. */
export function StatCard({ label, value, caption }: { label: string; value: string; caption?: string }) {
  const labelText = typeof label === 'string' ? label : '';
  const valueText = typeof value === 'string' ? value : '';
  const captionText = typeof caption === 'string' ? caption : '';
  return (
    <Card style={styles.card}>
      <Text style={styles.label}>{labelText}</Text>
      <Text style={styles.value}>{valueText}</Text>
      {captionText ? <Text style={styles.caption}>{captionText}</Text> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, margin: 6 },
  label: { fontSize: 13, color: colors.sage },
  value: { fontSize: 30, color: colors.forest, fontFamily: 'BricolageGrotesque_800ExtraBold', marginTop: 6 },
  caption: { fontSize: 12, color: colors.sage, marginTop: 4 },
});
