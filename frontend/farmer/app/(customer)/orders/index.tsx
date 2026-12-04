// My Orders — list of the customer's orders with status chips.
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator, RefreshControl } from 'react-native';
import { router } from 'expo-router';
import { Screen } from '../../../src/components/common/Screen';
import { Card } from '../../../src/components/common/Card';
import { colors } from '../../../src/theme/colors';
import { ErrorPopup } from '../../../src/components/common/ErrorPopup';
import { OrderStatusChip, statusCardStyle, statusColors } from '../../../src/components/customer/OrderStatusChip';
import { listOrders } from '../../../src/services/customer/orderService';
import { ShopBadge } from '../../../src/components/common/ShopBadge';
import { clearSession } from '../../../src/api/client';
import type { Order, OrderStatus } from '../../../src/types/customerModels';

const FILTERS = ['all', 'pending', 'accepted', 'preparing', 'dispatched', 'delivered', 'cancelled', 'rejected'] as const;

const ACTIVE_STATUSES = new Set(['pending', 'accepted', 'preparing', 'dispatched']);


// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

export default function OrdersScreen() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (status?: OrderStatus) => {
    setError(null);
    try {
      const list = await listOrders(status);
      setOrders(list.orders);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(e instanceof Error ? e.message : 'Failed to load orders.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    load(filter === 'all' ? undefined : filter);
  }, [filter, load]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    load(filter === 'all' ? undefined : filter);
  }, [filter, load]);

  const activeOrder = orders.find((o) => ACTIVE_STATUSES.has(o.status));

  // Per-customer number is the headline; the hash id only fills in when an
  // older response has no number yet.
  function orderTitle(o: Order): string {
    return `Order #${o.order_number ?? String(o.id ?? '').slice(0, 8)}`;
  }

  const renderItem = ({ item }: { item: Order }) => {
    const items = item.items ?? [];
    const shown = items.slice(0, 3);
    return (
    <Pressable onPress={() => router.push(`/(customer)/orders/${item.id}` as never)}>
      <Card style={[styles.card, statusCardStyle(item.status)]}>
        <View style={styles.row}>
          <View style={styles.flex}>
            <Text style={styles.orderId} numberOfLines={1}>
              {orderTitle(item)}
            </Text>
            {shown.map((it) => (
              <Text key={it.id} style={styles.meta} numberOfLines={1}>
                {it.product_name || 'Product'} × {it.quantity ?? 0}
              </Text>
            ))}
            {items.length > shown.length ? (
              <Text style={styles.meta}>+ {items.length - shown.length} more items</Text>
            ) : null}
            {item.manager_name ? (
              <View style={styles.shopRow}>
                <Text style={styles.meta} numberOfLines={1}>Shop: {item.manager_name}</Text>
                <ShopBadge isVerified={item.manager_is_verified} hasIot={item.manager_has_iot_device} />
              </View>
            ) : null}
            <Text style={styles.meta}>
              Rs {(item.total_amount ?? 0).toFixed(2)}
            </Text>
            <Text style={styles.date}>
              {item.created_at ? new Date(item.created_at).toLocaleDateString() : ''}
              {item.payment_method ? ` · ${item.payment_method.replace('_', ' ').toUpperCase()}` : ''}
            </Text>
          </View>
          <OrderStatusChip status={item.status} />
        </View>
      </Card>
    </Pressable>
    );
  };

  return (
    <Screen title="My Orders" subtitle="Track your milk orders">
      <View style={styles.filters}>
        <FlatList
          horizontal
          data={FILTERS as unknown as string[]}
          keyExtractor={(f) => f}
          showsHorizontalScrollIndicator={false}
          renderItem={({ item: f }) => {
            const c = statusColors(f);
            const selected = filter === f;
            const selectedBg = f === 'all' ? colors.forest : c.fg;
            return (
              <Pressable
                onPress={() => setFilter(f as (typeof FILTERS)[number])}
                style={[
                  styles.filterPill,
                  { backgroundColor: c.bg, borderColor: c.fg },
                  selected && { backgroundColor: selectedBg, borderColor: selectedBg },
                ]}
              >
                <Text style={[styles.filterText, { color: c.fg }, selected && styles.filterTextActive]}>
                  {f === 'all' ? 'All' : f.charAt(0).toUpperCase() + f.slice(1)}
                </Text>
              </Pressable>
            );
          }}
        />
      </View>
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.forest} />
        </View>
      ) : (
        <>
          {activeOrder ? (
            <Card style={[styles.activeCard, statusCardStyle(activeOrder.status)]}>
              <View style={styles.row}>
                <View style={styles.flex}>
                  <Text style={styles.activeTitle}>Active delivery</Text>
                  <Text style={styles.meta}>
                    {orderTitle(activeOrder)} · {(activeOrder.status ?? '').charAt(0).toUpperCase() + (activeOrder.status ?? '').slice(1)}
                  </Text>
                </View>
                <OrderStatusChip status={activeOrder.status} />
              </View>
              <Pressable
                onPress={() => router.push(`/(customer)/orders/track?orderId=${encodeURIComponent(activeOrder.id)}` as never)}
                style={styles.trackButton}
              >
                <Text style={[styles.trackText, { color: statusColors(activeOrder.status).fg }]}>Track delivery →</Text>
              </Pressable>
            </Card>
          ) : null}
          <FlatList
          data={orders}
          keyExtractor={(o) => o.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.muted}>No orders yet.</Text>
            </View>
          }
        />
        </>
      )}
      <ErrorPopup
        visible={!!error}
        message={error}
        onClose={() => setError(null)}
        onRetry={() => { setLoading(true); load(filter === 'all' ? undefined : filter); }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  filters: { marginVertical: 8 },
  filterPill: {
    borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8,
    backgroundColor: colors.ivory, marginRight: 8, borderWidth: 1, borderColor: colors.line,
  },
  filterText: { fontSize: 13, fontWeight: '600', color: colors.ink },
  filterTextActive: { color: colors.ivory },
  list: { paddingBottom: 24 },
  card: { marginBottom: 10 },
  activeCard: { marginBottom: 12 },
  activeTitle: { fontSize: 16, color: colors.ink, fontFamily: 'BricolageGrotesque_700Bold' },
  trackButton: { marginTop: 12, alignItems: 'center', minHeight: 44, justifyContent: 'center' },
  trackText: { fontSize: 15, color: colors.forest, fontFamily: 'BricolageGrotesque_700Bold' },
  row: { flexDirection: 'row', alignItems: 'center' },
  shopRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  flex: { flex: 1, marginRight: 8 },
  orderId: { fontSize: 16, color: colors.ink, fontFamily: 'BricolageGrotesque_700Bold' },
  meta: { fontSize: 14, color: colors.ink, marginTop: 4 },
  date: { fontSize: 12, color: colors.sage, marginTop: 2 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 60 },
  muted: { fontSize: 14, color: colors.sage },
  errorText: { color: colors.danger, marginBottom: 12, textAlign: 'center' },
});
