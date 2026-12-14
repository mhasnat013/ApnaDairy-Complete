// Big-number stat card for the dashboard.
import React from 'react';
import { Text, StyleSheet } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';
import { Card } from '@shared/components/common/Card';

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
      <Text style={[styles.value, { color: colors.accentText }]}>{valueText}</Text>
      {captionText ? <Text style={[styles.caption, { color: colors.textMuted }]}>{captionText}</Text> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, margin: 6 },
  label: { fontSize: 13 },
  // blueText on card: 5.52:1 light / 7.59:1 dark (primary #1f4d36 on
  // the tinted card would be only ~3.5:1).
  value: { fontSize: 30, fontFamily: 'BricolageGrotesque_800ExtraBold', marginTop: 6 },
  caption: { fontSize: 12, marginTop: 4 },
});
