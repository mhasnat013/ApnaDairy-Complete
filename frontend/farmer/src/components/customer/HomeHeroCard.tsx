// HomeHeroCard — green-gradient banner for the customer home: one strong
// visual with a freshness badge and a single call to action. The badge
// text comes from real feed data (milk batches with an AI test today);
// when none was tested today it falls back to generic copy, never a
// made-up count.
import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme/colors';
import { gradientBackground } from '../../theme/gradient';

interface Props {
  testedToday: number;
  onShopPress: () => void;
}

/** Hero banner: headline + badge + Shop fresh milk. The headline only
 *  claims "today" when at least one batch was AI-tested today; with
 *  none tested it falls back to a generic headline, like the badge. */
export function HomeHeroCard({ testedToday, onShopPress }: Props) {
  const count = Number.isFinite(testedToday) && testedToday > 0 ? Math.floor(testedToday) : 0;
  const badge =
    count > 0
      ? `${count} ${count === 1 ? 'batch' : 'batches'} AI-tested today`
      : 'AI-tested fresh milk';
  const title = count > 0 ? 'Fresh milk, AI-tested today' : 'Fresh milk, AI-tested';
  return (
    <View style={[styles.card, gradientBackground]}>
      <View style={styles.badge}>
        <Text style={styles.badgeText}>{badge}</Text>
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.sub}>Pure milk from nearby shops, checked before it reaches you.</Text>
      <Pressable style={styles.cta} onPress={onShopPress}>
        <Text style={styles.ctaText}>Shop fresh milk</Text>
        <Ionicons name="arrow-forward" size={16} color={colors.forestDeep} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    padding: 18,
    marginHorizontal: 20,
    marginTop: 16,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.amber,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeText: {
    fontSize: 12,
    color: colors.ink,
    fontFamily: 'BricolageGrotesque_700Bold',
  },
  title: {
    fontSize: 22,
    color: colors.cream,
    fontFamily: 'BricolageGrotesque_700Bold',
    marginTop: 12,
  },
  sub: {
    fontSize: 14,
    color: colors.line,
    fontFamily: 'BricolageGrotesque_400Regular',
    marginTop: 6,
    lineHeight: 20,
  },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: colors.amber,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 14,
    gap: 6,
  },
  ctaText: {
    fontSize: 14,
    color: colors.ink,
    fontFamily: 'BricolageGrotesque_700Bold',
  },
});
