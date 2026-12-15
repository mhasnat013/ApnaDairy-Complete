// Order detail: items, totals, payment status, timeline, cancel / reorder / track.
import { showPopup } from '@shared/components/common/Popup';
import React, { useCallback, useEffect, useState } from 'react';
import { AppImage } from '@shared/components/common/AppImage';
import { productImageFor } from '@customer/components/productImages';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Screen } from '@shared/components/common/Screen';
import { Card } from '@shared/components/common/Card';
import { AppButton } from '@shared/components/common/AppButton';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { STR_COMMON } from '@shared/i18n/common';
import { ErrorPopup, friendlyErrorMessage } from '@shared/components/common/ErrorPopup';
import { OrderStatusChip, DeliveryTimeline, paymentMethodLabel, paymentScreenshotUrl, statusCardStyle } from '@customer/components/OrderStatusChip';
import { ShopBadge } from '@shared/components/common/ShopBadge';
import { RateDelivery } from '@customer/components/RateDelivery';
import { DeliveryCodeCard } from '@customer/components/DeliveryCodeCard';
import {
  CANCELLABLE,
  cancelOrder,
  getOrder,
  reorder,
  statusLabel,
  trackOrder,
  type Delivery,
  type TimelineEvent,
} from '@customer/services/orderService';
import { clearSession } from '@shared/api/client';
import { getPaymentReceiptUrl } from '@customer/services/paymentService';
import type { Order } from '@customer/types/customerModels';

const STR = {
  title: { en: 'Order', ur: 'آرڈر' },
  items: { en: 'Items', ur: 'اشیاء' },
  timeline: { en: 'Delivery timeline', ur: 'ڈیلیوری کی صورتحال' },
  updates: { en: 'Updates', ur: 'تازہ ترین' },
  paymentReceipt: { en: 'Payment receipt', ur: 'ادائیگی کی رسید' },
  rateDelivery: { en: 'Rate delivery', ur: 'ڈیلیوری کی درجہ بندی کریں' },
  track: { en: 'Track Delivery', ur: 'ڈیلیوری دیکھیں' },
  reorder: { en: 'Reorder', ur: 'دوبارہ آرڈر کریں' },
  cancelOrder: { en: 'Cancel Order', ur: 'آرڈر منسوخ کریں' },
  cancelTitle: { en: 'Cancel order?', ur: 'آرڈر منسوخ کریں؟' },
  cancelBody: { en: 'This cannot be undone.', ur: 'یہ واپس نہیں ہو سکتا۔' },
  keepOrder: { en: 'Keep order', ur: 'آرڈر رکھیں' },
  cancelFailed: { en: 'Cancel failed', ur: 'منسوخی ناکام ہوئی' },
  reorderFailed: { en: 'Reorder failed', ur: 'دوبارہ آرڈر ناکام ہوا' },
  addedToCart: { en: 'Added to cart', ur: 'کارٹ میں شامل کر دیا گیا' },
  goToCart: { en: 'Go to cart', ur: 'کارٹ دیکھیں' },
  stay: { en: 'Stay', ur: 'یہیں رہیں' },
  placed: { en: 'Placed', ur: 'آرڈر دیا گیا' },
  // v4: fulfilment display — type, distance, fee, read from the order
  // record (the manager side reads the same record). Fields land on the
  // Order type via the coordinator patch; until then they are read
  // defensively below and show "not recorded" when absent.
  fulfilment: { en: 'Pickup or delivery', ur: 'پک اپ یا ڈیلیوری' },
  pickup: { en: 'Pickup', ur: 'پک اپ' },
  delivery: { en: 'Delivery', ur: 'ڈیلیوری' },
  distance: { en: 'Shop to your home', ur: 'دکان سے آپ کے گھر تک' },
  scheduled: { en: 'Scheduled delivery', ur: 'طے شدہ ڈیلیوری' },
  deliveryFee: { en: 'Delivery fee', ur: 'ڈیلیوری فیس' },
  notRecorded: { en: 'Not recorded yet', ur: 'ابھی درج نہیں ہوا' },
  notSet: { en: 'Not set yet', ur: 'ابھی مقرر نہیں ہوا' },
  payment: { en: 'Payment', ur: 'ادائیگی' },
  shop: { en: 'Shop', ur: 'دکان' },
  ref: { en: 'Ref', ur: 'حوالہ' },
  total: { en: 'Total', ur: 'کل رقم' },
  qty: { en: 'Qty', ur: 'تعداد' },
  product: { en: 'Product', ur: 'مصنوعات' },
  noOrder: { en: 'No order was selected. Please open an order from My Orders.', ur: 'کوئی آرڈر منتخب نہیں ہوا۔ براہ کرم میرے آرڈرز سے آرڈر کھولیں۔' },
  failedLoad: { en: 'Failed to load order.', ur: 'آرڈر لوڈ نہیں ہو سکا۔' },
  notFound: { en: 'Order not found.', ur: 'آرڈر نہیں ملا۔' },
  tryAgain: { en: 'Try again.', ur: 'دوبارہ کوشش کریں۔' },
  chatManager: { en: 'Chat with manager', ur: 'مینجر سے بات کریں' },
  itemsSubtotal: { en: 'Items subtotal', ur: 'اشیاء کی رقم' },
  totalToPayCod: { en: 'Total to pay on delivery', ur: 'ڈیلیوری پر ادا کرنے والی کل رقم' },
  totalWithFee: { en: 'Grand total (order + ride fare)', ur: 'کل رقم (آرڈر + رائیڈ کرایہ)' },
  cashCod: { en: 'Cash to rider (order + ride fare)', ur: 'رائیڈر کو نقد (آرڈر + رائیڈ کرایہ)' },
  orderPaidOnline: { en: 'Order price (paid online)', ur: 'آرڈر کی قیمت (آن لائن ادا شدہ)' },
  cashFare: { en: 'Cash to rider (ride fare)', ur: 'رائیڈر کو نقد (رائیڈ کرایہ)' },
  feeManagerConfirm: { en: 'Delivery fee not available yet — the area manager will confirm it. The total above does not include it yet.', ur: 'ڈیلیوری فیس ابھی دستیاب نہیں — ایریا مینیجر اس کی تصدیق کرے گا۔ اوپر والی کل رقم میں یہ ابھی شامل نہیں ہے۔' },
};


// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

type RawTimelineEvent = TimelineEvent & { status?: string; note?: string; at?: string };

// Timeline events arrive in the typed shape {type, message, created_at}
// but alternate payloads use {status, at, note, by}: accept both,
// preferring the typed fields, so a shape change never renders blank rows.
function timelineLabel(ev: TimelineEvent): string {
  const raw = ev as unknown as RawTimelineEvent;
  return raw.message || raw.note || raw.status || raw.type || '';
}

function timelineTime(ev: TimelineEvent): string | null {
  const raw = ev as unknown as RawTimelineEvent;
  return raw.created_at || raw.at || null;
}

function timelineDateLabel(ev: TimelineEvent): string | null {
  const t = timelineTime(ev);
  if (!t) return null;
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleString();
}

export default function OrderDetailScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = Array.isArray(id) ? id[0] : id;
  const [order, setOrder] = useState<Order | null>(null);
  // Delivery id for the Rate delivery action (delivered orders only).
  // Loaded best-effort like the Rider tab: a missing delivery never
  // blocks the order detail.
  const [deliveryId, setDeliveryId] = useState<string | null>(null);
  // v4: full delivery object (best-effort, same call) so the Foodpanda
  // timeline can use its events + live-location stamp. Null = no data.
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  // v4: signed URL for the bank-transfer receipt image. The order record
  // only carries the private storage PATH, so the viewable URL is fetched
  // from GET /payments/by-order/{id} (1-hour signed URL). Null = no
  // receipt (COD orders never have one) — the section stays hidden.
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    // Missing orderId used to return before setLoading(false), leaving the
    // spinner on screen forever. Show the error state instead.
    if (!orderId) {
      setLoading(false);
      setError(t(STR.noOrder));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setOrder(await getOrder(orderId));
      try {
        const del = await trackOrder(orderId);
        setDelivery(del);
        setDeliveryId(del.delivery_id ?? null);
      } catch {
        setDelivery(null);
        setDeliveryId(null);
      }
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(e instanceof Error ? e.message : t(STR.failedLoad));
    } finally {
      setLoading(false);
    }
  }, [orderId, t]);

  useEffect(() => {
    load();
  }, [load]);

  // v4: bank-transfer receipt image attached to the order, when the
  // checkout attach flow stored one. A direct URL field on the order
  // wins when present; otherwise fetch the signed URL from
  // GET /payments/by-order/{id} (the record only stores the private
  // storage path). COD orders have none — the section below only
  // renders when a URL is present. A failed fetch hides the section,
  // it never blocks the order detail.
  // Hooks must run on every render: this effect lives above the early
  // returns (loading / error), guarded on `order`, so the hook count
  // never changes between renders (React #310).
  useEffect(() => {
    if (!order) {
      setReceiptUrl(null);
      return;
    }
    const direct = paymentScreenshotUrl(order);
    if (direct) {
      setReceiptUrl(direct);
      return;
    }
    if (order.payment_method !== 'bank_transfer') {
      setReceiptUrl(null);
      return;
    }
    let alive = true;
    void getPaymentReceiptUrl(order.id)
      .then((url) => {
        if (alive) setReceiptUrl(url);
      })
      .catch(() => {
        if (alive) setReceiptUrl(null);
      });
    return () => {
      alive = false;
    };
  }, [order]);

  const onCancel = useCallback(() => {
    showPopup(t(STR.cancelTitle), t(STR.cancelBody), [
      { text: t(STR.keepOrder), style: 'cancel' },
      {
        text: t(STR_COMMON.cancel),
        style: 'destructive',
        onPress: async () => {
          setActing(true);
          try {
            const updated = await cancelOrder(orderId);
            setOrder(updated);
          } catch (e) {
            if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
            showPopup(t(STR.cancelFailed), friendlyErrorMessage(e, t(STR.tryAgain)));
          } finally {
            setActing(false);
          }
        },
      },
    ]);
  }, [orderId, t]);

  const onReorder = useCallback(async () => {
    setActing(true);
    try {
      const res = await reorder(orderId);
      showPopup(
        t(STR.addedToCart),
        `${res.added_items} items (Rs ${res.total_amount.toFixed(2)})`,
        [{ text: t(STR.goToCart), onPress: () => router.push('/(customer)/cart' as never) }, { text: t(STR.stay) }],
      );
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      showPopup(t(STR.reorderFailed), friendlyErrorMessage(e, t(STR.tryAgain)));
    } finally {
      setActing(false);
    }
  }, [orderId, t]);

  if (loading) {
    return (
      <Screen title={t(STR.title)} backgroundColor={c.background}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={c.greenText} />
        </View>
      </Screen>
    );
  }

  if (error || !order) {
    return (
      <Screen title={t(STR.title)} backgroundColor={c.background}>
        <ErrorPopup
          visible
          message={error ?? t(STR.notFound)}
          onClose={() => setError(null)}
          onRetry={load}
          dismissable={false}
        />
      </Screen>
    );
  }

  const cancellable = CANCELLABLE.has(order.status);

  // v4: fulfilment fields (fulfilment_type / distance_km / delivery_fee)
  // are on the Order type (coordinator patch). They are still read
  // defensively: anything absent renders as "not recorded", never a
  // guessed value. Pickup is always Rs 0 by rule, so a pickup order
  // with no stored fee shows Rs 0.
  const fulfilmentFields = order as unknown as {
    fulfilment_type?: string | null;
    distance_km?: number | null;
    delivery_fee?: number | null;
    scheduled_label?: string | null;
  };
  const scheduledLabel = fulfilmentFields.scheduled_label ?? delivery?.scheduled_label ?? null;
  const fulfilmentType =
    fulfilmentFields.fulfilment_type === 'pickup' ||
    fulfilmentFields.fulfilment_type === 'delivery'
      ? fulfilmentFields.fulfilment_type
      : null;
  const distanceKm =
    typeof fulfilmentFields.distance_km === 'number'
      ? fulfilmentFields.distance_km
      : typeof delivery?.distance_km === 'number'
        ? delivery.distance_km
        : null;
  // Fee from the order record, falling back to the delivery payload.
  const deliveryFee =
    typeof fulfilmentFields.delivery_fee === 'number'
      ? fulfilmentFields.delivery_fee
      : typeof delivery?.delivery_fee === 'number'
        ? delivery.delivery_fee
        : null;
  // Payable total: server total_amount is items only, so a known
  // delivery fee is added for the amount the customer actually pays
  // (COD: cash to hand the rider). Unknown fee is never guessed.
  const itemsSubtotal = order.total_amount ?? 0;
  const payableTotal = itemsSubtotal + (deliveryFee ?? (fulfilmentType === 'pickup' ? 0 : 0));
  const isCod = order.payment_method === 'cod';

  return (
    <Screen
      title={order.order_number != null ? `Order #${order.order_number}` : `Order #${String(order.id ?? '').slice(0, 8)}`}
      backgroundColor={c.background}
    >
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Card style={[styles.headCard, statusCardStyle(order.status, c)]}>
          <View style={styles.row}>
            <OrderStatusChip status={order.status} />
            <Text style={[styles.total, { color: c.greenText }]}>Rs {payableTotal.toFixed(2)}</Text>
          </View>
          <Text style={[styles.meta, { color: c.textMuted }]}>
            {t(STR.placed)} {order.created_at ? new Date(order.created_at).toLocaleString() : '—'}
          </Text>
          <Text style={[styles.meta, { color: c.textMuted }]}>
            {t(STR.payment)}: {paymentMethodLabel(order.payment_method)}
          </Text>
          {order.manager_name ? (
            <View style={styles.shopRow}>
              <Text style={[styles.meta, { color: c.textMuted }]} numberOfLines={1}>{t(STR.shop)}: {order.manager_name}</Text>
              <ShopBadge isVerified={order.manager_is_verified} hasIot={order.manager_has_iot_device} />
            </View>
          ) : null}
          <Text style={[styles.meta, { color: c.textMuted }]}>{t(STR.ref)}: {String(order.id ?? '').slice(0, 8)}</Text>
          {/* Unified code on the order detail itself (pickup orders have
              no rider delivery row, so the order record is the source;
              the delivery row is the fallback for older orders). Hidden
              once the order is finished. */}
          {(order.delivery_code || delivery?.delivery_code) &&
          !['delivered', 'cancelled', 'rejected'].includes(order.status) ? (
            <DeliveryCodeCard
              code={String(order.delivery_code || delivery?.delivery_code)}
              pickup={fulfilmentType === 'pickup'}
            />
          ) : null}
        </Card>

        {receiptUrl ? (
          <>
            <Text style={[styles.sectionTitle, { color: c.text }]}>{t(STR.paymentReceipt)}</Text>
            <Card style={{ backgroundColor: c.card }}>
              <AppImage
                source={{ uri: receiptUrl }}
                style={styles.receiptImage}
                resizeMode="contain"
                accessibilityLabel={t(STR.paymentReceipt)}
              />
            </Card>
          </>
        ) : null}

        {/* v4: fulfilment — type, distance, fee, from the order record. */}
        <Text style={[styles.sectionTitle, { color: c.text }]}>{t(STR.fulfilment)}</Text>
        <Card style={{ backgroundColor: c.card }}>
          <View style={styles.lineRow}>
            <Text style={[styles.itemName, { color: c.text }]}>
              {fulfilmentType === 'pickup'
                ? t(STR.pickup)
                : fulfilmentType === 'delivery'
                  ? t(STR.delivery)
                  : t(STR.notRecorded)}
            </Text>
          </View>
          <View style={styles.lineRow}>
            <Text style={[styles.muted, { color: c.textMuted }]}>{t(STR.distance)}</Text>
            <Text style={[styles.lineAmount, { color: c.text }]}>
              {distanceKm != null
                ? `${distanceKm.toFixed(1)} km`
                : fulfilmentType === 'pickup'
                  ? '—'
                  : t(STR.notSet)}
            </Text>
          </View>
          <View style={styles.lineRow}>
            <Text style={[styles.muted, { color: c.textMuted }]}>{t(STR.deliveryFee)}</Text>
            <Text style={[styles.lineAmount, { color: c.text }]}>
              {deliveryFee != null
                ? `Rs ${deliveryFee.toFixed(2)}`
                : fulfilmentType === 'pickup'
                  ? 'Rs 0'
                  : t(STR.notSet)}
            </Text>
          </View>
          {scheduledLabel ? (
            <View style={styles.lineRow}>
              <Text style={[styles.muted, { color: c.textMuted }]}>{t(STR.scheduled)}</Text>
              <Text style={[styles.lineAmount, { color: c.text }]}>{scheduledLabel}</Text>
            </View>
          ) : null}
          {fulfilmentType !== 'pickup' && deliveryFee == null ? (
            <Text style={[styles.muted, { color: c.textMuted }]}>{t(STR.feeManagerConfirm)}</Text>
          ) : null}
        </Card>

        <Text style={[styles.sectionTitle, { color: c.text }]}>{t(STR.items)}</Text>
        <Card style={{ backgroundColor: c.card }}>
          {(order.items ?? []).map((it, ii) => (
            <View key={it.id} style={[styles.lineRow, { alignItems: 'center', gap: 10 }]}>
              <AppImage source={productImageFor({ name: it.product_name, image_url: (it as any).item_image_url ?? (it as any).image_url }, ii)} style={{ width: 48, height: 48, borderRadius: 14 }} resizeMode="cover" accessibilityLabel={it.product_name || t(STR.product)} />
              <View style={styles.flex}>
                <Text style={[styles.itemName, { color: c.text }]}>{it.product_name || t(STR.product)}</Text>
                <Text style={[styles.muted, { color: c.textMuted }]}>{t(STR.qty)} {it.quantity ?? 0} × Rs {(it.unit_price ?? 0).toFixed(2)}</Text>
              </View>
              <Text style={[styles.lineAmount, { color: c.text }]}>Rs {(it.line_total ?? 0).toFixed(2)}</Text>
            </View>
          ))}
          <View style={[styles.divider, { backgroundColor: c.line }]} />
          <View style={styles.lineRow}>
            <Text style={[styles.muted, { color: c.textMuted }]}>{t(STR.itemsSubtotal)}</Text>
            <Text style={[styles.lineAmount, { color: c.text }]}>Rs {itemsSubtotal.toFixed(2)}</Text>
          </View>
          <View style={styles.lineRow}>
            <Text style={[styles.muted, { color: c.textMuted }]}>{t(STR.deliveryFee)}</Text>
            <Text style={[styles.lineAmount, { color: c.text }]}>
              {deliveryFee != null
                ? `Rs ${deliveryFee.toFixed(2)}`
                : fulfilmentType === 'pickup'
                  ? 'Rs 0'
                  : t(STR.notSet)}
            </Text>
          </View>
          {/* Rider is always paid cash, never online. */}
          {fulfilmentType !== 'pickup' && isCod ? (
            <View style={styles.lineRow}>
              <Text style={[styles.muted, { color: c.textMuted }]}>{t(STR.cashCod)}</Text>
              <Text style={[styles.lineAmount, { color: c.text }]}>Rs {payableTotal.toFixed(2)}</Text>
            </View>
          ) : null}
          {fulfilmentType !== 'pickup' && !isCod ? (
            <>
              <View style={styles.lineRow}>
                <Text style={[styles.muted, { color: c.textMuted }]}>{t(STR.orderPaidOnline)}</Text>
                <Text style={[styles.lineAmount, { color: c.text }]}>Rs {itemsSubtotal.toFixed(2)}</Text>
              </View>
              <View style={styles.lineRow}>
                <Text style={[styles.muted, { color: c.textMuted }]}>{t(STR.cashFare)}</Text>
                <Text style={[styles.lineAmount, { color: c.text }]}>
                  {deliveryFee != null ? `Rs ${deliveryFee.toFixed(2)}` : t(STR.notSet)}
                </Text>
              </View>
            </>
          ) : null}
          <View style={styles.lineRow}>
            <Text style={[styles.totalLabel, { color: c.text }]}>
              {isCod ? t(STR.totalToPayCod) : t(STR.totalWithFee)}
            </Text>
            <Text style={[styles.totalAmount, { color: c.greenText }]}>Rs {payableTotal.toFixed(2)}</Text>
          </View>
        </Card>

        {/* v4: Foodpanda-style timeline — 5 steps derived from the order
            status + the timeline events the API already returns. Steps
            with no data yet show "Not yet", never a fake time. The raw
            events stay below as Updates, with their real timestamps. */}
        <Text style={[styles.sectionTitle, { color: c.text }]}>{t(STR.timeline)}</Text>
        <Card style={{ backgroundColor: c.card }}>
          <DeliveryTimeline
            status={order.status}
            events={[...(order.timeline ?? []), ...(delivery?.events ?? [])]}
            liveUpdatedAt={delivery?.live_updated_at}
          />
        </Card>

        {(order.timeline ?? []).length > 0 || (delivery?.events ?? []).length > 0 ? (
          <>
            <Text style={[styles.sectionTitle, { color: c.text }]}>{t(STR.updates)}</Text>
            <Card style={{ backgroundColor: c.card }}>
              {(order.timeline ?? []).map((ev, i) => {
                const label = timelineLabel(ev) || statusLabel(order.status);
                const dateLabel = timelineDateLabel(ev);
                return (
                  <View key={`order-${i}`} style={styles.timelineRow}>
                    <View style={[styles.dot, { backgroundColor: c.fillGreen, borderWidth: 2, borderColor: c.secondary }]} />
                    <View style={styles.flex}>
                      <Text style={[styles.timelineMsg, { color: c.text }]}>{label}</Text>
                      {dateLabel ? <Text style={[styles.muted, { color: c.textMuted }]}>{dateLabel}</Text> : null}
                    </View>
                  </View>
                );
              })}
              {(delivery?.events ?? []).map((ev, i) => {
                const label = timelineLabel(ev) || statusLabel(order.status);
                const dateLabel = timelineDateLabel(ev);
                return (
                  <View key={`delivery-${i}`} style={styles.timelineRow}>
                    <View style={[styles.dot, { backgroundColor: c.fillGreen, borderWidth: 2, borderColor: c.secondary }]} />
                    <View style={styles.flex}>
                      <Text style={[styles.timelineMsg, { color: c.text }]}>{label}</Text>
                      {dateLabel ? <Text style={[styles.muted, { color: c.textMuted }]}>{dateLabel}</Text> : null}
                    </View>
                  </View>
                );
              })}
            </Card>
          </>
        ) : null}

        <View style={styles.cta}>
          {/* v3: Track is the primary action — red CTA (AppButton variant red).
              Reorder stays outline, Cancel stays danger. */}
          <AppButton
            label={t(STR.track)}
            variant="red"
            onPress={() => router.push({ pathname: '/(customer)/orders/track', params: { orderId: order.id } } as never)}
          />
          <View style={styles.gap} />
          {/* Reorder is the secondary action — colourful with depth.
              Track stays the red CTA, Cancel stays danger. */}
          <AppButton label={t(STR.reorder)} variant="yellow" onPress={onReorder} loading={acting} />
          {order.area_manager_id ? (
            <>
              <View style={styles.gap} />
              <AppButton
                label={t(STR.chatManager)}
                variant="outline"
                onPress={() =>
                  router.push({
                    pathname: '/(customer)/manager-chat' as never,
                    params: {
                      managerId: order.area_manager_id,
                      managerName: order.manager_name ?? '',
                    },
                  })
                }
              />
            </>
          ) : null}
          {cancellable ? (
            <>
              <View style={styles.gap} />
              <AppButton label={t(STR.cancelOrder)} variant="danger" onPress={onCancel} loading={acting} />
            </>
          ) : null}
        </View>

        {order.status === 'delivered' && deliveryId ? (
          <>
            <Text style={[styles.sectionTitle, { color: c.text }]}>{t(STR.rateDelivery)}</Text>
            <Card style={{ backgroundColor: c.card }}>
              <RateDelivery deliveryId={deliveryId} />
            </Card>
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: 32 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  headCard: { marginTop: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  flex: { flex: 1 },
  total: { fontSize: 22, fontFamily: 'BricolageGrotesque_700Bold' },
  meta: { fontSize: 13, marginTop: 6 },
  shopRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 },
  sectionTitle: {
    fontSize: 18,
    fontFamily: 'BricolageGrotesque_700Bold', marginTop: 22, marginBottom: 10 },
  lineRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  itemName: { fontSize: 15, fontWeight: '600' },
  lineAmount: { fontSize: 15, fontWeight: '600' },
  muted: { fontSize: 12, marginTop: 2 },
  divider: { height: 1, marginVertical: 10 },
  totalLabel: { fontSize: 16, fontFamily: 'BricolageGrotesque_700Bold' },
  totalAmount: { fontSize: 18, fontFamily: 'BricolageGrotesque_700Bold' },
  timelineRow: { flexDirection: 'row', marginBottom: 12 },
  receiptImage: { width: '100%', height: 240, borderRadius: 12 },
  dot: { width: 12, height: 12, borderRadius: 6, marginTop: 5, marginRight: 12 },
  timelineMsg: { fontSize: 14 },
  cta: { marginTop: 24 },
  gap: { height: 12 },
});
