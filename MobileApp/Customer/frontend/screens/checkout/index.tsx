// Customer checkout: address selector, payment method, server-priced summary.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppImage } from '@shared/components/common/AppImage';
import { productImageFor } from '@customer/components/productImages';
import { View, Text, TextInput, StyleSheet, ScrollView, Pressable, ActivityIndicator } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Screen } from '@shared/components/common/Screen';
import { Card } from '@shared/components/common/Card';
import { AppButton } from '@shared/components/common/AppButton';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { pickImage } from '@shared/utils/imagePicker';
import type { UploadFile } from '@shared/api/b2cClient';
import {
  createAddress,
  listAddresses,
} from '@customer/services/addressService';
import { getMyProfile } from '@customer/services/authService';
import { getCart } from '@customer/services/cartService';
import { getProduct } from '@customer/services/marketplaceService';
import { checkout, getDeliveryQuote, type DeliveryQuote } from '@customer/services/checkoutService';
import { getCustomerCoordinates, openLocationSettings } from '@customer/services/customerLocationService';
import { createPayment } from '@customer/services/paymentService';
import {
  coordinatesFromAddress,
  type Coordinates,
} from '@customer/services/deliveryFee';
import { newIdempotencyKey } from '@customer/services/orderService';
import { clearSession } from '@shared/api/client';
import type {
  Address,
  Cart,
  PaymentMethod,
  Product,
} from '@customer/types/customerModels';

// Ink label on yellow fills (Google yellow #e2a93b) — same in both modes;
// the palette contract has no ink token, so this local const is the label colour.
const INK = '#14231a';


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
  deliveryFeeUnavailableHint: { en: 'The fee cannot be calculated here yet. The area manager will confirm the fee with your order; nothing extra is charged at checkout.', ur: 'فیس یہاں ابھی حساب نہیں ہو سکتی۔ ایریا مینیجر آپ کے آرڈر کے ساتھ فیس کی تصدیق کرے گا؛ چیک آؤٹ پر کوئی اضافی رقم نہیں لی جائے گی۔' },
  estimated: { en: 'estimated', ur: 'تخمینی' },
  feeQuoting: { en: 'Calculating delivery fee…', ur: 'ڈیلیوری فیس حساب ہو رہی ہے…' },
  locationNeeded: { en: 'Your location is needed to calculate the delivery fee.', ur: 'ڈیلیوری فیس کے حساب کے لیے آپ کی لوکیشن درکار ہے۔' },
  useMyLocation: { en: 'Use my current location', ur: 'میری موجودہ لوکیشن استعمال کریں' },
  deliverCurrent: { en: 'Deliver to my current location', ur: 'میری موجودہ لوکیشن پر ڈیلیور کریں' },
  currentLocation: { en: 'Current location', ur: 'موجودہ لوکیشن' },
  locationDenied: { en: 'Location permission was not given, so the fee cannot be calculated. The area manager will confirm the fee.', ur: 'لوکیشن کی اجازت نہیں ملی، اس لیے فیس حساب نہیں ہو سکتی۔ ایریا مینیجر فیس کی تصدیق کرے گا۔' },
  locationBlocked: { en: 'Location is blocked for this app. Open Settings to allow it, or the area manager will confirm the fee.', ur: 'اس ایپ کے لیے لوکیشن بند ہے۔ اجازت کے لیے سیٹنگز کھولیں، ورنہ ایریا مینیجر فیس کی تصدیق کرے گا۔' },
  locationServicesOff: { en: 'Device location (GPS) is off, so the fee cannot be calculated. Turn it on, or the area manager will confirm the fee.', ur: 'ڈیوائس لوکیشن (GPS) بند ہے، اس لیے فیس حساب نہیں ہو سکتی۔ اسے آن کریں، ورنہ ایریا مینیجر فیس کی تصدیق کرے گا۔' },
  openSettings: { en: 'Open Settings', ur: 'سیٹنگز کھولیں' },
  itemsSubtotal: { en: 'Items subtotal', ur: 'اشیاء کی رقم' },
  totalToPayCod: { en: 'Total to pay on delivery', ur: 'ڈیلیوری پر ادا کرنے والی کل رقم' },
  totalWithFee: { en: 'Total (including delivery fee)', ur: 'کل رقم (ڈیلیوری فیس شامل)' },
  totalPlusFeeTbc: { en: 'Total + delivery fee (to be confirmed)', ur: 'کل رقم + ڈیلیوری فیس (تصدیق باقی)' },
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
  codHint: { en: 'Pay order price + ride fare in cash to the rider', ur: 'آرڈر کی قیمت + رائیڈ کرایہ رائیڈر کو نقد ادا کریں' },
  bank: { en: 'JazzCash (Online)', ur: 'جاز کیش (آن لائن)' },
  bankHint: { en: 'Pay the order price online (receipt + sender details). Ride fare is cash to the rider.', ur: 'آرڈر کی قیمت آن لائن ادا کریں (رسید + بھیجنے والے کی تفصیل)۔ رائیڈ کرایہ رائیڈر کو نقد ہے۔' },
  cashCod: { en: 'Cash to rider (order + ride fare)', ur: 'رائیڈر کو نقد (آرڈر + رائیڈ کرایہ)' },
  orderPayOnline: { en: 'Order price (pay online)', ur: 'آرڈر کی قیمت (آن لائن ادا کریں)' },
  cashFare: { en: 'Cash to rider (ride fare)', ur: 'رائیڈر کو نقد (رائیڈ کرایہ)' },
  receiptTitle: { en: 'JazzCash receipt', ur: 'جاز کیش رسید' },
  receiptHint: { en: 'Payment stays pending until the area manager verifies this receipt.', ur: 'ایریا مینیجر کی تصدیق تک ادائیگی زیر التوا رہے گی۔' },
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
  const [sender, setSender] = useState({ sender_name: '', sender_number: '', sender_amount: '', sender_account: '', tracking_id: '' });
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
  // Rider v2 delivery fee: the SERVER quotes it
  // (POST /checkout/delivery-quote) from the customer's coordinates —
  // saved address lat/lng first, else the device's current position
  // (expo-location, with permission). No coordinates / no manager id /
  // basis 'unavailable' / endpoint 404-503 => honest "manager will
  // confirm the fee", never a guessed fee.
  const [deviceCoords, setDeviceCoords] = useState<Coordinates | null>(null);
  const [locationState, setLocationState] = useState<'idle' | 'asking' | 'denied' | 'blocked' | 'services_off' | 'unavailable'>('idle');
  const addressCoords = coordinatesFromAddress(selectedAddressObj);
  const customerCoords: Coordinates | null = addressCoords ?? deviceCoords;
  const [quote, setQuote] = useState<DeliveryQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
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

  // Shop for the quote: direct product's manager, else the cart items'
  // manager when the payload carries one. Unknown/mixed => no quote
  // call (coordinates still go with checkout for the server).
  const quoteManagerId: string | null = direct
    ? (directProduct?.manager?.id ?? null)
    : (() => {
        const ids = new Set(
          (cart?.items ?? [])
            .map((it) => it.manager_id ?? it.area_manager_id ?? null)
            .filter((v): v is string => !!v),
        );
        return ids.size === 1 ? [...ids][0] : null;
      })();

  const captureLocation = useCallback(async () => {
    setLocationState('asking');
    const res = await getCustomerCoordinates();
    if (res.ok) {
      setDeviceCoords(res.coords);
      setLocationState('idle');
    } else {
      // 'blocked' = permanent denial (Settings is the only way back);
      // 'services_off' = GPS toggle off. Both render honestly below.
      setLocationState(res.reason);
    }
  }, []);

  // Order to live/current location (2026-12-14): capture GPS, save it
  // as a "Current location" address (counts in the 4 saved cap), select
  // it — rider destination pin + fee quote then use real coordinates.
  const [savingCurrent, setSavingCurrent] = useState(false);
  const deliverToCurrentLocation = useCallback(async () => {
    setSavingCurrent(true);
    try {
      const res = await getCustomerCoordinates();
      if (!res.ok) {
        setLocationState(res.reason);
        return;
      }
      setDeviceCoords(res.coords);
      const profile = await getMyProfile().catch(() => null);
      const template = addresses[0];
      const name =
        [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') ||
        template?.recipient_name ||
        'Customer';
      const created = await createAddress({
        label: 'Current location',
        recipient_name: name,
        phone: profile?.phone ?? template?.phone ?? '',
        address_line: `Current location (${res.coords.latitude.toFixed(5)}, ${res.coords.longitude.toFixed(5)})`,
        city: template?.city ?? 'Islamabad',
        latitude: res.coords.latitude,
        longitude: res.coords.longitude,
        is_default: false,
      });
      setAddresses((prev) => [created, ...prev]);
      setSelectedAddress(created.id);
      setFulfilment('delivery');
    } catch (e) {
      setPlaceError(e instanceof Error ? e.message : 'Could not save your current location. Please try again.');
    } finally {
      setSavingCurrent(false);
    }
  }, [addresses]);

  // Delivery selected + no saved coordinates: ask for the current
  // position once (the button below retries after a denial).
  const askedLocationRef = useRef(false);
  useEffect(() => {
    if (fulfilment !== 'delivery' || addressCoords || deviceCoords) return;
    if (askedLocationRef.current) return;
    askedLocationRef.current = true;
    void captureLocation();
  }, [fulfilment, addressCoords, deviceCoords, captureLocation]);

  // Quote whenever delivery + coordinates + shop are known.
  useEffect(() => {
    if (fulfilment !== 'delivery' || !customerCoords || !quoteManagerId) {
      setQuote(null);
      setQuoting(false);
      return;
    }
    let alive = true;
    setQuote(null); // never place/show a stale fee while re-quoting
    setQuoting(true);
    getDeliveryQuote(quoteManagerId, customerCoords.latitude, customerCoords.longitude)
      .then((q) => { if (alive) setQuote(q); })
      .catch(() => {
        // 404/503 = backend quote not deployed yet: degrade honestly.
        if (alive) setQuote({ distance_km: null, delivery_fee: null, basis: 'unavailable' });
      })
      .finally(() => { if (alive) setQuoting(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fulfilment, customerCoords?.latitude, customerCoords?.longitude, quoteManagerId]);

  const feeDistanceKm =
    fulfilment === 'delivery' && quote && quote.basis !== 'unavailable'
      ? quote.distance_km
      : null;
  const feeAmount =
    fulfilment === 'pickup'
      ? 0
      : quote && quote.basis !== 'unavailable'
        ? quote.delivery_fee
        : null;

  const PAYMENT_OPTIONS: Array<{ value: PaymentMethod; label: string; hint: string }> = [
    { value: 'cod', label: t(STR.cod), hint: t(STR.codHint) },
    { value: 'jazzcash', label: t(STR.bank), hint: t(STR.bankHint) },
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
    else note = 'Fulfilment: Delivery (fee to be confirmed by manager)';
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
    if (quoting) return; // fee not settled yet
    if (!selectedAddress) {
      setPlaceError(`${t(STR.selectAddress)} — ${t(STR.selectAddressBody)}`);
      return;
    }
    // Bank transfer cannot be placed without its screenshot.
    if (payment === 'jazzcash' && (!receipt || Object.values(sender).some((v) => !v.trim()))) {
      setPlaceError(`${t(STR.receiptRequired)} — ${t(STR.receiptRequiredBody)}`);
      return;
    }
    if (direct) {
      if (!directProduct) {
        setPlaceError(`${t(STR.unavailable)} — ${t(STR.unavailableBody)}`);
        return;
      }
    } else if (!cart || cart.total_items === 0) {
      setPlaceError(t(STR.cartEmpty));
      return;
    }
    setPlacing(true);
    try {
      const res = await checkout(
        direct
          ? { address_id: selectedAddress, payment_method: payment, note: deliveryNote(),
              fulfilment_type: fulfilment,
              // Coordinates go to the server, which computes distance/fee
              // itself; client-quoted fee fields stay null for delivery.
              latitude: fulfilment === 'delivery' ? customerCoords?.latitude ?? null : null,
              longitude: fulfilment === 'delivery' ? customerCoords?.longitude ?? null : null,
              // Quoted values ride as the server's fallback: it recomputes
              // from shop+address pins when it can, and keeps these when
              // only the device pin was known — so the stored fee matches
              // the fee shown here instead of dropping to manager-confirm.
              distance_km: fulfilment === 'delivery' ? feeDistanceKm : null,
              delivery_fee: fulfilment === 'pickup' ? 0 : feeAmount,
              delivery_timing: delivery,
              scheduled_date: delivery === 'schedule' ? scheduleDate : null,
              scheduled_time_slot: delivery === 'schedule' ? scheduleSlot : null,
              items: [{ product_id: directProductId, quantity: directQty }] }
          : { address_id: selectedAddress, payment_method: payment, note: deliveryNote(),
              fulfilment_type: fulfilment,
              latitude: fulfilment === 'delivery' ? customerCoords?.latitude ?? null : null,
              longitude: fulfilment === 'delivery' ? customerCoords?.longitude ?? null : null,
              distance_km: fulfilment === 'delivery' ? feeDistanceKm : null,
              delivery_fee: fulfilment === 'pickup' ? 0 : feeAmount,
              delivery_timing: delivery,
              scheduled_date: delivery === 'schedule' ? scheduleDate : null,
              scheduled_time_slot: delivery === 'schedule' ? scheduleSlot : null },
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
      if (payment === 'jazzcash' && receipt) {
        let attachFailed = false;
        for (const o of orders) {
          try {
            await createPayment(o.id, 'jazzcash', receipt, sender);
          } catch (e) {
            if (e instanceof Error && /failed: 409\b/.test(e.message)) continue;
            attachFailed = true;
          }
        }
        if (attachFailed) {
          setPlaceError(`${t(STR.receiptAttachFailed)} — ${t(STR.receiptAttachFailedBody)}`);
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
          // Unified code (pickup + delivery) so success shows it at once.
          deliveryCode: first?.delivery_code ?? '',
          fulfilment: fulfilment,
          // Payable total: items + delivery fee (server total_amount is
          // items only; the fee is its own field on each order).
          total: String(orders.reduce((s, o) => s + (o.total_amount ?? 0) + (o.delivery_fee ?? 0), 0)),
        },
      });
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setPlaceError(e instanceof Error ? e.message : t(STR.tryAgain));
    } finally {
      setPlacing(false);
    }
  }, [selectedAddress, payment, receipt, sender, cart, direct, directProduct, directProductId, directQty, deliveryNote, orderComment, fulfilment, customerCoords, feeAmount, feeDistanceKm, quoting, t]);

  // Delivery-fee rows for the order summary, shown BEFORE Place Order in
  // both cart and direct mode. Pickup is Rs 0; a quoted delivery fee
  // shows with its distance AND is included in the payable total below
  // (server total_amount is items only). An uncomputable fee — e.g. the
  // shop pin is missing — says so honestly (never guessed) and the
  // total is labelled "+ delivery fee (to be confirmed)".
  const itemsSubtotal = direct
    ? (((directProduct?.charged_price ?? directProduct?.final_price ?? directProduct?.price) ?? 0) * directQty)
    : (cart?.total_amount ?? 0);
  const payableTotal = itemsSubtotal + (feeAmount ?? 0);
  const totalLabel =
    fulfilment === 'delivery' && feeAmount == null
      ? t(STR.totalPlusFeeTbc)
      : payment === 'cod'
        ? t(STR.totalToPayCod)
        : t(STR.totalWithFee);
  const feeRows = (
    <>
      <View style={styles.lineRow}>
        <Text style={[styles.lineName, { color: c.text }]}>
          {t(STR.deliveryFee)}
          {fulfilment === 'delivery' && feeDistanceKm != null
            ? ` (${feeDistanceKm.toFixed(1)} km${quote?.basis === 'estimated' ? ` · ${t(STR.estimated)}` : ''})`
            : ''}
        </Text>
        <Text style={[styles.lineAmount, { color: c.text }]}>
          {fulfilment === 'delivery' && quoting
            ? '…'
            : feeAmount != null
              ? `Rs ${feeAmount}`
              : t(STR.deliveryFeeUnavailable)}
        </Text>
      </View>
      {fulfilment === 'delivery' && quoting ? (
        <Text style={[styles.muted, { color: c.textMuted }]}>{t(STR.feeQuoting)}</Text>
      ) : null}
      {/* Rider is always paid cash, never online: COD hands over
          order + fare; JazzCash covers the order price only and the
          ride fare stays cash to the rider. */}
      {fulfilment === 'delivery' && payment === 'cod' ? (
        <View style={styles.lineRow}>
          <Text style={[styles.lineName, { color: c.text }]}>{t(STR.cashCod)}</Text>
          <Text style={[styles.lineAmount, { color: c.text }]}>
            {feeAmount != null ? `Rs ${payableTotal.toFixed(2)}` : `Rs ${itemsSubtotal.toFixed(2)} + ${t(STR.deliveryFee)}`}
          </Text>
        </View>
      ) : null}
      {fulfilment === 'delivery' && payment !== 'cod' ? (
        <>
          <View style={styles.lineRow}>
            <Text style={[styles.lineName, { color: c.text }]}>{t(STR.orderPayOnline)}</Text>
            <Text style={[styles.lineAmount, { color: c.text }]}>Rs {itemsSubtotal.toFixed(2)}</Text>
          </View>
          <View style={styles.lineRow}>
            <Text style={[styles.lineName, { color: c.text }]}>{t(STR.cashFare)}</Text>
            <Text style={[styles.lineAmount, { color: c.text }]}>
              {feeAmount != null ? `Rs ${feeAmount}` : t(STR.deliveryFeeUnavailable)}
            </Text>
          </View>
        </>
      ) : null}
      {fulfilment === 'delivery' && !quoting && feeAmount == null ? (
        <>
          <Text style={[styles.muted, { color: c.textMuted }]}>
            {!customerCoords
              ? locationState === 'blocked'
                ? t(STR.locationBlocked)
                : locationState === 'services_off'
                  ? t(STR.locationServicesOff)
                  : locationState === 'denied' || locationState === 'unavailable'
                    ? t(STR.locationDenied)
                    : t(STR.locationNeeded)
              : t(STR.deliveryFeeUnavailableHint)}
          </Text>
          {!customerCoords ? (
            <View style={{ marginTop: 8 }}>
              {locationState === 'blocked' || locationState === 'services_off' ? (
                <AppButton
                  label={t(STR.openSettings)}
                  variant="outline"
                  size="sm"
                  onPress={openLocationSettings}
                />
              ) : (
                <AppButton
                  label={t(STR.useMyLocation)}
                  variant="outline"
                  size="sm"
                  loading={locationState === 'asking'}
                  onPress={() => { askedLocationRef.current = true; void captureLocation(); }}
                />
              )}
            </View>
          ) : null}
        </>
      ) : null}
    </>
  );

  if (loading) {
    return (
      <Screen title={t(STR.title)} backgroundColor={c.background}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={c.greenText} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen title={t(STR.title)} subtitle={t(STR.subtitle)} backgroundColor={c.background}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>

        <Text style={[styles.sectionTitle, { color: c.text }]}>{t(STR.address)}</Text>
        {addresses.length === 0 ? (
          <Card style={{ backgroundColor: c.card }}>
            <Text style={[styles.muted, { color: c.textMuted }]}>{t(STR.noAddress)}</Text>
          </Card>
        ) : (
          addresses.map((a) => {
            const active = a.id === selectedAddress;
            return (
              <Pressable key={a.id} onPress={() => setSelectedAddress(a.id)}>
                <Card style={[styles.addrCard, { backgroundColor: c.card }, active && { borderWidth: 2, borderColor: c.primary }]}>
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

        <View style={{ marginTop: 4, marginBottom: 8 }}>
          <AppButton
            label={t(STR.deliverCurrent)}
            variant="outline"
            loading={savingCurrent}
            onPress={() => void deliverToCurrentLocation()}
          />
        </View>

        <Text style={[styles.sectionTitle, { color: c.text }]}>{t(STR.fulfilment)}</Text>
        {FULFILMENT_OPTIONS.map((opt) => {
          const active = fulfilment === opt.value;
          return (
            <Pressable key={opt.value} onPress={() => setFulfilment(opt.value)}>
              <Card style={[styles.addrCard, { backgroundColor: c.card }, active && { borderWidth: 2, borderColor: c.primary }]}>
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
              {/* Text on the deep-blue selected card is c.white (white in
                  BOTH modes); c.card is a tint in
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
                <Card style={[styles.addrCard, { backgroundColor: c.card }]}>{content}</Card>
              )}
            </Pressable>
          );
        })}
        {delivery === 'schedule' ? (
          <Card style={{ backgroundColor: c.accentTint }}>
            <Text style={[styles.subLabel, { color: c.text }]}>{t(STR.date)}</Text>
            <View style={styles.chipRow}>
              {scheduleDates.map((d) => {
                const active = scheduleDate === d.iso;
                return (
                  <Pressable
                    key={d.iso}
                    onPress={() => setScheduleDate(d.iso)}
                    style={[styles.chip, { backgroundColor: c.card, borderColor: c.border }, active && { backgroundColor: c.fillYellow, borderColor: c.secondary }]}
                  >
                    <Text style={[styles.chipText, { color: c.text }, active && { color: INK }]}>{d.label}</Text>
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
                    style={[styles.chip, { backgroundColor: c.card, borderColor: c.border }, active && { backgroundColor: c.fillYellow, borderColor: c.secondary }]}
                  >
                    <Text style={[styles.chipText, { color: c.text }, active && { color: INK }]}>{slot}</Text>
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
              <Card style={[styles.addrCard, { backgroundColor: c.card }, active && { borderWidth: 2, borderColor: c.primary }]}>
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

        {payment === 'jazzcash' ? (
          <Card style={{ backgroundColor: c.card }}>
            <Text style={[styles.addrLabel, { color: c.text }]}>{t(STR.receiptTitle)}</Text>
            <Text style={[styles.muted, { color: c.textMuted }]}>{t(STR.receiptHint)}</Text>
            {([['sender_name','Sender name'],['sender_number','Sender number'],['sender_amount','Amount sent (Rs)'],['sender_account','Sent to account'],['tracking_id','Tracking ID']] as const).map(([key,label]) => (
              <TextInput key={key} value={sender[key]} onChangeText={(v) => setSender((x) => ({ ...x, [key]: v }))}
                placeholder={label} placeholderTextColor={c.textMuted}
                keyboardType={key === 'sender_number' || key === 'sender_amount' ? 'phone-pad' : 'default'}
                style={{ marginTop: 10, borderWidth: 1, borderColor: c.border, borderRadius: 12, paddingHorizontal: 14, minHeight: 48, color: c.text, backgroundColor: c.input }} />
            ))}
            {receipt ? (
              <>
                <AppImage source={{ uri: receipt.uri }} style={styles.receiptPreview} resizeMode="contain" />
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
        <Card style={{ backgroundColor: c.band }}>
          {direct ? (
            directProduct ? (
              <>
                <View style={styles.lineRow}>
                  <Text style={[styles.lineName, { color: c.text }]}>
                    {directProduct.name} × {directQty}
                  </Text>
                  <Text style={[styles.lineAmount, { color: c.text }]}>
                    Rs {(((directProduct.charged_price ?? directProduct.final_price ?? directProduct.price) ?? 0) * directQty).toFixed(2)}
                  </Text>
                </View>
                {orderComment ? (
                  <Text style={[styles.muted, { color: c.text }]}>
                    {t(STR.orderComment)}: {orderComment}
                  </Text>
                ) : null}
                <View style={styles.lineRow}>
                  <Text style={[styles.lineName, { color: c.text }]}>{t(STR.itemsSubtotal)}</Text>
                  <Text style={[styles.lineAmount, { color: c.text }]}>Rs {itemsSubtotal.toFixed(2)}</Text>
                </View>
                {feeRows}
                <View style={[styles.divider, { backgroundColor: c.line }]} />
                <View style={styles.lineRow}>
                  <Text style={[styles.totalLabel, { color: c.text }]}>{totalLabel}</Text>
                  <Text style={[styles.totalAmount, { color: c.greenText }]}>
                    Rs {payableTotal.toFixed(2)}
                  </Text>
                </View>
                <Text style={[styles.muted, { color: c.textMuted }]}>{t(STR.serverNote)}</Text>
              </>
            ) : null
          ) : (
            <>
              {(cart?.items ?? []).map((it, i) => (
                <View key={i} style={[styles.lineRow, { alignItems: 'center', gap: 10 }]}>
                  <AppImage source={productImageFor({ name: it.product_name, image_url: (it as any).image_url }, i)} style={{ width: 44, height: 44, borderRadius: 12 }} resizeMode="cover" accessibilityLabel={it.product_name} />
                  <Text style={[styles.lineName, { color: c.text, flex: 1 }]}>
                    {it.product_name} × {it.quantity}
                  </Text>
                  <Text style={[styles.lineAmount, { color: c.text }]}>Rs {it.line_total.toFixed(2)}</Text>
                </View>
              ))}
              <View style={styles.lineRow}>
                <Text style={[styles.lineName, { color: c.text }]}>{t(STR.itemsSubtotal)}</Text>
                <Text style={[styles.lineAmount, { color: c.text }]}>Rs {itemsSubtotal.toFixed(2)}</Text>
              </View>
              {feeRows}
              <View style={[styles.divider, { backgroundColor: c.line }]} />
              <View style={styles.lineRow}>
                <Text style={[styles.totalLabel, { color: c.text }]}>{totalLabel}</Text>
                <Text style={[styles.totalAmount, { color: c.greenText }]}>Rs {payableTotal.toFixed(2)}</Text>
              </View>
              <Text style={[styles.muted, { color: c.textMuted }]}>{t(STR.serverNote)}</Text>
            </>
          )}
        </Card>

        <View style={styles.cta}>
          <AppButton
            label={placing ? t(STR.placing) : t(STR.placeOrder)}
            variant="order"
            onPress={onPlaceOrder}
            loading={placing}
            disabled={quoting || !selectedAddress || (payment === 'jazzcash' && (!receipt || Object.values(sender).some((v) => !v.trim()))) || (direct ? !directProduct : (cart?.total_items ?? 0) === 0)}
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
    borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8,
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
  // neutral translucent overlay (module-level styles, no theme hook)
  receiptPreview: { width: '100%', height: 200, borderRadius: 12, marginTop: 12, backgroundColor: '#00000010' },
  receiptRow: { flexDirection: 'row', gap: 12, marginTop: 12 },
  receiptBtn: { flex: 1 },
  receiptAttach: { marginTop: 12 },
});
