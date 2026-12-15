// app/(customer)/rider/index.tsx
// Customer Rider tab: live map (shared LiveMap: shop + customer +
// rider points) with order/delivery status and rider details for the
// active delivery. Chat lives in orders/[id]/chat.
// Data: GET /orders/ + GET /rider/order/{id} via orderService, polled
// every 5s while focused so the rider marker/status stay live. Only
// real coordinates are drawn; LiveMap shows its honest empty/fallback
// card when a point is missing (native has no embedded map).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { listOrders, trackOrder, type Order, type Delivery } from '@customer/services/orderService';
import { LiveMap } from '@shared/components/LiveMap';
import { PictureImage, pickPhoto } from '@shared/components/common/PictureImage';
import { getCustomerCoordinates } from '@customer/services/customerLocationService';
import type { Coordinates } from '@customer/services/deliveryFee';
import { AppButton } from '@shared/components/common/AppButton';
import { RiderLiveLine } from '@customer/components/RiderLiveLine';
import { clearSession } from '@shared/api/client';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Logo } from '@shared/components/common/Logo';



const STR = {
  title: { en: 'Rider', ur: 'رائیڈر' },
  subtitle: { en: 'Delivery information', ur: 'ڈیلیوری کی معلومات' },
  noActive: { en: 'No active delivery', ur: 'کوئی جاری ڈیلیوری نہیں ہے' },
  noActiveBody: { en: 'When your order is on its way, the rider\'s details will appear here.', ur: 'جب آپ کا آرڈر راستے میں ہو گا تو رائیڈر کی تفصیلات یہاں نظر آئیں گی۔' },
  viewOrders: { en: 'View orders', ur: 'آرڈرز دیکھیں' },
  callRider: { en: 'Call rider', ur: 'رائیڈر کو کال کریں' },
  trackOrder: { en: 'Track order', ur: 'آرڈر دیکھیں' },
  deliveryCode: { en: 'Your delivery code', ur: 'آپ کا ڈیلیوری کوڈ' },
  deliveryCodeHint: { en: 'Tell this code to the rider when your order arrives. He enters it to complete delivery.', ur: 'جب آرڈر پہنچے تو یہ کوڈ رائیڈر کو بتائیں۔ وہ اسے درج کر کے ڈیلیوری مکمل کرے گا۔' },
  chatRider: { en: 'Chat with rider', ur: 'رائیڈر سے بات کریں' },
  noRider: { en: 'A rider has not been assigned yet.', ur: 'ابھی رائیڈر مقرر نہیں ہوا۔' },
  riderFallback: { en: 'Rider', ur: 'رائیڈر' },
  failedLoad: { en: 'The rider details could not be loaded.', ur: 'رائیڈر کی تفصیلات لوڈ نہیں ہو سکیں۔' },
  liveMap: { en: 'Live map', ur: 'لائیو نقشہ' },
  viewOrder: { en: 'View order', ur: 'آرڈر دیکھیں' },
  totalToPay: { en: 'Grand total (order + ride fare)', ur: 'کل رقم (آرڈر + رائیڈ کرایہ)' },
  orderPaidOnline: { en: 'Order price (paid online)', ur: 'آرڈر کی قیمت (آن لائن ادا شدہ)' },
  cashFare: { en: 'Cash to rider (ride fare)', ur: 'رائیڈر کو نقد (رائیڈ کرایہ)' },
  totalToPayCod: { en: 'Cash to pay rider (items + delivery)', ur: 'رائیڈر کو نقد ادائیگی (سامان + ڈیلیوری)' },
  itemsTotal: { en: 'Items total (delivery fee to be confirmed)', ur: 'سامان کی کل رقم (ڈیلیوری فیس کی تصدیق باقی ہے)' },
  useMyLocation: { en: 'Use my current location', ur: 'میری موجودہ لوکیشن استعمال کریں' },
  locationHint: { en: 'Allow location to see your home on the map.', ur: 'نقشے پر اپنا گھر دیکھنے کے لیے لوکیشن کی اجازت دیں۔' },
  statusPending: { en: 'Waiting for the shop to accept your order', ur: 'دکان کی منظوری کا انتظار ہے' },
  statusAccepted: { en: 'Shop accepted — rider is being assigned', ur: 'دکان نے منظور کر لیا — رائیڈر مقرر کیا جا رہا ہے' },
  statusPreparing: { en: 'Your order is being prepared', ur: 'آپ کا آرڈر تیار کیا جا رہا ہے' },
  statusPickedUp: { en: 'Order picked up by the rider', ur: 'رائیڈر نے آرڈر لے لیا ہے' },
  statusOnWay: { en: 'Rider is on the way to you', ur: 'رائیڈر آپ کی طرف آ رہا ہے' },
  statusDispatched: { en: 'Rider is on the way to you', ur: 'رائیڈر آپ کی طرف آ رہا ہے' },
  scheduled: { en: 'Scheduled delivery', ur: 'طے شدہ ڈیلیوری' },
  shopDistance: { en: 'Shop to your home', ur: 'دکان سے آپ کے گھر تک' },
  riderDistance: { en: 'Rider is', ur: 'رائیڈر' },
  kmAway: { en: 'km away', ur: 'کلومیٹر دور ہے' },
};

const ACTIVE = new Set(['pending', 'accepted', 'preparing', 'dispatched']);

// Most advanced active order first: a dispatched delivery outranks a
// newer pending order, so the tab always tracks the live ride.
const ACTIVE_RANK: Record<string, number> = { dispatched: 0, preparing: 1, accepted: 2, pending: 3 };


// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

function statusLabel(status: string): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

// Human status line: the delivery (ride) status wins when present
// (picked_up / on_the_way), else the order status.
function deliveryStatusEntry(orderStatus: string, deliveryStatus: string | null | undefined) {
  switch (deliveryStatus) {
    case 'picked_up': return STR.statusPickedUp;
    case 'on_the_way': return STR.statusOnWay;
    case 'accepted': return STR.statusAccepted;
    default: break;
  }
  switch (orderStatus) {
    case 'pending': return STR.statusPending;
    case 'accepted': return STR.statusAccepted;
    case 'preparing': return STR.statusPreparing;
    case 'dispatched': return STR.statusDispatched;
    default: return null;
  }
}

export default function RiderScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [order, setOrder] = useState<Order | null>(null);
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Customer pin for the map when the delivery payload has none:
  // silent (already-granted only) on load, explicit button to prompt.
  const [deviceCoords, setDeviceCoords] = useState<Coordinates | null>(null);
  const [locating, setLocating] = useState(false);

  const load = useCallback(async (silent = false) => {
    try {
      if (!silent) setError(null);
      const { orders } = await listOrders(undefined, 1, 100);
      // Only genuinely open orders: delivered/completed/cancelled/
      // rejected never appear here as an active delivery or open chat.
      const active =
        orders
          .filter((o) => ACTIVE.has((o.status ?? '').trim().toLowerCase()))
          .sort(
            (a, b) =>
              (ACTIVE_RANK[(a.status ?? '').trim().toLowerCase()] ?? 9) -
              (ACTIVE_RANK[(b.status ?? '').trim().toLowerCase()] ?? 9),
          )[0] ?? null;
      setOrder(active);
      if (active) {
        try {
          setDelivery(await trackOrder(active.id));
        } catch {
          setDelivery(null);
        }
      } else {
        setDelivery(null);
      }
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      // Silent (poll) failures must not pop an error over the live screen.
      if (!silent) setError(e instanceof Error ? e.message : t(STR.failedLoad));
    }
  }, [t]);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  useEffect(() => {
    let alive = true;
    void getCustomerCoordinates({ requestPermission: false }).then((res) => {
      if (alive && res.ok) setDeviceCoords(res.coords);
    });
    return () => { alive = false; };
  }, []);

  const captureLocation = useCallback(async () => {
    setLocating(true);
    try {
      const res = await getCustomerCoordinates();
      if (res.ok) setDeviceCoords(res.coords);
    } finally {
      setLocating(false);
    }
  }, []);

  // Live status: poll every 5s while focused and an active delivery
  // exists. Stops on blur/unmount/no-active-delivery. Polling, not
  // Realtime (see LEDGER-frontend.md). Silent refresh — no spinner.
  const hasActiveRef = useRef(false);
  hasActiveRef.current = order !== null;
  useFocusEffect(
    useCallback(() => {
      const id = setInterval(() => {
        if (!hasActiveRef.current) return;
        void load(true);
      }, 5_000);
      return () => clearInterval(id);
    }, [load]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const callRider = useCallback(() => {
    const phone = delivery?.rider?.phone;
    if (phone) Linking.openURL(`tel:${phone}`);
  }, [delivery]);

  const messageRider = useCallback(() => {
    if (!order) return;
    // Typed routes manifest regenerates on next `expo start`; cast keeps tsc green meanwhile.
    router.push({
      pathname: '/(customer)/orders/[id]/chat' as '/(customer)/orders/[id]',
      params: {
        id: order.id,
        deliveryId: delivery?.delivery_id ?? '',
        riderName: delivery?.rider?.name ?? '',
      },
    });
  }, [order, delivery]);

  // "View order" opens THIS active order's detail, not the list.
  const viewOrderPress = useCallback(() => {
    if (!order) return;
    router.push(`/(customer)/orders/${order.id}` as never);
  }, [order]);

  const trackOrderPress = useCallback(() => {
    if (!order) return;
    router.push(`/(customer)/orders/track?orderId=${encodeURIComponent(order.id)}` as never);
  }, [order]);

  // A terminal delivery (sync lag: order still dispatched) closes the
  // chat/call/code here too — completed/cancelled is never "open".
  const deliveryStatus = (delivery?.status ?? '').trim().toLowerCase();
  const chatClosed =
    delivery?.chat_closed === true ||
    ['delivered', 'completed', 'cancelled', 'canceled', 'rejected', 'failed'].includes(deliveryStatus);
  // Payable total, same as checkout/detail/list: items + delivery fee.
  const feeKnown =
    typeof order?.delivery_fee === 'number'
      ? order.delivery_fee
      : typeof delivery?.delivery_fee === 'number'
        ? delivery.delivery_fee
        : order?.fulfilment_type === 'pickup'
          ? 0
          : null;
  const payableTotal = (order?.total_amount ?? 0) + (feeKnown ?? 0);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={c.greenText} />
      </View>
    );
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: c.background }}>
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.primary} />}
    >
      <View style={{ paddingHorizontal: 18, paddingTop: 14, paddingBottom: 20, marginBottom: 16, backgroundColor: c.primaryDeep, borderBottomWidth: 4, borderBottomColor: c.secondary, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden' }}>
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '38%', backgroundColor: c.gloss }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}><Logo size={40} /></View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 24, color: c.white }}>{t(STR.title)}</Text>
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.chatTint, marginTop: 2 }}>{t(STR.subtitle)}</Text>
          </View>
          <Ionicons name="bicycle" size={28} color={c.secondary} />
        </View>
        {order ? (
          <View
            style={{
              alignSelf: 'flex-start', backgroundColor: c.fillYellow, borderRadius: 999,
              paddingHorizontal: 12, paddingVertical: 5, marginTop: 12,
            }}
          >
            {/* Status pill: yellow fill, ink label. */}
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 12, color: c.onSecondary }}>
              {statusLabel(order.status)}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={{ paddingHorizontal: 16 }}>
      {!order ? (
        <View style={{ backgroundColor: c.card, borderRadius: 24, padding: 24, alignItems: 'center', borderWidth: 1, borderColor: c.sectionBorder, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: c.accentTint, borderWidth: 2, borderColor: c.secondary, alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}><Ionicons name="bicycle-outline" size={30} color={c.accentText} /></View>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 17, color: c.text }}>
            {t(STR.noActive)}
          </Text>
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 8, textAlign: 'center' }}>
            {t(STR.noActiveBody)}
          </Text>
          <View style={{ marginTop: 16, width: '100%' }}>
            <AppButton label={t(STR.viewOrders)} onPress={() => router.push('/(customer)/orders')} variant="outline" />
          </View>
        </View>
      ) : (
        <View style={{ backgroundColor: c.card, borderRadius: 24, padding: 20, borderWidth: 1, borderColor: c.sectionBorder, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.text }}>
              Order #{order.order_number ?? order.id.slice(0, 8)}
            </Text>
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted }}>
              {statusLabel(order.status)}
            </Text>
          </View>
          {order.manager_name ? (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginTop: 4 }}>
              {order.manager_name}
            </Text>
          ) : null}
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: c.greenText, marginTop: 8 }}>
            {t(feeKnown == null ? STR.itemsTotal : order.payment_method === 'cod' ? STR.totalToPayCod : STR.totalToPay)}
            {': Rs '}{payableTotal.toFixed(2)}
          </Text>
          {/* Online product payment never pays the rider: the ride
              fare is always cash to the rider at the door. */}
          {order.payment_method !== 'cod' && feeKnown != null ? (
            <Text style={{ fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 13, color: c.textMuted, marginTop: 4 }}>
              {t(STR.orderPaidOnline)}: Rs {(order.total_amount ?? 0).toFixed(2)}
              {'\n'}{t(STR.cashFare)}: Rs {feeKnown.toFixed(2)}
            </Text>
          ) : null}
          {(order.scheduled_label ?? delivery?.scheduled_label) ? (
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: c.text, marginTop: 8 }}>
              {t(STR.scheduled)}: {order.scheduled_label ?? delivery?.scheduled_label}
            </Text>
          ) : null}
          {(order.distance_km ?? delivery?.distance_km) != null ? (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginTop: 4 }}>
              {t(STR.shopDistance)}: {(order.distance_km ?? delivery?.distance_km)?.toFixed(1)} km{feeKnown != null ? ` · Rs ${feeKnown}` : ''}
            </Text>
          ) : null}
          {delivery?.rider_to_customer_distance_km != null && !chatClosed ? (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginTop: 4 }}>
              {t(STR.riderDistance)} {delivery.rider_to_customer_distance_km.toFixed(1)} {t(STR.kmAway)}
            </Text>
          ) : null}
          {/* Live map + status: always for an active order, even before
              a rider is assigned (shop/customer points still draw). */}
          {(() => {
            const entry = deliveryStatusEntry(order.status, delivery?.status);
            return entry ? (
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.text, marginTop: 12 }}>
                {t(entry)}
              </Text>
            ) : null;
          })()}
          {(delivery?.delivery_code || order.delivery_code) && !chatClosed ? (
            <View style={{ marginTop: 16, backgroundColor: c.card, borderRadius: 16, padding: 16, alignItems: 'center', borderWidth: 2, borderColor: c.accent, borderStyle: 'dashed' }}>
              <Text style={{ fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 13, color: c.textMuted }}>
                {t(STR.deliveryCode)}
              </Text>
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 36, letterSpacing: 8, color: c.text, marginTop: 4 }}>
                {delivery?.delivery_code || order.delivery_code}
              </Text>
              <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 12, color: c.textMuted, textAlign: 'center', marginTop: 4 }}>
                {t(STR.deliveryCodeHint)}
              </Text>
            </View>
          ) : null}
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.text, marginTop: 16, marginBottom: 8 }}>
            {t(STR.liveMap)}
          </Text>
          <LiveMap
            shop={
              delivery?.shop_latitude != null && delivery?.shop_longitude != null
                ? { latitude: delivery.shop_latitude, longitude: delivery.shop_longitude }
                : null
            }
            customer={
              delivery?.customer_latitude != null && delivery?.customer_longitude != null
                ? { latitude: delivery.customer_latitude, longitude: delivery.customer_longitude }
                : deviceCoords
            }
            rider={
              delivery && delivery.live.latitude != null && delivery.live.longitude != null
                ? { latitude: delivery.live.latitude, longitude: delivery.live.longitude }
                : null
            }
          />
          {delivery?.customer_latitude == null && !deviceCoords ? (
            <View style={{ marginTop: 10 }}>
              <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginBottom: 8 }}>
                {t(STR.locationHint)}
              </Text>
              <AppButton label={t(STR.useMyLocation)} variant="outline" size="sm" loading={locating} onPress={() => void captureLocation()} />
            </View>
          ) : null}
          {delivery?.rider ? (
            <View style={{ marginTop: 16 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <PictureImage
                  uri={pickPhoto((delivery.rider as any).photo_url, (delivery.rider as any).profile_photo_url, (delivery.rider as any).image_url)}
                  kind="rider" seed={(delivery.rider as any).id ?? delivery.rider.name} label={delivery.rider.name ?? 'Rider'}
                  style={{ width: 64, height: 64, borderRadius: 32, marginRight: 14, borderWidth: 2, borderColor: c.secondary }}
                />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 18, color: c.text }}>
                    {delivery.rider.name ?? t(STR.riderFallback)}
                  </Text>
                  <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginTop: 2 }}>
                    {delivery.rider.phone ?? ''}
                  </Text>
                  {delivery.rider.vehicle_label ? (
                    <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginTop: 2 }}>
                      {delivery.rider.vehicle_label}
                      {delivery.rider.vehicle_plate ? ` · ${delivery.rider.vehicle_plate}` : ''}
                    </Text>
                  ) : null}
                </View>
              </View>
              {delivery.rider.phone && !chatClosed ? (
                <TouchableOpacity
                  onPress={callRider}
                  style={{
                    backgroundColor: c.primary, borderRadius: 14, marginTop: 16,
                    minHeight: 52, alignItems: 'center', justifyContent: 'center',
                  }}
                >
                  <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 16, color: c.white }}>
                    {t(STR.callRider)}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 12 }}>
              {delivery?.message ?? t(STR.noRider)}
            </Text>
          )}
          {delivery ? (
            <RiderLiveLine
              latitude={delivery.live.latitude}
              longitude={delivery.live.longitude}
              updatedAt={delivery.live_updated_at}
            />
          ) : null}
          <View style={{ flexDirection: 'row', columnGap: 10, marginTop: 16 }}>
            <View style={{ flex: 1 }}>
              <AppButton label={t(STR.trackOrder)} onPress={trackOrderPress} />
            </View>
            {delivery?.delivery_id && !chatClosed ? (
              <View style={{ flex: 1 }}>
                <AppButton label={t(STR.chatRider)} onPress={messageRider} variant="outline" />
              </View>
            ) : null}
          </View>
          <TouchableOpacity
            onPress={viewOrderPress}
            style={{ marginTop: 14, alignItems: 'center', minHeight: 44, justifyContent: 'center' }}
          >
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.greenText }}>
              {t(STR.viewOrder)}
            </Text>
          </TouchableOpacity>
        </View>
      )}
      </View>
      <ErrorPopup
        visible={!!error}
        message={error}
        onClose={() => setError(null)}
        onRetry={() => void load()}
      />
    </ScrollView>
    </SafeAreaView>
  );
}
