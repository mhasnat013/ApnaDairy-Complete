// Customer checkout: address selector, payment method, server-priced summary.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, Alert, Image } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Screen } from '../../../src/components/common/Screen';
import { Card } from '../../../src/components/common/Card';
import { AppButton } from '../../../src/components/common/AppButton';
import { useTheme } from '../../../src/theme/ThemeContext';
import { useLanguage } from '../../../src/i18n/LanguageContext';
import { ErrorPopup } from '../../../src/components/common/ErrorPopup';
import { pickImage } from '../../../src/utils/imagePicker';
import type { UploadFile } from '../../../src/api/b2cClient';
import {
  listAddresses,
} from '../../../src/services/customer/addressService';
import { getCart } from '../../../src/services/customer/cartService';
import { getProduct } from '../../../src/services/customer/marketplaceService';
import { checkout } from '../../../src/services/customer/checkoutService';
import { createPayment } from '../../../src/services/customer/paymentService';
import {
  calculateDeliveryFee,
  coordinatesFromAddress,
  type Coordinates,
} from '../../../src/services/deliveryFee';
import { newIdempotencyKey } from '../../../src/services/customer/orderService';
import { clearSession } from '../../../src/api/client';
import type {
  Address,
  Cart,
  PaymentMethod,
  Product,
} from '../../../src/types/customerModels';

const STR = {
  title: { en: 'Checkout', ur: 'چیک آؤٹ' },
  subtitle: { en: 'Review and place your order', ur: 'اپنا آرڈر دیکھیں اور مکمل کریں' },
  address: { en: 'Delivery address', ur: 'ڈیلیوری کا پتہ' },
  noAddress: { en: 'No saved addresses. Add one from Profile first.', ur: 'کوئی محفوظ پتہ نہیں ہے۔ پہلے پروفائل سے پتہ شامل کریں۔' },
  default: { en: 'Default', ur: 'پہلے سے منتخب' },
  // v4: pickup vs delivery. Fee = max(Rs 90, distance_km x Rs 15);
  // pickup is always Rs 0. The fee is shown in the summary before
  // Place Order; when the distance cannot be calculated the fee shows
  // as unavailable (never guessed).
  fulfilment: { en: 'Pickup or delivery', ur: 'پک اپ یا ڈیلیوری' },
  pickup: { en: 'Pickup', ur: 'پک اپ' },
  pickupHint: { en: 'Collect your order from the shop yourself — no delivery fee', ur: 'اپنا آرڈر خود دکان سے لے جائیں — کوئی ڈیلیوری فیس نہیں' },
  delivery: { en: 'Delivery', ur: 'ڈیلیوری' },
  deliveryHint: { en: 'A rider brings your order to your home', ur: 'رائیڈر آپ کا آرڈر آپ کے گھر پہنچائے گا' },
  deliveryFee: { en: 'Delivery fee', ur: 'ڈیلیوری فیس' },
  deliveryFeeUnavailable: { en: 'Not available yet', ur: 'ابھی دستیاب نہیں' },
  deliveryFeeUnavailableHint: { en: 'The shop location is not saved yet, so the distance — and the fee — cannot be calculated here. The area manager will confirm the fee with your order; nothing extra is charged at checkout.', ur: 'دکان کا مقام ابھی محفوظ نہیں ہے، اس لیے فاصلہ — اور فیس — یہاں حساب نہیں ہو سکتی۔ ایریا مینیجر آپ کے آرڈر کے ساتھ فیس کی تصدیق کرے گا؛ چیک آؤٹ پر کوئی اضافی رقم نہیں لی جائے گی۔' },
  deliveryOptions: { en: 'Delivery options', ur: 'ڈیلیوری کے طریقے' },
  now: { en: 'Now', ur: 'ابھی' },
  nowHint: { en: 'Delivered as soon as possible', ur: 'جلد از جلد پہنچایا جائے گا' },
  fast: { en: 'Fast delivery', ur: 'تیز ڈیلیوری' },
  fastHint: { en: 'Express delivery, priority handling', ur: 'ایکسپریس ڈیلیوری، ترجیحی سروس' },
  schedule: { en: 'Schedule', ur: 'وقت مقرر کریں' },
  scheduleHint: { en: 'Pick a date and time slot', ur: 'تاریخ اور وقت منتخب کریں' },
  date: { en: 'Date', ur: 'تاریخ' },
  timeSlot: { en: 'Time slot', ur: 'وقت' },
  payment: { en: 'Payment method', ur: 'ادائیگی کا طریقہ' },
  cod: { en: 'Cash on Delivery', ur: 'ڈیلیوری پر نقد ادائیگی' },
  codHint: { en: 'Pay in cash when your order arrives', ur: 'آرڈر ملنے پر نقد ادا کریں' },
  bank: { en: 'Bank Transfer', ur: 'بینک ٹرانسفر' },
  bankHint: { en: 'Attach the transfer screenshot before placing the order', ur: 'آرڈر کرنے سے پہلے ٹرانسفر کی تصویر منسلک کریں' },
  receiptTitle: { en: 'Transfer screenshot', ur: 'ٹرانسفر کی تصویر' },
  receiptHint: { en: 'Required for bank transfer. The area manager will see this screenshot with your order.', ur: 'بینک ٹرانسفر کے لیے ضروری ہے۔ ایریا مینیجر آپ کے آرڈر کے ساتھ یہ تصویر دیکھے گا۔' },
  attachReceipt: { en: 'Attach screenshot', ur: 'تصویر منسلک کریں' },
  changeReceipt: { en: 'Change screenshot', ur: 'تصویر تبدیل کریں' },
  removeReceipt: { en: 'Remove', ur: 'ہٹائیں' },
  receiptRequired: { en: 'Screenshot required', ur: 'تصویر ضروری ہے' },
  receiptRequiredBody: { en: 'Please attach your bank transfer screenshot before placing the order.', ur: 'براہ کرم آرڈر کرنے سے پہلے اپنی بینک ٹرانسفر کی تصویر منسلک کریں۔' },
  receiptAttachFailed: { en: 'Screenshot not attached', ur: 'تصویر منسلک نہیں ہوئی' },
  receiptAttachFailedBody: { en: 'Your order is placed, but the screenshot could not be attached. Please attach it from Profile → Payments.', ur: 'آپ کا آرڈر ہو گیا ہے، لیکن تصویر منسلک نہیں ہو سکی۔ براہ کرم پروفائل ← ادائیگیاں سے تصویر منسلک کریں۔' },
  card: { en: 'Card (Test Mode)', ur: 'کارڈ (ٹیسٹ موڈ)' },
  cardHint: { en: 'Demo card payment — clearly marked as test', ur: 'ڈیمو کارڈ ادائیگی — ٹیسٹ کے طور پر واضح ہے' },
  summary: { en: 'Order summary', ur: 'آرڈر کی تفصیل' },
  totalServer: { en: 'Total (server-calculated)', ur: 'کل رقم (سرور سے حساب شدہ)' },
  serverNote: { en: 'Prices are calculated by the server — never edited on device.', ur: 'قیمتیں سرور سے حساب ہوتی ہیں — ڈیوائس پر تبدیل نہیں کی جا سکتیں۔' },
  placeOrder: { en: 'Place Order', ur: 'آرڈر کریں' },
  orderComment: { en: 'Order comment', ur: 'آرڈر پر تبصرہ' },
  placing: { en: 'Placing order…', ur: 'آرڈر کیا جا رہا ہے…' },
  selectAddress: { en: 'Select address', ur: 'پتہ منتخب کریں' },
  selectAddressBody: { en: 'Please select a delivery address first.', ur: 'پہلے ڈیلیوری کا پتہ منتخب کریں۔' },
  unavailable: { en: 'Product unavailable', ur: 'مصنوعات دستیاب نہیں' },
  unavailableBody: { en: 'The product could not be loaded.', ur: 'مصنوعات لوڈ نہیں ہو سکی۔' },
  cartEmpty: { en: 'Your cart is empty', ur: 'آپ کا کارٹ خالی ہے' },
  failedLoad: { en: 'Failed to load checkout.', ur: 'چیک آؤٹ لوڈ نہیں ہو سکا۔' },
  tryAgain: { en: 'Please try again.', ur: 'براہ کرم دوبارہ کوشش کریں۔' },
};

const TIME_SLOTS = ['9 AM – 12 PM', '12 PM – 3 PM', '3 PM – 6 PM', '6 PM – 9 PM'];

// Next 3 days as schedule dates (today excluded — scheduled delivery is
// for a later day).
function nextDays(count: number): Array<{ iso: string; label: string }> {
  const days: Array<{ iso: string; label: string }> = [];
  for (let i = 1; i <= count; i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
    days.push({ iso, label });
  }
  return days;
}


// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

export default function CheckoutScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  // Direct (Order Now) mode: ?direct=1&productId=…&quantity=… from the
  // product detail screen. The cart is never read or touched; the summary
  // shows the single product (display only — the server prices at place
  // time) and Place Order sends items instead of the cart.
  const params = useLocalSearchParams<{ direct?: string; productId?: string; quantity?: string; comment?: string }>();
  const orderComment = (params.comment ?? '').trim();
  const direct = params.direct === '1' && typeof params.productId === 'string';
  const directProductId = direct ? (params.productId as string) : '';
  const directQty = Math.min(99, Math.max(1, Number(params.quantity) || 1));
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddress, setSelectedAddress] = useState<string | null>(null);
  const [payment, setPayment] = useState<PaymentMethod>('cod');
  // Bank-transfer receipt screenshot (required before placing the order).
  // Same gallery picker as verification / profile photo; compression to
  // max 500 KB happens inside b2cPostForm when the payment is created.
  const [receipt, setReceipt] = useState<UploadFile | null>(null);
  const [pickingReceipt, setPickingReceipt] = useState(false);
  const [delivery, setDelivery] = useState<'now' | 'fast' | 'schedule'>('now');
  const scheduleDates = useMemo(() => nextDays(3), []);
  const [scheduleDate, setScheduleDate] = useState(scheduleDates[0]?.iso ?? '');
  const [scheduleSlot, setScheduleSlot] = useState(TIME_SLOTS[0]);
  // v4: pickup vs delivery. Pickup is always Rs 0. A delivery fee needs
  // the distance from the SHOP to the customer's HOME:
  // - Home coordinates come from the selected address (latitude /
  //   longitude are optional on the address and null in practice — the
  //   Addresses screen never sets them).
  // - Shop coordinates do NOT exist in the app today: the customer API's
  //   ManagerOut carries only a text address (area_managers.address).
  //   Until the backend exposes shop latitude/longitude, shopCoords
  //   stays null and calculateDeliveryFee honestly reports unavailable.
  const [fulfilment, setFulfilment] = useState<'pickup' | 'delivery'>('delivery');
  const selectedAddressObj = addresses.find((a) => a.id === selectedAddress) ?? null;
  const shopCoords: Coordinates | null = null;
  // Pickup is Rs 0 with no distance; delivery quotes from the fee module
  // (null when the distance cannot be calculated — never guessed).
  const feeQuote =
    fulfilment === 'pickup'
      ? null
      : calculateDeliveryFee(shopCoords, coordinatesFromAddress(selectedAddressObj));
  const feeDistanceKm = feeQuote?.available ? feeQuote.distanceKm : null;
  const feeAmount = fulfilment === 'pickup' ? 0 : feeQuote?.available ? feeQuote.fee : null;
  const [cart, setCart] = useState<Cart | null>(null);
  const [directProduct, setDirectProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [placeError, setPlaceError] = useState<string | null>(null);
  // Idempotency key: generated ONCE per checkout session and reused across
  // retries. Only rotated after a SUCCESSFUL order, so a failed attempt
  // followed by a retry hits the same idempotency key server-side (no
  // duplicate orders on double-tap / network blips).
  const idempotencyKey = useRef(newIdempotencyKey());

  const PAYMENT_OPTIONS: Array<{ value: PaymentMethod; label: string; hint: string }> = [
    { value: 'cod', label: t(STR.cod), hint: t(STR.codHint) },
    { value: 'bank_transfer', label: t(STR.bank), hint: t(STR.bankHint) },
    { value: 'test_card', label: t(STR.card), hint: t(STR.cardHint) },
  ];

  // Delivery options. The checkout API has no delivery-slot field — it only
  // accepts `note` — so the choice is sent as a note on the order (see
  // deliveryNote below). The backend stores it on the order for the shop.
  const DELIVERY_OPTIONS = [
    { value: 'now' as const, label: t(STR.now), hint: t(STR.nowHint) },
    { value: 'fast' as const, label: t(STR.fast), hint: t(STR.fastHint) },
    { value: 'schedule' as const, label: t(STR.schedule), hint: t(STR.scheduleHint) },
  ];

  // Fulfilment choice (pickup / delivery), same radio pattern as payment.
  const FULFILMENT_OPTIONS = [
    { value: 'pickup' as const, label: t(STR.pickup), hint: t(STR.pickupHint) },
    { value: 'delivery' as const, label: t(STR.delivery), hint: t(STR.deliveryHint) },
  ];

  // Human-readable delivery choice, sent as the order note — the checkout
  // API accepts no delivery-slot field, so this is the only channel.
  // The product-detail order comment rides along in the same note.
  // v4: the fulfilment choice (pickup/delivery) and the delivery fee ride
  // the typed checkout fields (CheckoutIn + order_service) AND the note,
  // so the order record and the human-readable note always agree.
  const deliveryNote = useCallback((): string => {
    let note: string;
    if (fulfilment === 'pickup') note = 'Fulfilment: Pickup (fee Rs 0)';
    else if (feeAmount != null && feeDistanceKm != null) note = `Fulfilment: Delivery — ${feeDistanceKm.toFixed(1)} km, fee Rs ${feeAmount}`;
    else note = 'Fulfilment: Delivery (fee not calculated — shop location missing)';
    if (delivery === 'fast') note += ' | Delivery: Fast delivery (express)';
    else if (delivery === 'schedule') {
      const dateLabel = scheduleDates.find((d) => d.iso === scheduleDate)?.label ?? scheduleDate;
      note += ` | Delivery: Scheduled — ${dateLabel}, ${scheduleSlot}`;
    } else note += ' | Delivery: Now (immediate)';
    if (orderComment) note += ` | Comment: ${orderComment}`;
    return note;
  }, [fulfilment, feeAmount, feeDistanceKm, delivery, scheduleDate, scheduleSlot, scheduleDates, orderComment]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let addrs: Address[];
      if (direct) {
        const [a, product] = await Promise.all([listAddresses(), getProduct(directProductId)]);
        addrs = a;
        setDirectProduct(product);
      } else {
        const [a, summary] = await Promise.all([listAddresses(), getCart()]);
        addrs = a;
        setCart(summary);
      }
      setAddresses(addrs);
      const def = addrs.find((a) => a.is_default) ?? addrs[0];
      setSelectedAddress(def ? def.id : null);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(e instanceof Error ? e.message : t(STR.failedLoad));
    } finally {
      setLoading(false);
    }
  }, [direct, directProductId, t]);

  useEffect(() => {
    load();
  }, [load]);

  const pickReceipt = useCallback(async () => {
    setPickingReceipt(true);
    try {
      const file = await pickImage();
      if (file) setReceipt(file);
    } finally {
      setPickingReceipt(false);
    }
  }, []);

  const onPlaceOrder = useCallback(async () => {
    if (!selectedAddress) {
      Alert.alert(t(STR.selectAddress), t(STR.selectAddressBody));
      return;
    }
    // Bank transfer cannot be placed without its screenshot.
    if (payment === 'bank_transfer' && !receipt) {
      Alert.alert(t(STR.receiptRequired), t(STR.receiptRequiredBody));
      return;
    }
    if (direct) {
      if (!directProduct) {
        Alert.alert(t(STR.unavailable), t(STR.unavailableBody));
        return;
      }
    } else if (!cart || cart.total_items === 0) {
      Alert.alert(t(STR.cartEmpty), t(STR.cartEmpty));
      return;
    }
    setPlacing(true);
    try {
      const res = await checkout(
        direct
          ? { address_id: selectedAddress, payment_method: payment, note: deliveryNote(),
              fulfilment_type: fulfilment, distance_km: feeDistanceKm, delivery_fee: feeAmount,
              items: [{ product_id: directProductId, quantity: directQty }] }
          : { address_id: selectedAddress, payment_method: payment, note: deliveryNote(),
              fulfilment_type: fulfilment, distance_km: feeDistanceKm, delivery_fee: feeAmount },
        idempotencyKey.current,
      );
      const orders = res.orders ?? [];
      const first = orders[0];
      // Bank transfer: attach the same screenshot to every placed order
      // (checkout splits one order per area manager; the existing payment
      // model is one payment row per order). createPayment uploads the
      // screenshot to the private payment-receipts bucket and stores its
      // path on the payment row; the backend mirrors it onto the order.
      // A 409 means a payment already exists for that order (idempotent
      // retry) — treat it as attached. Any other failure leaves the order
      // placed; the customer can still attach the screenshot later from
      // Profile → Payments, so the order is never lost.
      if (payment === 'bank_transfer' && receipt) {
        let attachFailed = false;
        for (const o of orders) {
          try {
            await createPayment(o.id, 'bank_transfer', receipt);
          } catch (e) {
            if (e instanceof Error && /failed: 409\b/.test(e.message)) continue;
            attachFailed = true;
          }
        }
        if (attachFailed) {
          Alert.alert(t(STR.receiptAttachFailed), t(STR.receiptAttachFailedBody));
        }
      }
      // Rotate the key now that the order is placed — the next checkout
      // session needs a fresh key.
      idempotencyKey.current = newIdempotencyKey();
      router.replace({
        pathname: '/(customer)/checkout/success' as never,
        params: {
          orderId: first ? first.id : '',
          orderNumber: first?.order_number != null ? String(first.order_number) : '',
          count: String(orders.length),
          total: String(orders.reduce((s, o) => s + (o.total_amount ?? 0), 0)),
        },
      });
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setPlaceError(e instanceof Error ? e.message : t(STR.tryAgain));
    } finally {
      setPlacing(false);
    }
  }, [selectedAddress, payment, receipt, cart, direct, directProduct, directProductId, directQty, deliveryNote, orderComment, t]);

  // Delivery-fee rows for the order summary, shown BEFORE Place Order in
  // both cart and direct mode. Pickup is Rs 0; a delivery fee shows with
  // its distance; an uncomputable fee says so honestly (never guessed).
  // The fee is NOT added to the server total here — the server prices the
  // order and does not know the fee until the backend patch lands.
  const feeRows = (
    <>
      <View style={styles.lineRow}>
        <Text style={[styles.lineName, { color: c.text }]}>
          {t(STR.deliveryFee)}
          {fulfilment === 'delivery' && feeDistanceKm != null ? ` (${feeDistanceKm.toFixed(1)} km)` : ''}
        </Text>
        <Text style={[styles.lineAmount, { color: c.text }]}>
          {feeAmount != null
            ? `Rs ${feeAmount}`
            : t(STR.deliveryFeeUnavailable)}
        </Text>
      </View>
      {fulfilment === 'delivery' && feeAmount == null ? (
        <Text style={[styles.muted, { color: c.textMuted }]}>{t(STR.deliveryFeeUnavailableHint)}</Text>
      ) : null}
    </>
  );

  if (loading) {
    return (
      <Screen title={t(STR.title)} backgroundColor={c.background}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={c.success} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen title={t(STR.title)} subtitle={t(STR.subtitle)} backgroundColor={c.background}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>

        <Text style={[styles.sectionTitle, { color: c.text }]}>{t(STR.address)}</Text>
        {addresses.length === 0 ? (
          <Card>
            <Text style={[styles.muted, { color: c.textMuted }]}>{t(STR.noAddress)}</Text>
          </Card>
        ) : (
          addresses.map((a) => {
            const active = a.id === selectedAddress;
            return (
              <Pressable key={a.id} onPress={() => setSelectedAddress(a.id)}>
                <Card style={[styles.addrCard, active && { borderWidth: 2, borderColor: c.primary }]}>
                  <View style={styles.row}>
                    <View style={[styles.radio, { borderColor: c.textMuted }, active && { borderColor: c.primary }]}>
                      {active ? <View style={[styles.radioDot, { backgroundColor: c.primary }]} /> : null}
                    </View>
                    <View style={styles.flex}>
                      <Text style={[styles.addrLabel, { color: c.text }]}>
                        {a.label}
                        {a.is_default ? ` (${t(STR.default)})` : ''}
                      </Text>
                      <Text style={[styles.addrText, { color: c.text }]}>
                        {a.recipient_name} — {a.phone}
                      </Text>
                      <Text style={[styles.addrText, { color: c.text }]}>
                        {a.address_line}, {a.city}
                      </Text>
                    </View>
                  </View>
                </Card>
              </Pressable>
            );
          })
        )}

        <Text style={[styles.sectionTitle, { color: c.text }]}>{t(STR.fulfilment)}</Text>
        {FULFILMENT_OPTIONS.map((opt) => {
          const active = fulfilment === opt.value;
          return (
            <Pressable key={opt.value} onPress={() => setFulfilment(opt.value)}>
              <Card style={[styles.addrCard, active && { borderWidth: 2, borderColor: c.primary }]}>
                <View style={styles.row}>
                  <View style={[styles.radio, { borderColor: c.textMuted }, active && { borderColor: c.primary }]}>
                    {active ? <View style={[styles.radioDot, { backgroundColor: c.primary }]} /> : null}
                  </View>
                  <View style={styles.flex}>
                    <Text style={[styles.addrLabel, { color: c.text }]}>{opt.label}</Text>
                    <Text style={[styles.muted, { color: c.textMuted }]}>{opt.hint}</Text>
                  </View>
                </View>
              </Card>
            </Pressable>
          );
        })}

        <Text style={[styles.sectionTitle, { color: c.text }]}>{t(STR.deliveryOptions)}</Text>
        {DELIVERY_OPTIONS.map((opt) => {
          const active = delivery === opt.value;
          const content = (
            <View style={styles.row}>
              {/* THEME 2026-12-09: text on the deep-green selected card is
                  c.white (white in BOTH modes); c.card is deep green in
                  dark mode and unreadable here. */}
              <View style={[styles.radio, { borderColor: active ? c.white : c.textMuted }, active && { borderColor: c.white }]}>
                {active ? <View style={[styles.radioDot, { backgroundColor: c.white }]} /> : null}
              </View>
              <View style={styles.flex}>
                <Text style={[styles.addrLabel, { color: active ? c.white : c.text }]}>{opt.label}</Text>
                <Text style={[styles.muted, { color: active ? c.white : c.textMuted }]}>{opt.hint}</Text>
              </View>
            </View>
          );
          return (
            <Pressable key={opt.value} onPress={() => setDelivery(opt.value)}>
              {active ? (
                <View style={[styles.addrCard, styles.optActive, { backgroundColor: c.primaryDeep }]}>{content}</View>
              ) : (
                <Card style={styles.addrCard}>{content}</Card>
              )}
            </Pressable>
          );
        })}
        {delivery === 'schedule' ? (
          <Card>
            <Text style={[styles.subLabel, { color: c.text }]}>{t(STR.date)}</Text>
            <View style={styles.chipRow}>
              {scheduleDates.map((d) => {
                const active = scheduleDate === d.iso;
                return (
                  <Pressable
                    key={d.iso}
                    onPress={() => setScheduleDate(d.iso)}
                    style={[styles.chip, { backgroundColor: c.surface, borderColor: c.border }, active && { backgroundColor: c.accent, borderColor: c.accent }]}
                  >
                    <Text style={[styles.chipText, { color: c.text }, active && { color: c.primaryDeep }]}>{d.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={[styles.subLabel, { color: c.text }]}>{t(STR.timeSlot)}</Text>
            <View style={styles.chipRow}>
              {TIME_SLOTS.map((slot) => {
                const active = scheduleSlot === slot;
                return (
                  <Pressable
                    key={slot}
                    onPress={() => setScheduleSlot(slot)}
                    style={[styles.chip, { backgroundColor: c.surface, borderColor: c.border }, active && { backgroundColor: c.accent, borderColor: c.accent }]}
                  >
                    <Text style={[styles.chipText, { color: c.text }, active && { color: c.primaryDeep }]}>{slot}</Text>
                  </Pressable>
                );
              })}
            </View>
          </Card>
        ) : null}

        <Text style={[styles.sectionTitle, { color: c.text }]}>{t(STR.payment)}</Text>
        {PAYMENT_OPTIONS.map((opt) => {
          const active = payment === opt.value;
          return (
            <Pressable key={opt.value} onPress={() => setPayment(opt.value)}>
              <Card style={[styles.addrCard, active && { borderWidth: 2, borderColor: c.primary }]}>
                <View style={styles.row}>
                  <View style={[styles.radio, { borderColor: c.textMuted }, active && { borderColor: c.primary }]}>
                    {active ? <View style={[styles.radioDot, { backgroundColor: c.primary }]} /> : null}
                  </View>
                  <View style={styles.flex}>
                    <Text style={[styles.addrLabel, { color: c.text }]}>{opt.label}</Text>
                    <Text style={[styles.muted, { color: c.textMuted }]}>{opt.hint}</Text>
                  </View>
                </View>
              </Card>
            </Pressable>
          );
        })}

        {payment === 'bank_transfer' ? (
          <Card>
            <Text style={[styles.addrLabel, { color: c.text }]}>{t(STR.receiptTitle)}</Text>
            <Text style={[styles.muted, { color: c.textMuted }]}>{t(STR.receiptHint)}</Text>
            {receipt ? (
              <>
                <Image source={{ uri: receipt.uri }} style={styles.receiptPreview} resizeMode="contain" />
                <View style={styles.receiptRow}>
                  <View style={styles.receiptBtn}>
                    <AppButton
                      label={t(STR.changeReceipt)}
                      variant="outline"
                      onPress={pickReceipt}
                      loading={pickingReceipt}
                    />
                  </View>
                  <View style={styles.receiptBtn}>
                    <AppButton
                      label={t(STR.removeReceipt)}
                      variant="danger"
                      onPress={() => setReceipt(null)}
                    />
                  </View>
                </View>
              </>
            ) : (
              <View style={styles.receiptAttach}>
                <AppButton
                  label={t(STR.attachReceipt)}
                  variant="outline"
                  onPress={pickReceipt}
                  loading={pickingReceipt}
                />
              </View>
            )}
          </Card>
        ) : null}

        <Text style={[styles.sectionTitle, { color: c.text }]}>{t(STR.summary)}</Text>
        <Card>
          {direct ? (
            directProduct ? (
              <>
                <View style={styles.lineRow}>
                  <Text style={[styles.lineName, { color: c.text }]}>
                    {directProduct.name} × {directQty}
                  </Text>
                  <Text style={[styles.lineAmount, { color: c.text }]}>
                    Rs {(((directProduct.final_price ?? directProduct.price) ?? 0) * directQty).toFixed(2)}
                  </Text>
                </View>
                {orderComment ? (
                  <Text style={[styles.muted, { color: c.text }]}>
                    {t(STR.orderComment)}: {orderComment}
                  </Text>
                ) : null}
                {feeRows}
                <View style={[styles.divider, { backgroundColor: c.line }]} />
                <View style={styles.lineRow}>
                  <Text style={[styles.totalLabel, { color: c.text }]}>{t(STR.totalServer)}</Text>
                  <Text style={[styles.totalAmount, { color: c.success }]}>
                    Rs {(((directProduct.final_price ?? directProduct.price) ?? 0) * directQty).toFixed(2)}
                  </Text>
                </View>
                <Text style={[styles.muted, { color: c.textMuted }]}>{t(STR.serverNote)}</Text>
              </>
            ) : null
          ) : (
            <>
              {(cart?.items ?? []).map((it, i) => (
                <View key={i} style={styles.lineRow}>
                  <Text style={[styles.lineName, { color: c.text }]}>
                    {it.product_name} × {it.quantity}
                  </Text>
                  <Text style={[styles.lineAmount, { color: c.text }]}>Rs {it.line_total.toFixed(2)}</Text>
                </View>
              ))}
              {feeRows}
              <View style={[styles.divider, { backgroundColor: c.line }]} />
              <View style={styles.lineRow}>
                <Text style={[styles.totalLabel, { color: c.text }]}>{t(STR.totalServer)}</Text>
                <Text style={[styles.totalAmount, { color: c.success }]}>Rs {(cart?.total_amount ?? 0).toFixed(2)}</Text>
              </View>
              <Text style={[styles.muted, { color: c.textMuted }]}>{t(STR.serverNote)}</Text>
            </>
          )}
        </Card>

        <View style={styles.cta}>
          <AppButton
            label={placing ? t(STR.placing) : t(STR.placeOrder)}
            onPress={onPlaceOrder}
            loading={placing}
            disabled={!selectedAddress || (payment === 'bank_transfer' && !receipt) || (direct ? !directProduct : (cart?.total_items ?? 0) === 0)}
          />
        </View>
        <ErrorPopup
          visible={!!error}
          message={error}
          onClose={() => setError(null)}
          onRetry={load}
        />
        <ErrorPopup
          visible={!!placeError}
          message={placeError}
          onClose={() => setPlaceError(null)}
        />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: 32 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  sectionTitle: {
    fontSize: 18,
    fontFamily: 'BricolageGrotesque_700Bold', marginTop: 24, marginBottom: 12 },
  addrCard: { marginBottom: 10 },
  optActive: { borderRadius: 12, padding: 16, marginBottom: 10 },
  subLabel: { fontSize: 14, fontFamily: 'BricolageGrotesque_700Bold', marginTop: 8, marginBottom: 8 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  chip: {
    borderRadius: 8, paddingHorizontal: 14, paddingVertical: 8,
    borderWidth: 1, minHeight: 36,
  },
  chipText: { fontSize: 13, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  flex: { flex: 1 },
  radio: {
    width: 22, height: 22, borderRadius: 11, borderWidth: 2,
    marginRight: 12, marginTop: 2,
    alignItems: 'center', justifyContent: 'center',
  },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  addrLabel: { fontSize: 16, fontFamily: 'BricolageGrotesque_700Bold' },
  addrText: { fontSize: 14, marginTop: 2 },
  muted: { fontSize: 13, marginTop: 4 },
  lineRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  lineName: { fontSize: 14, flex: 1 },
  lineAmount: { fontSize: 14, fontWeight: '600' },
  divider: { height: 1, marginVertical: 10 },
  totalLabel: { fontSize: 16, fontFamily: 'BricolageGrotesque_700Bold' },
  totalAmount: { fontSize: 18, fontFamily: 'BricolageGrotesque_700Bold' },
  cta: { marginTop: 24 },
  receiptPreview: { width: '100%', height: 200, borderRadius: 12, marginTop: 12, backgroundColor: '#00000010' },
  receiptRow: { flexDirection: 'row', gap: 12, marginTop: 12 },
  receiptBtn: { flex: 1 },
  receiptAttach: { marginTop: 12 },
});
