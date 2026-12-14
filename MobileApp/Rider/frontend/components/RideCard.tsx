// RideCard — one ride / available-ride offer for the rider app.
// Reuses the customer OrderStatusChip tone idea with rider-local labels;
// amounts always come from the real order row, never invented.
import React from 'react';
import { Text, View } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import type { AvailableRide, RiderRide } from '@rider/services/riderService';
import { AppButton } from '@shared/components/common/AppButton';
import { PictureImage, pickPhoto } from '@shared/components/common/PictureImage';
import { Gloss } from '@rider/components/RiderChrome';

const STR = {
  pickup: { en: 'Pickup', ur: 'پک اپ' },
  deliverTo: { en: 'Deliver to', ur: 'ڈیلیور کریں' },
  cod: { en: 'Cash on delivery', ur: 'کیش آن ڈیلیوری' },
  accept: { en: 'Accept ride', ur: 'رائیڈ قبول کریں' },
  open: { en: 'Open ride', ur: 'رائیڈ کھولیں' },
  deliveryFee: { en: 'Delivery fee', ur: 'ڈیلیوری فیس' },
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
        borderColor: c.sectionBorder,
        borderWidth: 1,
        borderRadius: 20,
        padding: 16,
        marginBottom: 12,
        shadowColor: c.primaryDeep, shadowOpacity: 0.14, shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 }, elevation: 3,
      }}
    >
      <View style={{ borderRadius: 14, overflow: 'hidden', marginBottom: 12 }}>
        <PictureImage
          uri={pickPhoto((item as any).shop_photo_url, (item as any).photo_url, (item as any).image_url)}
          kind="shop" label="Shop"
          style={{ width: '100%', height: 110 }}
        />
        <Gloss radius={14} />
      </View>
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
      {isRiderRide(item) && (item.delivery_fee != null || item.distance_km != null) ? (
        <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 6 }}>
          {item.delivery_fee != null ? `${t(STR.deliveryFee)}: Rs ${item.delivery_fee}` : ''}
          {item.delivery_fee != null && item.distance_km != null ? ' · ' : ''}
          {item.distance_km != null ? `${item.distance_km} km` : ''}
        </Text>
      ) : null}
      {/* Theme: rectangular gold button (AppButton, radius 8) — never pill. */}
      <View style={{ marginTop: 14 }}>
        <AppButton label={t(actionLabel === 'accept' ? STR.accept : STR.open)} onPress={onAction} />
      </View>
    </View>
  );
}
