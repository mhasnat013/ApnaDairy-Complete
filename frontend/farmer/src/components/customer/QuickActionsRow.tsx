// QuickActionsRow — the four home quick actions in one row: Marketplace,
// Cart (with a live item-count badge), Orders, Rider. Same routes and
// icons as the old home quick links; only the layout changed from a
// 2x2 grid to a single 4-column row with badges.
import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme/colors';

const ACTIONS = [
  { label: 'Marketplace', icon: 'storefront-outline', route: '/(customer)/marketplace' },
  { label: 'Cart', icon: 'cart-outline', route: '/(customer)/cart' },
  { label: 'Orders', icon: 'receipt-outline', route: '/(customer)/orders' },
  { label: 'Rider', icon: 'bicycle-outline', route: '/(customer)/rider' },
] as const;

interface Props {
  cartCount: number;
  onNavigate: (route: string) => void;
}

/** Four-column quick-action row; the Cart tile shows the item count. */
export function QuickActionsRow({ cartCount, onNavigate }: Props) {
  const count = Number.isFinite(cartCount) && cartCount > 0 ? Math.floor(cartCount) : 0;
  return (
    <View style={styles.row}>
      {ACTIONS.map((action) => (
        <Pressable
          key={action.label}
          style={styles.item}
          onPress={() => onNavigate(action.route)}
        >
          <View style={styles.iconWrap}>
            <Ionicons name={action.icon as any} size={26} color={colors.forest} />
            {action.label === 'Cart' && count > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{count > 99 ? '99+' : String(count)}</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.label}>{action.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', paddingHorizontal: 20, marginTop: 16, gap: 10 },
  item: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: colors.ivory,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 14,
  },
  iconWrap: { position: 'relative' },
  badge: {
    position: 'absolute',
    top: -8,
    right: -14,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.amber,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { fontSize: 11, color: colors.ink, fontFamily: 'BricolageGrotesque_700Bold' },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.ink,
    marginTop: 6,
    textAlign: 'center',
  },
});
