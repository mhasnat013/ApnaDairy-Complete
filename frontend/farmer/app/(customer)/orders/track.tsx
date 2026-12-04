// Delivery tracking: rider card, status timeline, call + message rider.
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, Linking, Pressable } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen } from '../../../src/components/common/Screen';
import { Card } from '../../../src/components/common/Card';
import { AppButton } from '../../../src/components/common/AppButton';
import { useTheme } from '../../../src/theme/ThemeContext';
import { useLanguage } from '../../../src/i18n/LanguageContext';
import { ErrorPopup } from '../../../src/components/common/ErrorPopup';
import { OrderStatusChip, statusCardStyle } from '../../../src/components/customer/OrderStatusChip';
import { RiderLiveLine } from '../../../src/components/customer/RiderLiveLine';
import { RateDelivery } from '../../../src/components/customer/RateDelivery';
import {
  trackOrder,
  getOrder,
  type Delivery,
  type TimelineEvent,
} from '../../../src/services/customer/orderService';
import { clearSession } from '../../../src/api/client';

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
  riderFallback: { en: 'Rider', ur: 'رائیڈر' },
  rating: { en: 'Rating', ur: 'درجہ بندی' },
  currentStage: { en: 'Current stage', ur: 'موجودہ مرحلہ' },
  journeyEnded: { en: 'Order', ur: 'آرڈر' },
  journeyEndedSuffix: { en: '— journey ended.', ur: '— سفر ختم ہو گیا۔' },
  placed: { en: 'Order placed', ur: 'آرڈر دے دیا گیا' },
  accepted: { en: 'Accepted', ur: 'قبول کر لیا گیا' },
  preparing: { en: 'Preparing', ur: 'تیار ہو رہا ہے' },
  dispatched: { en: 'Dispatched', ur: 'روانہ کر دیا گیا' },
  delivered: { en: 'Delivered', ur: 'پہنچ گیا' },
  noOrder: { en: 'No order was selected. Please open an order from My Orders.', ur: 'کوئی آرڈر منتخب نہیں ہوا۔ براہ کرم میرے آرڈرز سے آرڈر کھولیں۔' },
  failedLoad: { en: 'Failed to load delivery.', ur: 'ڈیلیوری لوڈ نہیں ہو سکی۔' },
};

/** Fixed 5-stage journey. Order status vocabulary matches the DB CHECK constraint. */
const JOURNEY_KEYS = ['placed', 'accepted', 'preparing', 'dispatched', 'delivered'] as const;

/** Map the current order status to a journey index (cancelled/rejected = -1). */
function journeyIndex(status: string): number {
  const order = ['pending', 'accepted', 'preparing', 'dispatched', 'delivered'];
  return order.indexOf(status); // -1 for cancelled / rejected / unknown
}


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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const journeyLabels = [STR.placed, STR.accepted, STR.preparing, STR.dispatched, STR.delivered];

  const load = useCallback(async () => {
    // Missing orderId used to return before setLoading(false), leaving the
    // spinner on screen forever. Show the error state instead.
    if (!oid) {
      setLoading(false);
      setError(t(STR.noOrder));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [del, ord] = await Promise.all([
        trackOrder(oid).catch(() => null),
        getOrder(oid),
      ]);
      setDelivery(del);
      setOrderStatus(ord.status);
      setOrderNumber(ord.order_number ?? null);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(e instanceof Error ? e.message : t(STR.failedLoad));
    } finally {
      setLoading(false);
    }
  }, [oid, t]);

  useEffect(() => {
    load();
  }, [load]);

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

  const riderInitial = (delivery?.rider?.name ?? 'R').trim().charAt(0).toUpperCase() || 'R';
  const stage = journeyIndex(orderStatus);

  if (loading) {
    return (
      <Screen title={t(STR.title)} backgroundColor={c.background}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={c.primary} />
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

        <Text style={[styles.sectionTitle, { color: c.text }]}>{t(STR.rider)}</Text>
        {rider ? (
          <Card>
            <View style={styles.riderRow}>
              <View style={[styles.avatar, { backgroundColor: c.primary }]}>
                <Text style={[styles.avatarText, { color: c.card }]}>{riderInitial}</Text>
              </View>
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
              <RiderLiveLine
                latitude={delivery.live.latitude}
                longitude={delivery.live.longitude}
                updatedAt={delivery.live_updated_at}
              />
            ) : null}
          </Card>
        ) : (
          <Card>
            <Text style={[styles.muted, { color: c.textMuted }]}>
              {delivery?.message ?? t(STR.noRider)}
            </Text>
          </Card>
        )}

        <Text style={[styles.sectionTitle, { color: c.text }]}>{t(STR.journey)}</Text>
        <Card>
          {JOURNEY_KEYS.map((key, i) => {
            const done = stage >= 0 && i <= stage;
            const current = stage >= 0 && i === stage;
            return (
              <View key={key} style={styles.journeyRow}>
                <View style={styles.journeyRail}>
                  <View style={[styles.journeyDot, { backgroundColor: c.line, borderColor: c.line }, done && { backgroundColor: c.primary, borderColor: c.primary }, current && { backgroundColor: c.accent, borderColor: c.accent }]} />
                  {i < JOURNEY_KEYS.length - 1 ? (
                    <View style={[styles.journeyLine, { backgroundColor: c.line }, i < stage && { backgroundColor: c.primary }]} />
                  ) : null}
                </View>
                <View style={styles.flex}>
                  <Text style={[styles.journeyLabel, { color: c.textMuted }, done && { color: c.text }]}>
                    {t(journeyLabels[i])}
                  </Text>
                  {current ? <Text style={[styles.journeyNow, { color: c.accent }]}>{t(STR.currentStage)}</Text> : null}
                </View>
              </View>
            );
          })}
          {stage < 0 ? (
            <Text style={[styles.muted, { color: c.textMuted }]}>{t(STR.journeyEnded)} {orderStatus}{t(STR.journeyEndedSuffix)}</Text>
          ) : null}
        </Card>

        {delivery && (delivery.events ?? []).length > 0 ? (
          <>
            <Text style={[styles.sectionTitle, { color: c.text }]}>{t(STR.updates)}</Text>
            <Card>
              {(delivery.events ?? []).map((ev, i) => {
                const dateLabel = timelineDateLabel(ev);
                return (
                  <View key={i} style={styles.timelineRow}>
                    <View style={[styles.dot, { backgroundColor: c.accent }]} />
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
            <Card>
              <RateDelivery deliveryId={delivery.delivery_id} />
            </Card>
          </>
        ) : null}

        <Pressable onPress={load} style={styles.refresh}>
          {/* v3: refresh is the screen's primary action — red accent. */}
          <Text style={[styles.refreshText, { color: c.crimson }]}>{t(STR.refresh)}</Text>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: 32 },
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
  journeyRow: { flexDirection: 'row', marginBottom: 4 },
  journeyRail: { alignItems: 'center', marginRight: 14, width: 16 },
  journeyDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2 },
  journeyLine: { width: 2, flex: 1, minHeight: 22, marginVertical: 2 },
  journeyLabel: { fontSize: 15, fontFamily: 'BricolageGrotesque_600SemiBold' },
  journeyNow: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  riderMeta: { fontSize: 14, marginTop: 4 },
  muted: { fontSize: 14, lineHeight: 20 },
  timelineRow: { flexDirection: 'row', marginBottom: 12 },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 5, marginRight: 12 },
  timelineMsg: { fontSize: 14 },
  refresh: { marginTop: 20, alignItems: 'center', paddingVertical: 12 },
  refreshText: { fontSize: 15, fontFamily: 'BricolageGrotesque_700Bold' },
});
