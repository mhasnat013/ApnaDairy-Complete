// app/(customer)/rider/index.tsx
// Rider screen (hidden route, reached from Orders): shows the active
// delivery (latest non-delivered order) with rider details. Tracking
// lives in orders/track (delivery card + timeline); chat lives in
// orders/[id]/chat.
// Data: GET /orders/ + GET /rider/order/{id} via orderService.
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { fetchOrders, trackOrder, type Order, type Delivery } from '../../../src/services/customer/orderService';
import { AppButton } from '../../../src/components/common/AppButton';
import { RiderLiveLine } from '../../../src/components/customer/RiderLiveLine';
import { clearSession } from '../../../src/api/client';
import { colors } from '../../../src/theme/colors';
import { font } from '../../../src/theme/theme';

const F = font.family;

const ACTIVE = new Set(['pending', 'accepted', 'preparing', 'dispatched']);


// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

export default function RiderScreen(): React.JSX.Element {
  const [order, setOrder] = useState<Order | null>(null);
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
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
      setError(e instanceof Error ? e.message : 'The rider details could not be loaded.');
    }
  }, []);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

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

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={colors.forest} />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.cream }}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.forest} />}
    >
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 24, color: colors.ink }}>Rider</Text>
      <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: colors.sage, marginTop: 2, marginBottom: 16 }}>
        Delivery information
      </Text>

      {error ? (
        <View style={{ backgroundColor: colors.dangerTint, borderRadius: 16, padding: 14, marginBottom: 12 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: colors.ink }}>{error}</Text>
        </View>
      ) : null}

      {!order ? (
        <View style={{ backgroundColor: colors.ivory, borderRadius: 20, padding: 24, alignItems: 'center' }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 17, color: colors.ink }}>
            No active delivery
          </Text>
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: colors.sage, marginTop: 8, textAlign: 'center' }}>
            When your order is on its way, the rider's details will appear here.
          </Text>
          <View style={{ marginTop: 16, width: '100%' }}>
            <AppButton label="View orders" onPress={() => router.push('/(customer)/orders')} variant="outline" />
          </View>
        </View>
      ) : (
        <View style={{ backgroundColor: colors.ivory, borderRadius: 20, padding: 20 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: colors.sage }}>Order #{order.order_number ?? order.id.slice(0, 8)}</Text>
          {delivery?.rider ? (
            <View style={{ marginTop: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View
                  style={{
                    width: 56, height: 56, borderRadius: 28, backgroundColor: colors.forest,
                    alignItems: 'center', justifyContent: 'center', marginRight: 14,
                  }}
                >
                  <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 20, color: colors.cream }}>
                    {(delivery.rider.name ?? 'R').charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 18, color: colors.ink }}>
                    {delivery.rider.name ?? 'Rider'}
                  </Text>
                  <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: colors.sage, marginTop: 2 }}>
                    {delivery.rider.phone ?? ''}
                  </Text>
                </View>
              </View>
              {delivery.rider.phone ? (
                <TouchableOpacity
                  onPress={callRider}
                  style={{
                    backgroundColor: colors.forest, borderRadius: 999, marginTop: 16,
                    minHeight: 52, alignItems: 'center', justifyContent: 'center',
                  }}
                >
                  <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 16, color: colors.cream }}>
                    Call rider
                  </Text>
                </TouchableOpacity>
              ) : null}
              {delivery?.delivery_id ? (
                <TouchableOpacity
                  onPress={messageRider}
                  style={{ marginTop: 12, alignItems: 'center', minHeight: 44, justifyContent: 'center' }}
                >
                  <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: colors.forest }}>
                    Message rider →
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
            </View>
          ) : (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: colors.sage, marginTop: 12 }}>
              A rider has not been assigned yet.
            </Text>
          )}
          <TouchableOpacity
            onPress={() => router.push(`/(customer)/orders/track?orderId=${encodeURIComponent(order.id)}` as never)}
            style={{ marginTop: 14, alignItems: 'center', minHeight: 44, justifyContent: 'center' }}
          >
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: colors.forest }}>
              Track order →
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </ScrollView>
  );
}
