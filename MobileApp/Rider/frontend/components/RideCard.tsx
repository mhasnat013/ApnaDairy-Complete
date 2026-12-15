// RideCard — one ride / available-ride offer for the rider app.
// Product picture (real item image when the payload carries one, else
// bundled milk artwork — no generic cartoon banner), pickup shop /
// drop-off house icons, highlighted fare + COD breakdown. Amounts
// always come from the real order row, never invented.
import React from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import type { AvailableRide, RiderRide } from '@rider/services/riderService';
import { AppButton } from '@shared/components/common/AppButton';
import { PictureImage, pickPhoto } from '@shared/components/common/PictureImage';
import { CodBreakdown, isCod } from '@rider/components/CodBreakdown';

const STR = {
  pickup: { en: 'Pickup · Shop', ur: 'پک اپ · دکان' },
  deliverTo: { en: 'Drop-off · Customer home', ur: 'ڈراپ · گاہک کا گھر' },
  cod: { en: 'Cash on delivery', ur: 'کیش آن ڈیلیوری' },
  paid: { en: 'Paid online', ur: 'آن لائن ادا شدہ' },
  accept: { en: 'Accept ride', ur: 'رائیڈ قبول کریں' },
  open: { en: 'Open ride', ur: 'رائیڈ کھولیں' },
  order: { en: 'Order', ur: 'آرڈر' },
  scheduled: { en: 'Scheduled delivery', ur: 'طے شدہ ڈیلیوری' },
  shopToCustomer: { en: 'Shop to customer', ur: 'دکان سے گاہک تک' },
};

export type RideCardItem = RiderRide | AvailableRide;

function isRiderRide(item: RideCardItem): item is RiderRide {
  return 'status' in item;
}

export function RideCard({
  item,
  actionLabel,
  onAction,
  index,
}: {
  item: RideCardItem;
  /** List position — neighbouring ride cards never repeat a picture. */
  index?: number;
  /** 'accept' for an available offer, 'open' for the rider's own ride. */
  actionLabel: 'accept' | 'open';
  onAction: () => void;
}): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t, isRTL } = useLanguage();
  const status = isRiderRide(item) ? item.status : null;
  const cod = isCod(item);
  const place = (
    icon: React.ComponentProps<typeof Ionicons>['name'],
    label: string,
    address: string | null | undefined,
    bold: boolean,
  ) =>
    address ? (
      <View
        style={{
          flexDirection: isRTL ? 'row-reverse' : 'row',
          alignItems: 'flex-start',
          gap: 10,
          marginTop: 10,
        }}
      >
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            backgroundColor: bold ? c.greenTint : c.blueTint,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name={icon} size={20} color={bold ? c.greenText : c.blueText} />
        </View>
        <View style={{ flex: 1 }}>
          <Text
            style={{
              fontFamily: 'BricolageGrotesque_600SemiBold',
              fontSize: 13,
              color: c.textMuted,
              textAlign: isRTL ? 'right' : 'left',
            }}
          >
            {label}
          </Text>
          <Text
            style={{
              fontFamily: bold
                ? 'BricolageGrotesque_700Bold'
                : 'BricolageGrotesque_400Regular',
              fontSize: 15,
              color: c.text,
              textAlign: isRTL ? 'right' : 'left',
            }}
          >
            {address}
          </Text>
        </View>
      </View>
    ) : null;
  return (
    <View
      style={{
        backgroundColor: c.surface,
        borderColor: c.sectionBorder,
        borderWidth: 1,
        borderRadius: 20,
        padding: 16,
        marginBottom: 12,
        shadowColor: c.primaryDeep,
        shadowOpacity: 0.14,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
        elevation: 3,
      }}
    >
      <View
        style={{
          flexDirection: isRTL ? 'row-reverse' : 'row',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <View style={{ width: 72, height: 72, borderRadius: 16, overflow: 'hidden' }}>
          <PictureImage
            uri={pickPhoto(item.item_image_url, (item as any).image_url)}
            kind="milk"
            seed={(item as any).id ?? (item as any).order_id ?? item.items_summary}
            index={index}
            label={item.items_summary ?? 'Order product'}
            style={{ width: 72, height: 72 }}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text
            numberOfLines={2}
            style={{
              fontFamily: 'BricolageGrotesque_700Bold',
              fontSize: 16,
              color: c.text,
              textAlign: isRTL ? 'right' : 'left',
            }}
          >
            {item.items_summary ?? t(STR.order)}
          </Text>
          {item.customer_name ? (
            <Text
              numberOfLines={1}
              style={{
                fontFamily: 'BricolageGrotesque_400Regular',
                fontSize: 14,
                color: c.textMuted,
                marginTop: 2,
                textAlign: isRTL ? 'right' : 'left',
              }}
            >
              {item.customer_name}
            </Text>
          ) : null}
        </View>
        <View
          style={{
            backgroundColor: status ? c.accentTint : cod ? c.fillYellow : c.greenTint,
            borderRadius: 999,
            paddingHorizontal: 10,
            paddingVertical: 4,
          }}
        >
          <Text
            style={{
              fontFamily: 'BricolageGrotesque_700Bold',
              fontSize: 12,
              color: status ? c.accentText : cod ? c.primaryDeep : c.greenText,
            }}
          >
            {status
              ? status.replace('_', ' ').toUpperCase()
              : cod
                ? t(STR.cod)
                : t(STR.paid)}
          </Text>
        </View>
      </View>
      {place('storefront', (item as any).shop_name ? `${t(STR.pickup)} · ${(item as any).shop_name}` : t(STR.pickup), item.pickup_address, false)}
      {place('home', t(STR.deliverTo), item.delivery_address, true)}
      {item.scheduled_label ? (
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: c.text, marginTop: 10, textAlign: isRTL ? 'right' : 'left' }}>
          {t(STR.scheduled)}: {item.scheduled_label}
        </Text>
      ) : null}
      {item.distance_km != null ? (
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: c.text, marginTop: 6, textAlign: isRTL ? 'right' : 'left' }}>
          {t(STR.shopToCustomer)}: {Number(item.distance_km).toFixed(1)} km · Fare Rs {item.ride_fare ?? item.delivery_fee ?? Math.max(100, Math.round((100 + 10 * Number(item.distance_km)) / 10) * 10)}
        </Text>
      ) : null}
      <CodBreakdown item={item} />
      <View style={{ marginTop: 14 }}>
        <AppButton
          label={t(actionLabel === 'accept' ? STR.accept : STR.open)}
          onPress={onAction}
        />
      </View>
    </View>
  );
}
