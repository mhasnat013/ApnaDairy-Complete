// Order confirmation after a successful checkout.
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Screen } from '@shared/components/common/Screen';
import { Card } from '@shared/components/common/Card';
import { AppButton } from '@shared/components/common/AppButton';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { Ionicons } from '@expo/vector-icons';
import { PictureImage } from '@shared/components/common/PictureImage';
import { DeliveryCodeCard } from '@customer/components/DeliveryCodeCard';

const STR = {
  title: { en: 'Order placed', ur: 'آرڈر مکمل ہو گیا' },
  heading: { en: 'Thank you! Order received.', ur: 'شکریہ! آپ کا آرڈر موصول ہو گیا۔' },
  bodyWithSummary: { en: 'orders placed for Rs', ur: 'آرڈرز کی کل رقم' },
  bodyFallback: { en: 'Your order has been received. The area manager will confirm shortly.', ur: 'آپ کا آرڈر موصول ہو گیا ہے۔ ایریا مینیجر جلد تصدیق کرے گا۔' },
  orderNumber: { en: 'Order number', ur: 'آرڈر نمبر' },
  track: { en: 'Track Order', ur: 'آرڈر دیکھیں' },
  viewOrders: { en: 'View Orders', ur: 'آرڈرز دیکھیں' },
  continue: { en: 'Continue Shopping', ur: 'خریداری جاری رکھیں' },
};

export default function CheckoutSuccessScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const params = useLocalSearchParams<{ orderId?: string; orderNumber?: string; count?: string; total?: string; deliveryCode?: string; fulfilment?: string }>();
  // orderId is kept only for Track Order navigation — it is never shown.
  const orderId = typeof params.orderId === 'string' ? params.orderId : '';
  // The per-customer order number from the checkout response (#1 = the
  // customer's first order ever). Shown instead of the hash id.
  const orderNumberRaw = typeof params.orderNumber === 'string' ? Number(params.orderNumber) : NaN;
  const hasOrderNumber = Number.isFinite(orderNumberRaw) && orderNumberRaw > 0;
  // Params are only trusted when actually present and numeric: the old
  // defaults ('1' / '0') fabricated "1 order placed for Rs 0.00" when this
  // screen was opened without checkout params.
  const countRaw = typeof params.count === 'string' ? Number(params.count) : NaN;
  const totalRaw = typeof params.total === 'string' ? Number(params.total) : NaN;
  const hasSummary = Number.isFinite(countRaw) && countRaw > 0 && Number.isFinite(totalRaw);

  return (
    <Screen title={t(STR.title)} backgroundColor={c.background}>
      <View style={styles.wrap}>
        <Card style={[styles.card, { backgroundColor: c.card }]}>
          <PictureImage kind="milk" seed="checkout-success" label={t(STR.title)} style={styles.picture} />
          <View style={[styles.check, { backgroundColor: c.primary, borderWidth: 3, borderColor: c.secondary }]}>
            <Ionicons name="checkmark" size={34} color={c.white} />
          </View>
          <Text style={[styles.heading, { color: c.greenText }]}>{t(STR.heading)}</Text>
          <Text style={[styles.body, { color: c.text }]}>
            {hasSummary
              ? `${countRaw} ${t(STR.bodyWithSummary)} ${totalRaw.toFixed(2)}.`
              : t(STR.bodyFallback)}
          </Text>
          {params.deliveryCode ? (
            <View style={{ width: '100%' }}>
              <DeliveryCodeCard code={params.deliveryCode} pickup={params.fulfilment === 'pickup'} />
            </View>
          ) : null}
          {hasOrderNumber ? (
            <View style={[styles.idBox, { backgroundColor: c.accentTint, borderWidth: 1, borderColor: c.sectionBorder }]}>
              <Text style={[styles.idLabel, { color: c.textMuted }]}>{t(STR.orderNumber)}</Text>
              <Text style={[styles.idValue, { color: c.text }]} selectable>Order #{orderNumberRaw}</Text>
            </View>
          ) : null}
        </Card>
        <View style={styles.cta}>
          <AppButton
            label={orderId ? t(STR.track) : t(STR.viewOrders)}
            onPress={() =>
              orderId
                ? router.replace({
                    pathname: '/(customer)/orders/track' as never,
                    params: { orderId },
                  })
                : router.replace('/(customer)/orders' as never)
            }
          />
          <View style={styles.gap} />
          <AppButton
            label={t(STR.continue)}
            variant="outline"
            onPress={() => router.replace('/(customer)/marketplace' as never)}
          />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'center' },
  card: { alignItems: 'center', paddingVertical: 20, overflow: 'hidden' },
  picture: { width: '100%', height: 150, borderRadius: 20, marginBottom: -32 },
  check: {
    width: 64, height: 64, borderRadius: 32, marginTop: 0,
    alignItems: 'center', justifyContent: 'center', marginBottom: 16,
  },
  checkMark: { fontSize: 32, fontFamily: 'BricolageGrotesque_700Bold' },
  heading: {
    fontSize: 24,
    fontFamily: 'BricolageGrotesque_700Bold', marginBottom: 10, textAlign: 'center' },
  body: { fontSize: 15, textAlign: 'center', lineHeight: 22 },
  idBox: {
    marginTop: 16, borderRadius: 16,
    padding: 12, width: '100%',
  },
  idLabel: { fontSize: 12, marginBottom: 4 },
  idValue: { fontSize: 13, fontWeight: '600' },
  cta: { marginTop: 24 },
  gap: { height: 12 },
});
