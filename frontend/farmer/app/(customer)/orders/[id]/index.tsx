// Order detail: items, totals, payment status, timeline, cancel / reorder / track.
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, Alert } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Screen } from '../../../../src/components/common/Screen';
import { Card } from '../../../../src/components/common/Card';
import { AppButton } from '../../../../src/components/common/AppButton';
import { colors } from '../../../../src/theme/colors';
import { ErrorPopup, friendlyErrorMessage } from '../../../../src/components/common/ErrorPopup';
import { OrderStatusChip, statusCardStyle } from '../../../../src/components/customer/OrderStatusChip';
import { ShopBadge } from '../../../../src/components/common/ShopBadge';
import { RateDelivery } from '../../../../src/components/customer/RateDelivery';
import {
  CANCELLABLE,
  cancelOrder,
  getOrder,
  reorder,
  statusLabel,
  trackOrder,
  type TimelineEvent,
} from '../../../../src/services/customer/orderService';
import { clearSession } from '../../../../src/api/client';
import type { Order } from '../../../../src/types/customerModels';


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
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = Array.isArray(id) ? id[0] : id;
  const [order, setOrder] = useState<Order | null>(null);
  // Delivery id for the Rate delivery action (delivered orders only).
  // Loaded best-effort like the Rider tab: a missing delivery never
  // blocks the order detail.
  const [deliveryId, setDeliveryId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    // Missing orderId used to return before setLoading(false), leaving the
    // spinner on screen forever. Show the error state instead.
    if (!orderId) {
      setLoading(false);
      setError('No order was selected. Please open an order from My Orders.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setOrder(await getOrder(orderId));
      try {
        const del = await trackOrder(orderId);
        setDeliveryId(del.delivery_id ?? null);
      } catch {
        setDeliveryId(null);
      }
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(e instanceof Error ? e.message : 'Failed to load order.');
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    load();
  }, [load]);

  const onCancel = useCallback(() => {
    Alert.alert('Cancel order?', 'This cannot be undone.', [
      { text: 'Keep order', style: 'cancel' },
      {
        text: 'Cancel order',
        style: 'destructive',
        onPress: async () => {
          setActing(true);
          try {
            const updated = await cancelOrder(orderId);
            setOrder(updated);
          } catch (e) {
            if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
            Alert.alert('Cancel failed', friendlyErrorMessage(e, 'Try again.'));
          } finally {
            setActing(false);
          }
        },
      },
    ]);
  }, [orderId]);

  const onReorder = useCallback(async () => {
    setActing(true);
    try {
      const res = await reorder(orderId);
      Alert.alert(
        'Added to cart',
        `${res.added_items} items (Rs ${res.total_amount.toFixed(2)}) copied to your cart.`,
        [{ text: 'Go to cart', onPress: () => router.push('/(customer)/cart' as never) }, { text: 'Stay' }],
      );
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      Alert.alert('Reorder failed', friendlyErrorMessage(e, 'Try again.'));
    } finally {
      setActing(false);
    }
  }, [orderId]);

  if (loading) {
    return (
      <Screen title="Order">
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.forest} />
        </View>
      </Screen>
    );
  }

  if (error || !order) {
    return (
      <Screen title="Order">
        <ErrorPopup
          visible
          message={error ?? 'Order not found.'}
          onClose={() => setError(null)}
          onRetry={load}
          dismissable={false}
        />
      </Screen>
    );
  }

  const cancellable = CANCELLABLE.has(order.status);

  return (
    <Screen title={order.order_number != null ? `Order #${order.order_number}` : `Order #${String(order.id ?? '').slice(0, 8)}`}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Card style={[styles.headCard, statusCardStyle(order.status)]}>
          <View style={styles.row}>
            <OrderStatusChip status={order.status} />
            <Text style={styles.total}>Rs {(order.total_amount ?? 0).toFixed(2)}</Text>
          </View>
          <Text style={styles.meta}>
            Placed {order.created_at ? new Date(order.created_at).toLocaleString() : '—'}
          </Text>
          <Text style={styles.meta}>
            Payment: {order.payment_method ? order.payment_method.replace('_', ' ').toUpperCase() : '—'}
          </Text>
          {order.manager_name ? (
            <View style={styles.shopRow}>
              <Text style={styles.meta} numberOfLines={1}>Shop: {order.manager_name}</Text>
              <ShopBadge isVerified={order.manager_is_verified} hasIot={order.manager_has_iot_device} />
            </View>
          ) : null}
          <Text style={styles.meta}>Ref: {String(order.id ?? '').slice(0, 8)}</Text>
        </Card>

        <Text style={styles.sectionTitle}>Items</Text>
        <Card>
          {(order.items ?? []).map((it) => (
            <View key={it.id} style={styles.lineRow}>
              <View style={styles.flex}>
                <Text style={styles.itemName}>{it.product_name || 'Product'}</Text>
                <Text style={styles.muted}>Qty {it.quantity ?? 0} × Rs {(it.unit_price ?? 0).toFixed(2)}</Text>
              </View>
              <Text style={styles.lineAmount}>Rs {(it.line_total ?? 0).toFixed(2)}</Text>
            </View>
          ))}
          <View style={styles.divider} />
          <View style={styles.lineRow}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalAmount}>Rs {(order.total_amount ?? 0).toFixed(2)}</Text>
          </View>
        </Card>

        {(order.timeline ?? []).length > 0 ? (
          <>
            <Text style={styles.sectionTitle}>Delivery timeline</Text>
            <Card>
              {(order.timeline ?? []).map((ev, i) => {
                const label = timelineLabel(ev) || statusLabel(order.status);
                const dateLabel = timelineDateLabel(ev);
                return (
                  <View key={i} style={styles.timelineRow}>
                    <View style={styles.dot} />
                    <View style={styles.flex}>
                      <Text style={styles.timelineMsg}>{label}</Text>
                      {dateLabel ? <Text style={styles.muted}>{dateLabel}</Text> : null}
                    </View>
                  </View>
                );
              })}
            </Card>
          </>
        ) : null}

        <View style={styles.cta}>
          <AppButton
            label="Track Delivery"
            onPress={() => router.push({ pathname: '/(customer)/orders/track', params: { orderId: order.id } } as never)}
          />
          <View style={styles.gap} />
          <AppButton label="Reorder" variant="outline" onPress={onReorder} loading={acting} />
          {cancellable ? (
            <>
              <View style={styles.gap} />
              <AppButton label="Cancel Order" variant="danger" onPress={onCancel} loading={acting} />
            </>
          ) : null}
        </View>

        {order.status === 'delivered' && deliveryId ? (
          <>
            <Text style={styles.sectionTitle}>Rate delivery</Text>
            <Card>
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
  errorText: { color: colors.danger, marginBottom: 12, textAlign: 'center' },
  headCard: { marginTop: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  flex: { flex: 1 },
  total: { fontSize: 22, color: colors.forest, fontFamily: 'BricolageGrotesque_700Bold' },
  meta: { fontSize: 13, color: colors.sage, marginTop: 6 },
  shopRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 },
  sectionTitle: {
    fontSize: 17, color: colors.ink,
    fontFamily: 'BricolageGrotesque_700Bold', marginTop: 20, marginBottom: 10 },
  lineRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  itemName: { fontSize: 15, fontWeight: '600', color: colors.ink },
  lineAmount: { fontSize: 15, fontWeight: '600', color: colors.ink },
  muted: { fontSize: 12, color: colors.sage, marginTop: 2 },
  divider: { height: 1, backgroundColor: colors.line, marginVertical: 10 },
  totalLabel: { fontSize: 16, color: colors.ink, fontFamily: 'BricolageGrotesque_700Bold' },
  totalAmount: { fontSize: 18, color: colors.forest, fontFamily: 'BricolageGrotesque_700Bold' },
  timelineRow: { flexDirection: 'row', marginBottom: 12 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.amber, marginTop: 5, marginRight: 12 },
  timelineMsg: { fontSize: 14, color: colors.ink },
  cta: { marginTop: 24 },
  gap: { height: 12 },
});
