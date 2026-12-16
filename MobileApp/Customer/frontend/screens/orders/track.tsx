// Delivery tracking: rider card, status timeline, call + message rider.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, Linking, Pressable } from 'react-native';
import { useLocalSearchParams, useFocusEffect, useRouter } from 'expo-router';
import { Screen } from '@shared/components/common/Screen';
import { Card } from '@shared/components/common/Card';
import { PictureImage, pickPhoto } from '@shared/components/common/PictureImage';
import { AppButton } from '@shared/components/common/AppButton';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { OrderStatusChip, DeliveryTimeline, statusCardStyle } from '@customer/components/OrderStatusChip';
import { RiderLiveLine } from '@customer/components/RiderLiveLine';
import { LiveMap } from '@shared/components/LiveMap';
import { RateDelivery } from '@customer/components/RateDelivery';
import {
  trackOrder,
  getOrder,
  type Delivery,
  type TimelineEvent,
} from '@customer/services/orderService';
import { clearSession } from '@shared/api/client';

const STR = {
  title: { en: 'Track order', ur: 'آرڈر دیکھیں' },
  orderStatus: { en: 'Order status', ur: 'آرڈر کی صورتحال' },
  deliveryStatus: { en: 'Delivery status', ur: 'ڈیلیوری کی صورتحال' },
  rider: { en: 'Rider', ur: 'رائیڈر' },
  journey: { en: 'Journey', ur: 'سفر' },
  updates: { en: 'Updates', ur: 'تازہ ترین' },
  rateDelivery: { en: 'Rate delivery', ur: 'ڈیلیوری کی درجہ بندی کریں' },
  refresh: { en: 'Refresh status', ur: 'صورتحال تازہ کریں' },
  callRider: { en: 'Call Rider', ur: 'رائیڈر کو کال کریں' },
  messageRider: { en: 'Message Rider', ur: 'رائیڈر کو پیغام بھیجیں' },
  noRider: { en: 'Rider not assigned yet. The area manager will assign one soon.', ur: 'ابھی رائیڈر مقرر نہیں ہوا۔ ایریا مینیجر جلد مقرر کرے گا۔' },
  deliveredNote: { en: 'Delivered — the rider’s details are no longer shown.', ur: 'ڈیلیور ہو گیا ہے — رائیڈر کی تفصیلات اب نہیں دکھائی جاتیں۔' },
  closedNote: { en: 'This order is closed — rider chat is no longer available.', ur: 'یہ آرڈر بند ہو گیا ہے — رائیڈر چیٹ اب دستیاب نہیں ہے۔' },
  noLiveLocation: { en: 'Rider location not available yet', ur: 'رائیڈر کی لوکیشن ابھی دستیاب نہیں ہے' },
  liveMap: { en: 'Live map', ur: 'لائیو نقشہ' },
  riderFallback: { en: 'Rider', ur: 'رائیڈر' },
  rating: { en: 'Rating', ur: 'درجہ بندی' },
  noOrder: { en: 'No order was selected. Please open an order from My Orders.', ur: 'کوئی آرڈر منتخب نہیں ہوا۔ براہ کرم میرے آرڈرز سے آرڈر کھولیں۔' },
  failedLoad: { en: 'Failed to load delivery.', ur: 'ڈیلیوری لوڈ نہیں ہو سکی۔' },
  scheduled: { en: 'Scheduled delivery', ur: 'طے شدہ ڈیلیوری' },
  shopDistance: { en: 'Shop to your home', ur: 'دکان سے آپ کے گھر تک' },
  riderDistance: { en: 'Rider is', ur: 'رائیڈر' },
  kmAway: { en: 'km away', ur: 'کلومیٹر دور ہے' },
  deliveryCode: { en: 'Your delivery code', ur: 'آپ کا ڈیلیوری کوڈ' },
  deliveryCodeHint: { en: 'Tell this code to the rider at your door.', ur: 'یہ کوڈ دروازے پر رائیڈر کو بتائیں۔' },
};

/** Fixed 5-stage journey. Order status vocabulary matches the DB CHECK constraint. */
// (v4: the journey rail is replaced by the shared Foodpanda-style
// DeliveryTimeline below; status rank lives in OrderStatusChip.tsx.)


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

export default function TrackOrderScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const router = useRouter();
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const oid = Array.isArray(orderId) ? orderId[0] : orderId;
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [orderStatus, setOrderStatus] = useState<string>('');
  const [orderNumber, setOrderNumber] = useState<number | null>(null);
  // v4: the order's own timeline events, so the Foodpanda steps can show
  // real times for the preparing/picked-up steps too.
  const [orderTimeline, setOrderTimeline] = useState<TimelineEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    // Missing orderId used to return before setLoading(false), leaving the
    // spinner on screen forever. Show the error state instead.
    if (!oid) {
      setLoading(false);
      setError(t(STR.noOrder));
      return;
    }
    // Silent poll refreshes must not flash the loading spinner or
    // dismiss an error the user is looking at.
    if (!silent) setLoading(true);
    if (!silent) setError(null);
    try {
      const [del, ord] = await Promise.all([
        trackOrder(oid).catch(() => null),
        getOrder(oid),
      ]);
      setDelivery(del);
      setOrderStatus(ord.status);
      setOrderNumber(ord.order_number ?? null);
      setOrderTimeline(ord.timeline ?? []);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      // Silent (poll) failures must not pop an error over the live screen.
      if (!silent) setError(e instanceof Error ? e.message : t(STR.failedLoad));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [oid, t]);

  useEffect(() => {
    load();
  }, [load]);

  // Live status: poll every 5s while focused and the order/delivery is
  // not in a terminal state (delivered/cancelled/rejected). Stops on
  // blur/unmount/terminal. Polling, not Realtime (see LEDGER-frontend.md).
  const terminalRef = useRef(false);
  terminalRef.current =
    ['delivered', 'completed', 'cancelled', 'canceled', 'rejected', 'failed'].includes(orderStatus.trim().toLowerCase()) ||
    delivery?.chat_closed === true ||
    (delivery?.status != null &&
      ['delivered', 'completed', 'cancelled', 'canceled', 'rejected', 'failed'].includes(delivery.status.trim().toLowerCase()));
  useFocusEffect(
    useCallback(() => {
      const id = setInterval(() => {
        if (terminalRef.current) return;
        void load(true);
      }, 5_000);
      return () => clearInterval(id);
    }, [load]),
  );

  const callRider = useCallback(() => {
    const phone = delivery?.rider?.phone;
    if (phone) Linking.openURL(`tel:${phone}`);
  }, [delivery]);

  const messageRider = useCallback(() => {
    if (!oid) return;
    // Typed routes manifest regenerates on next `expo start`; cast keeps tsc green meanwhile.
    router.push({
      pathname: '/(customer)/orders/[id]/chat' as '/(customer)/orders/[id]',
      params: {
        id: oid,
        deliveryId: delivery?.delivery_id ?? '',
        riderName: delivery?.rider?.name ?? '',
      },
    });
  }, [oid, delivery, router]);


  if (loading) {
    return (
      <Screen title={t(STR.title)} backgroundColor={c.background}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={c.greenText} />
        </View>
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen title={t(STR.title)} backgroundColor={c.background}>
        <ErrorPopup
          visible
          message={error}
          onClose={() => setError(null)}
          onRetry={load}
        />
      </Screen>
    );
  }

  const rider = delivery?.rider;

  // Rule 2 (2026-12-09): rider info ends on completion. Once the order
  // is delivered the whole rider block — name, phone, call/message
  // buttons, live location — is hidden and only a plain Delivered state
  // shows. Gate on the order/delivery status, not a timer; the backend
  // also returns null rider fields for completed rides, so a null rider
  // on a delivered order is the delivered state, never "not assigned".

  const normStatus = orderStatus.trim().toLowerCase();
  const normDelivery = (delivery?.status ?? '').trim().toLowerCase();
  const isDelivered = ['delivered', 'completed'].includes(normStatus) || ['delivered', 'completed'].includes(normDelivery);
  // Cancelled/rejected/failed is terminal too: no rider card, no
  // call/message buttons, no live map — never shown as an open chat.
  const isClosed =
    isDelivered ||
    delivery?.chat_closed === true ||
    ['cancelled', 'canceled', 'rejected', 'failed'].includes(normStatus) ||
    ['cancelled', 'canceled', 'rejected', 'failed'].includes(normDelivery);

  return (
    <Screen title={t(STR.title)} subtitle={oid ? `Order #${orderNumber ?? oid.slice(0, 8)}` : undefined} backgroundColor={c.background}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Card style={[styles.headCard, statusCardStyle(orderStatus, c)]}>
          <View style={styles.row}>
            <Text style={[styles.label, { color: c.textMuted }]}>{t(STR.orderStatus)}</Text>
            <OrderStatusChip status={orderStatus} />
          </View>
          {delivery?.status ? (
            <View style={[styles.row, styles.mt]}>
              <Text style={[styles.label, { color: c.textMuted }]}>{t(STR.deliveryStatus)}</Text>
              <OrderStatusChip status={delivery.status} />
            </View>
          ) : null}
        </Card>
        {!isClosed && delivery?.delivery_code ? (
          <Card style={{ backgroundColor: c.greenTint, marginTop: 12, alignItems: 'center' }}>
            <Text style={[styles.label, { color: c.textMuted }]}>{t(STR.deliveryCode)}</Text>
            <Text style={{ fontSize: 36, letterSpacing: 8, fontFamily: 'BricolageGrotesque_700Bold', color: c.text }}>{delivery.delivery_code}</Text>
            <Text style={[styles.muted, { color: c.textMuted }]}>{t(STR.deliveryCodeHint)}</Text>
          </Card>
        ) : null}
        {!isClosed && (delivery?.scheduled_label || delivery?.distance_km != null || delivery?.rider_to_customer_distance_km != null) ? (
          <Card style={{ backgroundColor: c.card, marginTop: 12 }}>
            {delivery?.scheduled_label ? (
              <Text style={[styles.muted, { color: c.text }]}>{t(STR.scheduled)}: {delivery.scheduled_label}</Text>
            ) : null}
            {delivery?.distance_km != null ? (
              <Text style={[styles.muted, { color: c.text, marginTop: 4 }]}>
                {t(STR.shopDistance)}: {delivery.distance_km.toFixed(1)} km{delivery.delivery_fee != null ? ` · Rs ${delivery.delivery_fee}` : ''}
              </Text>
            ) : null}
            {delivery?.rider_to_customer_distance_km != null ? (
              <Text style={[styles.muted, { color: c.text, marginTop: 4 }]}>
                {t(STR.riderDistance)} {delivery.rider_to_customer_distance_km.toFixed(1)} {t(STR.kmAway)}
              </Text>
            ) : null}
          </Card>
        ) : null}

        <Text style={[styles.sectionTitle, { color: c.text }]}>{t(STR.rider)}</Text>
        {isClosed ? (
          <Card style={{ backgroundColor: isDelivered ? c.greenTint : c.accentTint }}>
            <Text style={[styles.muted, { color: c.textMuted }]}>
              {t(isDelivered ? STR.deliveredNote : STR.closedNote)}
            </Text>
          </Card>
        ) : rider ? (
          <Card style={{ backgroundColor: c.card }}>
            <View style={styles.riderRow}>
              <PictureImage
                uri={pickPhoto((rider as any).photo_url, (rider as any).profile_photo_url, (rider as any).image_url)}
                kind="rider" seed={(rider as any).id ?? rider.name} label={rider.name ?? 'Rider'}
                style={{ width: 64, height: 64, borderRadius: 32, borderWidth: 2, borderColor: c.secondary }}
              />
              <View style={styles.flex}>
                <Text style={[styles.riderName, { color: c.text }]}>{rider.name ?? t(STR.riderFallback)}</Text>
                {rider.phone ? <Text style={[styles.riderMeta, { color: c.text }]}>{rider.phone}</Text> : null}
                {rider.vehicle_label || rider.vehicle_plate ? (
                  <Text style={[styles.riderMeta, { color: c.text }]}>
                    {[rider.vehicle_label, rider.vehicle_plate].filter(Boolean).join(' · ')}
                  </Text>
                ) : null}
                {rider.rating != null ? <Text style={[styles.riderMeta, { color: c.text }]}>{t(STR.rating)}: {rider.rating.toFixed(1)} / 5</Text> : null}
              </View>
            </View>
            <View style={styles.ctaRow}>
              {rider.phone ? (
                <View style={styles.ctaHalf}>
                  {/* v3: Call is the primary action — red CTA (theme red). */}
                  <AppButton label={t(STR.callRider)} variant="red" onPress={callRider} />
                </View>
              ) : null}
              {delivery?.delivery_id ? (
                <View style={styles.ctaHalf}>
                  <AppButton label={t(STR.messageRider)} variant="outline" onPress={messageRider} />
                </View>
              ) : null}
            </View>
            {delivery ? (
              <>
                <RiderLiveLine
                  latitude={delivery.live.latitude}
                  longitude={delivery.live.longitude}
                  updatedAt={delivery.live_updated_at}
                />
                {delivery.live.latitude == null || delivery.live.longitude == null ? (
                  <Text style={[styles.muted, { color: c.textMuted, marginTop: 12 }]}>
                    {t(STR.noLiveLocation)}
                  </Text>
                ) : null}
              </>
            ) : null}
          </Card>
        ) : (
          <Card style={{ backgroundColor: c.accentTint }}>
            <Text style={[styles.muted, { color: c.textMuted }]}>
              {delivery?.message ?? t(STR.noRider)}
            </Text>
          </Card>
        )}

        {/* Rider v2 live map: shop + customer + rider (rider marker
            moves with the 5s polling). Hidden after delivery — rider
            info ends on completion (Dec 9 rule). Only real coordinates
            are drawn; LiveMap shows its honest empty card otherwise. */}
        {!isClosed ? (
          <>
            <Text style={[styles.sectionTitle, { color: c.text }]}>{t(STR.liveMap)}</Text>
            <LiveMap
              shop={
                delivery?.shop_latitude != null && delivery?.shop_longitude != null
                  ? { latitude: delivery.shop_latitude, longitude: delivery.shop_longitude }
                  : null
              }
              customer={
                delivery?.customer_latitude != null && delivery?.customer_longitude != null
                  ? { latitude: delivery.customer_latitude, longitude: delivery.customer_longitude }
                  : null
              }
              rider={
                delivery && delivery.live.latitude != null && delivery.live.longitude != null
                  ? { latitude: delivery.live.latitude, longitude: delivery.live.longitude }
                  : null
              }
            />
          </>
        ) : null}

        {/* v4: Foodpanda-style timeline — 5 steps derived from the order
            status + the timeline events the API already returns. Steps
            with no data yet show "Not yet", never a fake time. The rider
            card above only renders when real rider data exists. */}
        <Text style={[styles.sectionTitle, { color: c.text }]}>{t(STR.journey)}</Text>
        <Card style={{ backgroundColor: c.card }}>
          <DeliveryTimeline
            status={orderStatus}
            events={[...orderTimeline, ...(delivery?.events ?? [])]}
            liveUpdatedAt={delivery?.live_updated_at}
          />
        </Card>

        {delivery && (delivery.events ?? []).length > 0 ? (
          <>
            <Text style={[styles.sectionTitle, { color: c.text }]}>{t(STR.updates)}</Text>
            <Card style={{ backgroundColor: c.card }}>
              {(delivery.events ?? []).map((ev, i) => {
                const dateLabel = timelineDateLabel(ev);
                return (
                  <View key={i} style={styles.timelineRow}>
                    <View style={[styles.dot, { backgroundColor: c.fillGreen, borderWidth: 2, borderColor: c.secondary }]} />
                    <View style={styles.flex}>
                      <Text style={[styles.timelineMsg, { color: c.text }]}>{timelineLabel(ev)}</Text>
                      {dateLabel ? (
                        <Text style={[styles.muted, { color: c.textMuted }]}>{dateLabel}</Text>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </Card>
          </>
        ) : null}

        {orderStatus === 'delivered' && delivery?.delivery_id ? (
          <>
            <Text style={[styles.sectionTitle, { color: c.text }]}>{t(STR.rateDelivery)}</Text>
            <Card style={{ backgroundColor: c.card }}>
              <RateDelivery deliveryId={delivery.delivery_id} />
            </Card>
          </>
        ) : null}

        <Pressable onPress={() => void load()} style={styles.refresh}>
          {/* v3: refresh is the screen's primary action — red accent. */}
          <Text style={[styles.refreshText, { color: c.yellowText }]}>{t(STR.refresh)}</Text>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: 110 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  headCard: { marginTop: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  mt: { marginTop: 10 },
  flex: { flex: 1 },
  label: { fontSize: 14 },
  sectionTitle: {
    fontSize: 18,
    fontFamily: 'BricolageGrotesque_700Bold', marginTop: 22, marginBottom: 10 },
  riderName: { fontSize: 18, fontFamily: 'BricolageGrotesque_700Bold' },
  riderRow: { flexDirection: 'row', alignItems: 'center' },
  avatar: {
    width: 52, height: 52, borderRadius: 26,
    alignItems: 'center', justifyContent: 'center',
    marginRight: 14,
  },
  avatarText: { fontSize: 22, fontFamily: 'BricolageGrotesque_700Bold' },
  ctaRow: { flexDirection: 'row', marginTop: 16, marginHorizontal: -6 },
  ctaHalf: { flex: 1, marginHorizontal: 6 },
  riderMeta: { fontSize: 14, marginTop: 4 },
  muted: { fontSize: 14, lineHeight: 20 },
  timelineRow: { flexDirection: 'row', marginBottom: 12 },
  dot: { width: 12, height: 12, borderRadius: 6, marginTop: 5, marginRight: 12 },
  timelineMsg: { fontSize: 14 },
  refresh: { marginTop: 20, alignItems: 'center', paddingVertical: 12 },
  refreshText: { fontSize: 15, fontFamily: 'BricolageGrotesque_700Bold' },
});
