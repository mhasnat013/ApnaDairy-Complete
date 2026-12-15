// CodBreakdown — order price / ride fare / cash to rider, shared by
// RideCard, incoming offers and Current. Fare is backend-computed
// (Rs 100 base + Rs 10/km). The rider is ALWAYS paid in cash, never
// online: COD = order price + ride fare in cash; online product
// payment (JazzCash) covers the order price only, and the ride fare
// is still cash to the rider at the door.
import React from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';

const STR = {
  orderPrice: { en: 'Order price', ur: 'آرڈر کی قیمت' },
  rideFare: { en: 'Ride fare', ur: 'رائیڈ کا کرایہ' },
  collect: { en: 'Cash to rider (order + ride fare)', ur: 'رائیڈر کو نقد (آرڈر + رائیڈ کرایہ)' },
  paid: { en: 'Order price (paid online)', ur: 'آرڈر کی قیمت (آن لائن ادا شدہ)' },
  cashFare: { en: 'Cash to rider (ride fare)', ur: 'رائیڈر کو نقد (رائیڈ کرایہ)' },
  farePending: { en: 'Fare calculating…', ur: 'کرایہ معلوم کیا جا رہا ہے…' },
};

export interface CodFields {
  total_amount?: number | null;
  order_total?: number | null;
  delivery_fee?: number | null;
  ride_fare?: number | null;
  cash_to_collect?: number | null;
  is_cod?: boolean | null;
  payment_method?: string | null;
  distance_km?: number | null;
}

export function isCod(item: CodFields): boolean {
  if (typeof item.is_cod === 'boolean') return item.is_cod;
  return !item.payment_method || item.payment_method.toLowerCase() === 'cod';
}

export function CodBreakdown({ item }: { item: CodFields }): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t, isRTL } = useLanguage();
  const orderPrice = item.order_total ?? item.total_amount ?? 0;
  const fare = item.ride_fare ?? item.delivery_fee ?? null;
  const cod = isCod(item);
  // Cash handed to the rider: COD = order + fare; online = fare only
  // (backend cash_to_collect now carries exactly that; fall back to
  // computing it for older payloads that sent 0 for online orders).
  const collect =
    item.cash_to_collect != null && item.cash_to_collect > 0
      ? item.cash_to_collect
      : cod
        ? orderPrice + (fare ?? 0)
        : (fare ?? 0);
  const row = (label: string, value: string, bold = false) => (
    <View
      style={{
        flexDirection: isRTL ? 'row-reverse' : 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginTop: 4,
      }}
    >
      <Text
        style={{
          fontFamily: bold
            ? 'BricolageGrotesque_700Bold'
            : 'BricolageGrotesque_400Regular',
          fontSize: bold ? 16 : 14,
          color: bold ? c.text : c.textMuted,
        }}
      >
        {label}
      </Text>
      <Text
        style={{
          fontFamily: 'BricolageGrotesque_700Bold',
          fontSize: bold ? 19 : 15,
          color: bold ? c.greenText : c.text,
        }}
      >
        {value}
      </Text>
    </View>
  );
  return (
    <View
      style={{
        backgroundColor: cod ? c.greenTint : c.blueTint,
        borderColor: cod ? c.gGreen : c.gBlue,
        borderWidth: 1,
        borderRadius: 14,
        paddingHorizontal: 12,
        paddingVertical: 8,
        marginTop: 12,
      }}
    >
      <View
        style={{
          flexDirection: isRTL ? 'row-reverse' : 'row',
          alignItems: 'center',
          gap: 6,
        }}
      >
        <Ionicons name="pricetag" size={16} color={c.accentText} />
        <Text
          style={{
            fontFamily: 'BricolageGrotesque_700Bold',
            fontSize: 15,
            color: c.accentText,
          }}
        >
          {fare != null
            ? `Rs ${fare} · ${t(STR.rideFare)}${item.distance_km != null ? ` · ${item.distance_km} km` : ''}`
            : t(STR.farePending)}
        </Text>
      </View>
      {row(t(STR.orderPrice), `Rs ${orderPrice}`)}
      {row(
        t(STR.rideFare),
        fare != null ? `Rs ${fare}` : '—',
      )}
      {cod ? (
        row(t(STR.collect), `Rs ${collect}`, true)
      ) : (
        <>
          {row(t(STR.paid), `Rs ${orderPrice}`)}
          {row(t(STR.cashFare), fare != null ? `Rs ${collect}` : '—', true)}
        </>
      )}
    </View>
  );
}
