// RideCard — one ride / available-ride offer for the rider app.
// Reuses the customer OrderStatusChip tone idea with rider-local labels;
// amounts always come from the real order row, never invented.
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { useLanguage } from '../../i18n/LanguageContext';
import type { AvailableRide, RiderRide } from '../../services/riderService';

const STR = {
  pickup: { en: 'Pickup', ur: 'پک اپ' },
  deliverTo: { en: 'Deliver to', ur: 'ڈیلیور کریں' },
  cod: { en: 'Cash on delivery', ur: 'کیش آن ڈیلیوری' },
  accept: { en: 'Accept ride', ur: 'رائیڈ قبول کریں' },
  open: { en: 'Open ride', ur: 'رائیڈ کھولیں' },
};

export type RideCardItem = RiderRide | AvailableRide;

function isRiderRide(item: RideCardItem): item is RiderRide {
  return 'status' in item;
}

export function RideCard({
  item,
  actionLabel,
  onAction,
}: {
  item: RideCardItem;
  /** 'accept' for an available offer, 'open' for the rider's own ride. */
  actionLabel: 'accept' | 'open';
  onAction: () => void;
}): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const status = isRiderRide(item) ? item.status : null;
  return (
    <View
      style={{
        backgroundColor: c.surface,
        borderColor: c.border,
        borderWidth: 1,
        borderRadius: 20,
        padding: 16,
        marginBottom: 12,
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 17, color: c.text }}>
          Rs {item.total_amount}
        </Text>
        {status ? (
          <View style={{ backgroundColor: c.accentTint, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 12, color: c.accentText }}>
              {status.replace('_', ' ').toUpperCase()}
            </Text>
          </View>
        ) : (
          <View style={{ backgroundColor: c.crimson, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
            {/* THEME 2026-12-04: chip fill is the crimson token, now amber — dark label. */}
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 12, color: c.primaryDeep }}>
              {item.payment_method === 'cod' || !item.payment_method ? t(STR.cod) : item.payment_method}
            </Text>
          </View>
        )}
      </View>
      {item.pickup_address ? (
        <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 10 }}>
          {t(STR.pickup)}: {item.pickup_address}
        </Text>
      ) : null}
      {item.delivery_address ? (
        <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.text, marginTop: 4 }}>
          {t(STR.deliverTo)}: {item.delivery_address}
        </Text>
      ) : null}
      <Pressable
        onPress={onAction}
        accessibilityRole="button"
        style={{
          marginTop: 14,
          height: 48,
          borderRadius: 999,
          backgroundColor: actionLabel === 'accept' ? c.crimson : c.primary,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 16, color: actionLabel === 'accept' ? c.primaryDeep : c.surface }}>
          {t(actionLabel === 'accept' ? STR.accept : STR.open)}
        </Text>
      </Pressable>
    </View>
  );
}
