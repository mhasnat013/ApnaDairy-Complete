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
import { gradientBackground } from '../../../src/theme/gradient';
import { ErrorPopup } from '../../../src/components/common/ErrorPopup';
import { font } from '../../../src/theme/theme';

const F = font.family;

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

  const trackOrderPress = useCallback(() => {
    if (!order) return;
    router.push(`/(customer)/orders/track?orderId=${encodeURIComponent(order.id)}` as never);
  }, [order]);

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
      <View style={[{ borderRadius: 20, padding: 20, marginBottom: 16 }, gradientBackground]}>
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 24, color: colors.cream }}>Rider</Text>
        <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: colors.chatTint, marginTop: 2 }}>
          Delivery information
        </Text>
        {order ? (
          <View
            style={{
              alignSelf: 'flex-start', backgroundColor: colors.amber, borderRadius: 999,
              paddingHorizontal: 12, paddingVertical: 5, marginTop: 12,
            }}
          >
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 12, color: colors.ink }}>
              {statusLabel(order.status)}
            </Text>
          </View>
        ) : null}
      </View>

      {!order ? (
        <View style={{ backgroundColor: colors.ivory, borderRadius: 20, padding: 24, alignItems: 'center', borderWidth: 1, borderColor: colors.line }}>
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
        <View style={{ backgroundColor: colors.ivory, borderRadius: 20, padding: 20, borderWidth: 1, borderColor: colors.line }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: colors.ink }}>
              Order #{order.order_number ?? order.id.slice(0, 8)}
            </Text>
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: colors.sage }}>
              {statusLabel(order.status)}
            </Text>
          </View>
          {order.manager_name ? (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: colors.sage, marginTop: 4 }}>
              {order.manager_name}
            </Text>
          ) : null}
          {delivery?.rider ? (
            <View style={{ marginTop: 16 }}>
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
                  {delivery.rider.vehicle_label ? (
                    <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: colors.sage, marginTop: 2 }}>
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
                    backgroundColor: colors.forest, borderRadius: 999, marginTop: 16,
                    minHeight: 52, alignItems: 'center', justifyContent: 'center',
                  }}
                >
                  <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 16, color: colors.cream }}>
                    Call rider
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
                  <AppButton label="Track order" onPress={trackOrderPress} />
                </View>
                {delivery?.delivery_id ? (
                  <View style={{ flex: 1 }}>
                    <AppButton label="Chat with rider" onPress={messageRider} variant="outline" />
                  </View>
                ) : null}
              </View>
            </View>
          ) : (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: colors.sage, marginTop: 12 }}>
              A rider has not been assigned yet.
            </Text>
          )}
          <TouchableOpacity
            onPress={() => router.push('/(customer)/orders')}
            style={{ marginTop: 14, alignItems: 'center', minHeight: 44, justifyContent: 'center' }}
          >
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: colors.forest }}>
              View orders →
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
