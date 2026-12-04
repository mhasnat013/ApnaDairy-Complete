// ShopCarousel — horizontal shop cards for the customer home ("Nearby
// shops"). Same language as ManagerCard: initial avatar, centre name,
// city. Tapping a shop opens the marketplace filtered to that city,
// the same behaviour the old home used for its shop rows.
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors } from '../../theme/colors';
import { ShopBadge } from '../common/ShopBadge';
import type { ManagerOut } from '../../types/customerModels';

interface Props {
  managers: ManagerOut[];
  onPress: (manager: ManagerOut) => void;
}

/** Horizontal nearby-shop card rail. */
export function ShopCarousel({ managers, onPress }: Props) {
  const list = Array.isArray(managers) ? managers : [];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {list.map((m, i) => {
        const name =
          typeof m?.center_name === 'string' && m.center_name ? m.center_name : 'Milk shop';
        const city = typeof m?.city === 'string' && m.city ? m.city : null;
        return (
          <Pressable key={String(m.id ?? i)} onPress={() => onPress(m)} style={styles.card}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{name.slice(0, 1).toUpperCase()}</Text>
            </View>
            <View style={styles.nameRow}>
              <Text style={styles.name} numberOfLines={1}>
                {name}
              </Text>
              <ShopBadge isVerified={m.is_verified} hasIot={m.has_iot_device} />
            </View>
            {city ? (
              <Text style={styles.city} numberOfLines={1}>
                {city}
              </Text>
            ) : null}
            <Text style={styles.view}>View shop ›</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 20, paddingVertical: 4, gap: 12 },
  card: {
    width: 180,
    backgroundColor: colors.ivory,
    borderRadius: 20,
    padding: 14,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.cream,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  avatarText: { fontSize: 20, color: colors.forest, fontFamily: 'BricolageGrotesque_700Bold' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  name: { flexShrink: 1, fontSize: 15, color: colors.ink, fontFamily: 'BricolageGrotesque_700Bold' },
  city: {
    fontSize: 13,
    color: colors.sage,
    marginTop: 2,
    fontFamily: 'BricolageGrotesque_400Regular',
  },
  view: {
    fontSize: 13,
    color: colors.forest,
    fontFamily: 'BricolageGrotesque_700Bold',
    marginTop: 8,
  },
});
