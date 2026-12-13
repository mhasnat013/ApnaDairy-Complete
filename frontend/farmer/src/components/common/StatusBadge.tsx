// Small colored status pill.
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';

// FIX: a non-string status/label passed to <Text> crashes React Native
// ("Objects are not valid as a React child"). Coerce to strings first.
/** Colored pill for any status string. */
export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const { colors } = useTheme();
  const s = typeof status === 'string' ? status : '';
  const display = typeof label === 'string' && label ? label : s;
  // Yellow statuses pair amberTint with accentText (6.0:1 light /
  // 10.24:1 dark); success/danger pair their tints with the matching
  // text colour (all >=4.64:1).
  const MAP: Record<string, { bg: string; fg: string }> = {
    APPROVED: { bg: colors.successTint, fg: colors.success },
    PAID: { bg: colors.successTint, fg: colors.success },
    COMPLETED: { bg: colors.successTint, fg: colors.success },
    ACCEPTED: { bg: colors.successTint, fg: colors.success },
    ACTIVE: { bg: colors.successTint, fg: colors.success },
    RESOLVED: { bg: colors.successTint, fg: colors.success },
    PENDING: { bg: colors.amberTint, fg: colors.accentText },
    SUBMITTED: { bg: colors.amberTint, fg: colors.accentText },
    IN_REVIEW: { bg: colors.amberTint, fg: colors.accentText },
    PARTIALLY_PAID: { bg: colors.amberTint, fg: colors.accentText },
    TESTING: { bg: colors.amberTint, fg: colors.accentText },
    OFFERED: { bg: colors.amberTint, fg: colors.accentText },
    REJECTED: { bg: colors.dangerTint, fg: colors.danger },
    REFUSED: { bg: colors.dangerTint, fg: colors.danger },
    EXPIRED: { bg: colors.surfaceAlt, fg: colors.textMuted },
  };
  const c = MAP[s] ?? { bg: colors.surfaceAlt, fg: colors.textMuted };
  return (
    <View style={[styles.pill, { backgroundColor: c.bg }]}>
      <Text style={[styles.text, { color: c.fg }]}>{display}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, alignSelf: 'flex-start' },
  text: { fontSize: 12, fontFamily: 'BricolageGrotesque_700Bold' },
});
