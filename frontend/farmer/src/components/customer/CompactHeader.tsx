// CompactHeader — compact customer home header: time-aware greeting,
// verification chip and the small square brand mark. No big logo, no
// tagline, no profile data dump (email/phone live on the Profile tab).
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors } from '../../theme/colors';
import { IconMark } from '../common/IconMark';
import { StatusBadge } from '../common/StatusBadge';

function greetingForHour(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

interface Props {
  name: string | null;
  isVerified: boolean;
}

/** Compact home header: square mark + "Good morning, Bilal" + chip. */
export function CompactHeader({ name, isVerified }: Props) {
  const greeting = greetingForHour(new Date().getHours());
  const firstName =
    typeof name === 'string' && name.trim() ? name.trim().split(/\s+/)[0] : '';
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <IconMark size={44} />
        <View style={styles.textCol}>
          <Text style={styles.greeting} numberOfLines={1}>
            {firstName ? `${greeting}, ${firstName}` : greeting}
          </Text>
        </View>
        <StatusBadge
          status={isVerified ? 'APPROVED' : 'PENDING'}
          label={isVerified ? 'Verified' : 'Unverified'}
        />
      </View>
      {!isVerified ? (
        <Text style={styles.hint}>Complete verification to start ordering fresh milk.</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  textCol: { flex: 1 },
  greeting: {
    fontSize: 19,
    color: colors.ink,
    fontFamily: 'BricolageGrotesque_700Bold',
  },
  hint: {
    fontSize: 13,
    color: colors.sage,
    marginTop: 8,
    fontFamily: 'BricolageGrotesque_400Regular',
  },
});
