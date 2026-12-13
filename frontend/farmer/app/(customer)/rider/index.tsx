// app/(customer)/rider/index.tsx
// Rider screen (hidden route, reached from Orders): shows the active
// delivery (latest non-delivered order) with rider details. Tracking
// lives in orders/track (delivery card + timeline); chat lives in
// orders/[id]/chat.
// Data: GET /orders/ + GET /rider/order/{id} via orderService.
// Live location / chat UI only — the backend for live updates comes later;
// existing service calls are kept, no new endpoints are invented.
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
import { fetchOrders, trackOrder, type Order, type Delivery } from '../../../src/services/customer/orderService';
import { AppButton } from '../../../src/components/common/AppButton';
import { RiderLiveLine } from '../../../src/components/customer/RiderLiveLine';
import { clearSession } from '../../../src/api/client';
import { useTheme } from '../../../src/theme/ThemeContext';
import { useLanguage } from '../../../src/i18n/LanguageContext';
import { ErrorPopup } from '../../../src/components/common/ErrorPopup';

// Ink label on yellow fills (Google yellow #FBBC04) — same in both modes;
// the palette contract has no ink token, so this local const is the label colour.
const INK = '#202124';


const STR = {
  title: { en: 'Rider', ur: 'رائیڈر' },
  subtitle: { en: 'Delivery information', ur: 'ڈیلیوری کی معلومات' },
  noActive: { en: 'No active delivery', ur: 'کوئی جاری ڈیلیوری نہیں ہے' },
  noActiveBody: { en: 'When your order is on its way, the rider\'s details will appear here.', ur: 'جب آپ کا آرڈر راستے میں ہو گا تو رائیڈر کی تفصیلات یہاں نظر آئیں گی۔' },
  viewOrders: { en: 'View orders', ur: 'آرڈرز دیکھیں' },
  callRider: { en: 'Call rider', ur: 'رائیڈر کو کال کریں' },
  trackOrder: { en: 'Track order', ur: 'آرڈر دیکھیں' },
  chatRider: { en: 'Chat with rider', ur: 'رائیڈر سے بات کریں' },
  noRider: { en: 'A rider has not been assigned yet.', ur: 'ابھی رائیڈر مقرر نہیں ہوا۔' },
  riderFallback: { en: 'Rider', ur: 'رائیڈر' },
  failedLoad: { en: 'The rider details could not be loaded.', ur: 'رائیڈر کی تفصیلات لوڈ نہیں ہو سکیں۔' },
};

const ACTIVE = new Set(['pending', 'accepted', 'preparing', 'dispatched']);


// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

function statusLabel(status: string): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export default function RiderScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [order, setOrder] = useState<Order | null>(null);
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    try {
      if (!silent) setError(null);
      const orders = await fetchOrders();
      const active = orders.find((o) => ACTIVE.has(o.status)) ?? null;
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

  const trackOrderPress = useCallback(() => {
    if (!order) return;
    router.push(`/(customer)/orders/track?orderId=${encodeURIComponent(order.id)}` as never);
  }, [order]);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={c.greenText} />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.fillBlue} />}
    >
      <View style={[{ borderRadius: 20, padding: 20, marginBottom: 16, backgroundColor: c.primaryDeep }]}>
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 24, color: c.white }}>{t(STR.title)}</Text>
        <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.white, marginTop: 2 }}>
          {t(STR.subtitle)}
        </Text>
        {order ? (
          <View
            style={{
              alignSelf: 'flex-start', backgroundColor: c.fillYellow, borderRadius: 999,
              paddingHorizontal: 12, paddingVertical: 5, marginTop: 12,
            }}
          >
            {/* Status pill: yellow fill, ink label. */}
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 12, color: INK }}>
              {statusLabel(order.status)}
            </Text>
          </View>
        ) : null}
      </View>

      {!order ? (
        <View style={{ backgroundColor: c.yellowTint, borderRadius: 20, padding: 24, alignItems: 'center', borderWidth: 1, borderColor: c.border, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 }}>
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
        <View style={{ backgroundColor: c.greenTint, borderRadius: 20, padding: 20, borderWidth: 1, borderColor: c.border, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 }}>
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
          {delivery?.rider ? (
            <View style={{ marginTop: 16 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View
                  style={{
                    width: 56, height: 56, borderRadius: 28, backgroundColor: c.fillBlue,
                    alignItems: 'center', justifyContent: 'center', marginRight: 14,
                  }}
                >
                  <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 20, color: c.white }}>
                    {(delivery.rider.name ?? 'R').charAt(0).toUpperCase()}
                  </Text>
                </View>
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
              {delivery.rider.phone ? (
                <TouchableOpacity
                  onPress={callRider}
                  style={{
                    backgroundColor: c.fillGreen, borderRadius: 8, marginTop: 16,
                    minHeight: 52, alignItems: 'center', justifyContent: 'center',
                  }}
                >
                  <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 16, color: c.white }}>
                    {t(STR.callRider)}
                  </Text>
                </TouchableOpacity>
              ) : null}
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
                {delivery?.delivery_id ? (
                  <View style={{ flex: 1 }}>
                    <AppButton label={t(STR.chatRider)} onPress={messageRider} variant="outline" />
                  </View>
                ) : null}
              </View>
            </View>
          ) : (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 12 }}>
              {t(STR.noRider)}
            </Text>
          )}
          <TouchableOpacity
            onPress={() => router.push('/(customer)/orders')}
            style={{ marginTop: 14, alignItems: 'center', minHeight: 44, justifyContent: 'center' }}
          >
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.greenText }}>
              {t(STR.viewOrders)} →
            </Text>
          </TouchableOpacity>
        </View>
      )}
      <ErrorPopup
        visible={!!error}
        message={error}
        onClose={() => setError(null)}
        onRetry={() => void load()}
      />
    </ScrollView>
  );
}
