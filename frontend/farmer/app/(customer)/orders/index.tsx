// My Orders — list of the customer's orders with status chips.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator, RefreshControl } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen } from '../../../src/components/common/Screen';
import { Card } from '../../../src/components/common/Card';
import { colors } from '../../../src/theme/colors';
import { gradientBackground } from '../../../src/theme/gradient';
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
  // Unfiltered list for the dashboard counts (total / pending / paid),
  // so a status filter never shrinks them.
  const [allOrders, setAllOrders] = useState<Order[]>([]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (status?: OrderStatus) => {
    setError(null);
    try {
      // The dashboard counts always come from the unfiltered list; the
      // displayed rows come from the filtered one.
      const [allList, filteredList] = await Promise.all([
        listOrders(undefined),
        status === undefined ? Promise.resolve(null) : listOrders(status),
      ]);
      setAllOrders(allList.orders);
      setOrders((filteredList ?? allList).orders);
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

  // Dashboard counts from the unfiltered list, so a status filter never
  // shrinks them. The Order type has no payment_status field, so "Paid"
  // counts delivered orders.
  const stats = useMemo(() => ({
    total: allOrders.length,
    pending: allOrders.filter((o) => o.status === 'pending').length,
    paid: allOrders.filter((o) => o.status === 'delivered').length,
  }), [allOrders]);

  const activeOrder = orders.find((o) => ACTIVE_STATUSES.has(o.status));

  // Per-customer number is the headline; the hash id only fills in when an
  // older response has no number yet.
  function orderTitle(o: Order): string {
    return `Order #${o.order_number ?? String(o.id ?? '').slice(0, 8)}`;
  }

  const renderItem = ({ item }: { item: Order }) => {
    return (
    <Pressable onPress={() => router.push(`/(customer)/orders/${item.id}` as never)}>
      <Card style={[styles.card, statusCardStyle(item.status)]}>
        <View style={styles.row}>
          <View style={styles.flex}>
            <Text style={styles.orderId} numberOfLines={1}>
              {orderTitle(item)}
            </Text>
            {item.manager_name ? (
              <View style={styles.shopRow}>
                <Text style={styles.meta} numberOfLines={1}>{item.manager_name}</Text>
                <ShopBadge isVerified={item.manager_is_verified} hasIot={item.manager_has_iot_device} />
              </View>
            ) : null}
            <Text style={styles.date}>
              {item.created_at ? new Date(item.created_at).toLocaleDateString() : ''}
              {item.payment_method ? ` · ${item.payment_method.replace('_', ' ').toUpperCase()}` : ''}
            </Text>
          </View>
          <View style={styles.rightCol}>
            <Text style={styles.total}>Rs {(item.total_amount ?? 0).toFixed(2)}</Text>
            <OrderStatusChip status={item.status} />
          </View>
        </View>
      </Card>
    </Pressable>
    );
  };

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.flex}>
          <Text style={styles.title}>My Orders</Text>
          <Text style={styles.subtitle}>Track your milk orders</Text>
        </View>
        <Pressable
          onPress={() => router.push('/(customer)/cart' as never)}
          style={styles.cartButton}
          accessibilityLabel="Open cart"
          accessibilityRole="button"
        >
          <Ionicons name="cart-outline" size={24} color={colors.forest} />
          <Text style={styles.cartLabel}>Cart</Text>
        </Pressable>
      </View>
      <View style={styles.dashboard}>
        <View style={[styles.statCard, gradientBackground]}>
          <Text style={styles.statValueLight}>{stats.total}</Text>
          <Text style={styles.statLabelLight}>Total orders</Text>
        </View>
        <Card style={styles.statCard}>
          <Text style={styles.statValue}>{stats.pending}</Text>
          <Text style={styles.statLabel}>Pending</Text>
        </Card>
        <Card style={styles.statCard}>
          <Text style={styles.statValue}>{stats.paid}</Text>
          <Text style={styles.statLabel}>Paid</Text>
        </Card>
      </View>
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
  header: { flexDirection: 'row', alignItems: 'center', paddingTop: 12, paddingBottom: 8 },
  title: { fontSize: 24, color: colors.ink, fontFamily: 'BricolageGrotesque_700Bold' },
  subtitle: { fontSize: 14, color: colors.sage, marginTop: 4 },
  cartButton: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: colors.ivory, borderWidth: 1, borderColor: colors.line,
    borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8, minHeight: 44,
  },
  cartLabel: { fontSize: 14, fontWeight: '600', color: colors.forest },
  dashboard: { flexDirection: 'row', gap: 8, marginTop: 8 },
  statCard: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 12, marginBottom: 0 },
  statValue: { fontSize: 20, color: colors.ink, fontFamily: 'BricolageGrotesque_700Bold' },
  statLabel: { fontSize: 12, color: colors.sage, marginTop: 2 },
  statValueLight: { fontSize: 20, color: colors.ivory, fontFamily: 'BricolageGrotesque_700Bold' },
  statLabelLight: { fontSize: 12, color: colors.ivory, marginTop: 2 },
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
  rightCol: { alignItems: 'flex-end', gap: 8 },
  total: { fontSize: 15, fontWeight: '700', color: colors.ink },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 60 },
  muted: { fontSize: 14, color: colors.sage },
  errorText: { color: colors.danger, marginBottom: 12, textAlign: 'center' },
});
