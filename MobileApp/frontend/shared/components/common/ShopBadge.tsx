// ShopBadge — the one shared shop badge set, used everywhere a shop
// or area manager name appears (home Nearby shops, marketplace cards,
// the shop page, order cards, search results, product detail).
//
// - Verified managers show a filled blue tick (Twitter-style check).
// - Managers with an IoT device show a small "IoT" pill.
// - Neither flag renders nothing, so unverified shops without a device
//   show no badge at all. Flags come from the customer API's manager
//   objects (is_verified / has_iot_device); missing flags are treated
//   as false, so old responses render safely.
import React from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@shared/theme/ThemeContext';

interface Props {
  isVerified?: boolean | null;
  hasIot?: boolean | null;
  // Large badges for the shop page header; small everywhere else.
  size?: 'small' | 'large';
}

/** Verified tick + IoT pill for a shop / area manager. */
export function ShopBadge({ isVerified, hasIot, size = 'small' }: Props): React.JSX.Element | null {
  const { colors } = useTheme();
  if (!isVerified && !hasIot) return null;
  const iconSize = size === 'large' ? 20 : 15;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 }}>
      {isVerified ? (
        <Ionicons
          name="checkmark-circle"
          size={iconSize}
          color={colors.verifiedBlue}
          accessibilityLabel="Verified shop"
        />
      ) : null}
      {hasIot ? (
        <View
          style={{
            backgroundColor: colors.fillGreen, // white IoT label 5.02:1
            borderRadius: 999,
            paddingHorizontal: size === 'large' ? 9 : 7,
            paddingVertical: size === 'large' ? 3 : 2,
          }}
          accessibilityLabel="IoT tested shop"
        >
          <Text
            style={{
              fontFamily: 'BricolageGrotesque_700Bold',
              fontSize: size === 'large' ? 11 : 10,
              color: colors.white,
            }}
          >
            IoT
          </Text>
        </View>
      ) : null}
    </View>
  );
}
