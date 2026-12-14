// My Orders — list of the customer's orders with status chips.
//
// BILAL BUG FIX (2026-12-04): Bilal Ahmed has 14 real rows in
// customer_orders (9 delivered, 1 pending, 1 preparing, 1 dispatched, 1
// cancelled, 1 rejected) but My Orders showed 0/0/0 with an endless
// spinner. Root cause, from the old code:
//  1. load() fired TWO requests in one Promise.all — the unfiltered list
//     (dashboard counts) AND the status-filtered list. One failure
//     discarded BOTH, so even the dashboard died with the list.
//  2. listOrders() read ONLY res.orders: any other envelope silently
//     became [] — 0/0/0 with "No orders yet" and no error at all.
//  3. On a 401 the client awaits a silent token refresh with NO timeout,
//     so a stalled refresh left loading=true forever (spinner + 0/0/0).
// Fix: ONE unfiltered fetch is the single source of truth (dashboard
// counts + all status filters derive from it client-side); the service
// accepts alternate envelopes; and the load races a 25s deadline so the
// spinner can never hang — a late response is ignored via runId.
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, FlatList, SectionList, Pressable, ActivityIndicator, RefreshControl } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen } from '@shared/components/common/Screen';
import { EmptyState } from '@shared/components/common/EmptyState';
import { Card } from '@shared/components/common/Card';
import { AppButton } from '@shared/components/common/AppButton';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { OrderStatusChip, paymentMethodLabel, paymentScreenshotUrl, statusCardStyle, statusColors } from '@customer/components/OrderStatusChip';
import { listOrders, statusLabel } from '@customer/services/orderService';
import { ShopBadge } from '@shared/components/common/ShopBadge';
import { clearSession } from '@shared/api/client';
import type { Order } from '@customer/types/customerModels';



const STR = {
  title: { en: 'My Orders', ur: 'میرے آرڈرز' },
  subtitle: { en: 'Track your milk orders', ur: 'اپنے دودھ کے آرڈرز کی صورتحال دیکھیں' },
  cart: { en: 'Cart', ur: 'کارٹ' },
  totalOrders: { en: 'Total orders', ur: 'کل آرڈرز' },
  pending: { en: 'Pending', ur: 'زیر التواء' },
  paid: { en: 'Paid', ur: 'ادا شدہ' },
  all: { en: 'All', ur: 'سب' },
  noOrders: { en: 'No orders yet.', ur: 'ابھی کوئی آرڈر نہیں ہے۔' },
  activeDelivery: { en: 'Active delivery', ur: 'جاری ڈیلیوری' },
  trackDelivery: { en: 'Track delivery →', ur: 'ڈیلیوری دیکھیں ←' },
  receipt: { en: 'Receipt', ur: 'رسید' },
  allCategories: { en: 'All categories', ur: 'تمام اقسام' },
  failedLoad: { en: 'Failed to load orders.', ur: 'آرڈرز لوڈ نہیں ہو سکے۔' },
  currentOrders: { en: 'Current', ur: 'جاری' },
  previousOrders: { en: 'Previous', ur: 'پچھلے' },
  timedOut: { en: 'The request timed out. Please try again.', ur: 'درخواست کا وقت ختم ہو گیا۔ براہ کرم دوبارہ کوشش کریں۔' },
};

const FILTERS = ['all', 'pending', 'accepted', 'preparing', 'dispatched', 'delivered', 'cancelled', 'rejected'] as const;

const ACTIVE_STATUSES = new Set(['pending', 'accepted', 'preparing', 'dispatched']);

// Section order: CURRENT orders first, most advanced first
// (dispatched/on-the-way at the very top), then PREVIOUS orders
// (delivered, then cancelled/rejected). A status filter shows only
// that one status section.
const SECTION_ORDER = ['dispatched', 'preparing', 'accepted', 'pending', 'delivered', 'cancelled', 'rejected'] as const;
const ACTIVE_RANK: Record<string, number> = { dispatched: 0, preparing: 1, accepted: 2, pending: 3 };

// v4 — product categories, same vocabulary and order as Home
// (home.tsx CATEGORY_ORDER). The order list carries no category field of
// its own, so a category is read defensively from an order item's
// `category` when the API sends one; an item without it simply has no
// category, and the category chip row only ever shows categories that
// are actually present in the fetched orders. No new fetch: the chips
// filter the same already-fetched list as the status pills.
const CATEGORY_ORDER = ['milk', 'ghee', 'cheese', 'butter', 'yogurt', 'cream', 'lassi'];

const CATEGORY_LABELS: Record<string, { en: string; ur: string }> = {
  milk: { en: 'Milk', ur: 'دودھ' },
  ghee: { en: 'Desi Ghee', ur: 'دیسی گھی' },
  cheese: { en: 'Cheese', ur: 'پنیر' },
  butter: { en: 'Butter', ur: 'مکھن' },
  yogurt: { en: 'Yogurt', ur: 'دہی' },
  cream: { en: 'Cream', ur: 'کریم' },
  lassi: { en: 'Lassi', ur: 'لسی' },
};

function orderCategories(o: Order): Set<string> {
  const cats = new Set<string>();
  for (const it of o.items ?? []) {
    const raw = (it as { category?: string | null }).category;
    const key = (raw ?? '').trim().toLowerCase();
    if (key && CATEGORY_ORDER.includes(key)) cats.add(key);
  }
  return cats;
}

// One unfiltered fetch covers the dashboard and every filter for any
// realistic order count. (If a customer ever passes 100 orders, only the
// latest 100 are counted/shown — the backend pages newest first.)
const PAGE_SIZE = 100;

// The spinner must never hang: the fetch already aborts at 20s, but a
// stalled silent token refresh has no timeout of its own, so the load
// races this deadline and surfaces a retryable error instead.
const LOAD_TIMEOUT_MS = 25000;

// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

export default function OrdersScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  // Unfiltered list: the single source of truth for the dashboard counts
  // AND the filtered rows, so a status filter never shrinks the counts
  // and one failed request cannot zero both.
  const [allOrders, setAllOrders] = useState<Order[]>([]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all');
  // v4: category filter over the same fetched list (client-side only).
  const [category, setCategory] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const runId = useRef(0);

  const load = useCallback(async () => {
    const myRun = ++runId.current;
    setError(null);
    try {
      const res = await Promise.race([
        listOrders(undefined, 1, PAGE_SIZE),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('timeout')), LOAD_TIMEOUT_MS),
        ),
      ]);
      if (runId.current !== myRun) return; // a newer load already owns the screen
      setAllOrders(res.orders);
    } catch (e) {
      if (runId.current !== myRun) return;
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(e instanceof Error && e.message === 'timeout' ? t(STR.timedOut) : e instanceof Error ? e.message : t(STR.failedLoad));
    } finally {
      if (runId.current === myRun) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [t]);

  // Reload every time the screen gains focus (returning from a detail,
  // checkout, or cancel), not just on mount.
  useFocusEffect(
    useCallback(() => {
      // FIX 2026-12-14: only show the full-screen spinner on first load.
      // Refocus reloads keep the already-loaded list visible instead of
      // blanking it behind a spinner while counts stay on screen.
      setLoading((prev) => prev && allOrders.length === 0);
      void load();
    }, [load, allOrders.length]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void load();
  }, [load]);

  // Dashboard counts from the unfiltered list, so a status filter never
  // shrinks them. The Order type has no payment_status field, so "Paid"
  // counts delivered orders.
  const stats = useMemo(() => ({
    total: allOrders.length,
    pending: allOrders.filter((o) => o.status === 'pending').length,
    paid: allOrders.filter((o) => o.status === 'delivered').length,
  }), [allOrders]);

  // Rows come from the same unfiltered list — no second request, so the
  // list can never disagree with the dashboard.
  const orders = useMemo(
    () => (filter === 'all' ? allOrders : allOrders.filter((o) => o.status === filter)),
    [allOrders, filter],
  );

  // v4: categories actually present in the fetched orders (Home order),
  // for the chip row — only categories with orders are offered.
  const presentCategories = useMemo(() => {
    const found = new Set<string>();
    for (const o of allOrders) {
      for (const cat of orderCategories(o)) found.add(cat);
    }
    return CATEGORY_ORDER.filter((cat) => found.has(cat));
  }, [allOrders]);

  // v4: category filter is client-side over the status-filtered rows —
  // still the same single fetch, no second request.
  const visibleOrders = useMemo(
    () => (category === 'all' ? orders : orders.filter((o) => orderCategories(o).has(category))),
    [orders, category],
  );

  // Current (active) sections on top, previous below — see
  // SECTION_ORDER. Rows inside a section are newest first regardless
  // of API order. A status filter shows ONLY that status.
  const sections = useMemo(() => {
    const wanted: string[] = filter === 'all' ? [...SECTION_ORDER] : [filter];
    const newestFirst = (a: Order, b: Order) =>
      (b.created_at ? Date.parse(b.created_at) || 0 : 0) -
      (a.created_at ? Date.parse(a.created_at) || 0 : 0);
    return wanted
      .map((s) => ({
        title: s,
        current: ACTIVE_STATUSES.has(s),
        data: visibleOrders.filter((o) => o.status === s).sort(newestFirst),
      }))
      .filter((sec) => sec.data.length > 0);
  }, [visibleOrders, filter]);

  // Active-delivery card tracks the most advanced active order
  // (dispatched first), not merely the newest pending one. Derived
  // from the status-filtered rows, so a delivered/cancelled filter
  // never shows a current card above previous orders.
  const activeOrder = orders
    .filter((o) => ACTIVE_STATUSES.has(o.status))
    .sort((a, b) => (ACTIVE_RANK[a.status] ?? 9) - (ACTIVE_RANK[b.status] ?? 9))[0];

  // Per-customer number is the headline; the hash id only fills in when an
  // older response has no number yet.
  function orderTitle(o: Order): string {
    return `Order #${o.order_number ?? String(o.id ?? '').slice(0, 8)}`;
  }

  const renderItem = ({ item }: { item: Order }) => {
    return (
    <Pressable onPress={() => router.push(`/(customer)/orders/${item.id}` as never)}>
      <Card style={[styles.card, statusCardStyle(item.status, c)]}>
        <View style={styles.row}>
          <View style={styles.flex}>
            <Text style={[styles.orderId, { color: c.text }]} numberOfLines={1}>
              {orderTitle(item)}
            </Text>
            {item.manager_name ? (
              <View style={styles.shopRow}>
                <Text style={[styles.meta, { color: c.text }]} numberOfLines={1}>{item.manager_name}</Text>
                <ShopBadge isVerified={item.manager_is_verified} hasIot={item.manager_has_iot_device} />
              </View>
            ) : null}
            <Text style={[styles.date, { color: c.textMuted }]}>
              {item.created_at ? new Date(item.created_at).toLocaleDateString() : ''}
              {item.payment_method ? ` · ${paymentMethodLabel(item.payment_method)}` : ''}
              {paymentScreenshotUrl(item) ? ` · ${t(STR.receipt)}` : ''}
            </Text>
          </View>
          <View style={styles.rightCol}>
            {/* Payable total, same as checkout/detail: items + delivery
                fee (pickup fee is 0; unknown fee is never guessed). */}
            <Text style={[styles.total, { color: c.text }]}>
              Rs {((item.total_amount ?? 0) + (typeof item.delivery_fee === 'number' ? item.delivery_fee : 0)).toFixed(2)}
            </Text>
            <OrderStatusChip status={item.status} />
          </View>
        </View>
      </Card>
    </Pressable>
    );
  };

  return (
    <Screen hideBack title={t(STR.title)} subtitle={t(STR.subtitle)} backgroundColor={c.background}>
      <View style={[styles.header, { justifyContent: 'flex-end' }]}>
        <Pressable
          onPress={() => router.push('/(customer)/cart' as never)}
          // Cart is a Google-yellow button with an ink label.
          style={[styles.cartButton, { backgroundColor: c.fillYellow }]}
          accessibilityLabel={t(STR.cart)}
          accessibilityRole="button"
        >
          <Ionicons name="cart-outline" size={24} color={c.onSecondary} />
          <Text style={[styles.cartLabel, { color: c.onSecondary }]}>{t(STR.cart)}</Text>
        </Pressable>
      </View>
      <View style={styles.dashboard}>
        <View style={[styles.statCard, { backgroundColor: c.primaryDeep }]}>
          <Text style={[styles.statValue, { color: c.white }]}>{stats.total}</Text>
          <Text style={[styles.statLabel, { color: c.white }]}>{t(STR.totalOrders)}</Text>
        </View>
        <Card style={[styles.statCard, { backgroundColor: c.accentTint }]}>
          <Text style={[styles.statValue, { color: c.yellowText }]}>{stats.pending}</Text>
          <Text style={[styles.statLabel, { color: c.yellowText }]}>{t(STR.pending)}</Text>
        </Card>
        <Card style={[styles.statCard, { backgroundColor: c.card }]}>
          <Text style={[styles.statValue, { color: c.greenText }]}>{stats.paid}</Text>
          <Text style={[styles.statLabel, { color: c.greenText }]}>{t(STR.paid)}</Text>
        </Card>
      </View>
      <View style={styles.filters}>
        <FlatList
          horizontal
          data={FILTERS as unknown as string[]}
          keyExtractor={(f) => f}
          showsHorizontalScrollIndicator={false}
          renderItem={({ item: f }) => {
            const tone = statusColors(f, c);
            const selected = filter === f;
            return (
              <Pressable
                onPress={() => setFilter(f as (typeof FILTERS)[number])}
                style={[
                  styles.filterPill,
                  { backgroundColor: tone.bg, borderColor: tone.fg },
                  // Selected status filter: yellow fill + ink label (the status
                  // tone still shows on the unselected pill).
                  selected && { backgroundColor: c.fillYellow, borderColor: c.secondary },
                ]}
              >
                <Text style={[styles.filterText, { color: tone.fg }, selected && { color: c.onSecondary }]}>
                  {f === 'all' ? t(STR.all) : f.charAt(0).toUpperCase() + f.slice(1)}
                </Text>
              </Pressable>
            );
          }}
        />
      </View>
      {presentCategories.length > 0 ? (
        <View style={styles.categories}>
          <FlatList
            horizontal
            data={['all', ...presentCategories]}
            keyExtractor={(cat) => cat}
            showsHorizontalScrollIndicator={false}
            renderItem={({ item: cat }) => {
              const selected = category === cat;
              return (
                <Pressable
                  onPress={() => setCategory(cat)}
                  style={[
                    styles.filterPill,
                    { backgroundColor: c.card, borderColor: c.secondary },
                    selected && { backgroundColor: c.primary, borderColor: c.secondary },
                  ]}
                >
                  <Text
                    style={[
                      styles.filterText,
                      { color: c.accentText },
                      selected && { color: c.white },
                    ]}
                  >
                    {cat === 'all' ? t(STR.allCategories) : t(CATEGORY_LABELS[cat])}
                  </Text>
                </Pressable>
              );
            }}
          />
        </View>
      ) : null}
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={c.greenText} />
        </View>
      ) : (
        <>
          {activeOrder ? (
            <Card style={[styles.activeCard, statusCardStyle(activeOrder.status, c)]}>
              <View style={styles.row}>
                <View style={styles.flex}>
                  <Text style={[styles.activeTitle, { color: c.text }]}>{t(STR.activeDelivery)}</Text>
                  <Text style={[styles.meta, { color: c.text }]}>
                    {orderTitle(activeOrder)} · {(activeOrder.status ?? '').charAt(0).toUpperCase() + (activeOrder.status ?? '').slice(1)}
                  </Text>
                </View>
                <OrderStatusChip status={activeOrder.status} />
              </View>
              {/* THEME 2026-12-09: Track is the card's primary action — a
                  real filled button, never a plain text link. */}
              <View style={styles.trackButton}>
                <AppButton
                  label={t(STR.trackDelivery)}
                  size="sm"
                  onPress={() => router.push(`/(customer)/orders/track?orderId=${encodeURIComponent(activeOrder.id)}` as never)}
                />
              </View>
            </Card>
          ) : null}
          <SectionList
            sections={sections}
            keyExtractor={(o) => o.id}
            renderItem={renderItem}
            renderSectionHeader={({ section }) => (
              <View style={[styles.sectionHeader, { backgroundColor: statusColors(section.title, c).bg }]}>
                <Text style={[styles.sectionTitle, { color: statusColors(section.title, c).fg }]}>
                  {filter === 'all'
                    ? `${t(section.current ? STR.currentOrders : STR.previousOrders)} · `
                    : ''}
                  {statusLabel(section.title)} · {section.data.length}
                </Text>
              </View>
            )}
            contentContainerStyle={styles.list}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.primary} />}
            ListEmptyComponent={<EmptyState title={t(STR.noOrders)} actionLabel={t({ en: 'Browse products', ur: 'مصنوعات دیکھیں' })} onAction={() => router.push('/(customer)/marketplace' as never)} />}
          />
        </>
      )}
      <ErrorPopup
        visible={!!error}
        message={error}
        onClose={() => setError(null)}
        onRetry={() => { setLoading(true); void load(); }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingTop: 12, paddingBottom: 8 },
  title: { fontSize: 24, fontFamily: 'BricolageGrotesque_700Bold' },
  subtitle: { fontSize: 14, marginTop: 4 },
  cartButton: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, minHeight: 44,
  },
  cartLabel: { fontSize: 14, fontWeight: '600' },
  dashboard: { flexDirection: 'row', gap: 8, marginTop: 8 },
  statCard: { flex: 1, alignItems: 'center', paddingVertical: 14, borderRadius: 16, marginBottom: 0 },
  statValue: { fontSize: 22, fontFamily: 'BricolageGrotesque_700Bold' },
  statLabel: { fontSize: 12, marginTop: 2 },
  filters: { marginVertical: 8 },
  categories: { marginBottom: 8 },
  sectionHeader: {
    borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8,
    marginTop: 8, marginBottom: 10,
  },
  sectionTitle: { fontSize: 15, fontFamily: 'BricolageGrotesque_700Bold' },
  filterPill: {
    borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10,
    marginRight: 8, borderWidth: 1, minHeight: 40, justifyContent: 'center',
  },
  filterText: { fontSize: 13, fontWeight: '600' },
  list: { paddingBottom: 24 },
  card: { marginBottom: 10 },
  activeCard: { marginBottom: 12 },
  activeTitle: { fontSize: 16, fontFamily: 'BricolageGrotesque_700Bold' },
  trackButton: { marginTop: 12 },
  row: { flexDirection: 'row', alignItems: 'center' },
  shopRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  flex: { flex: 1, marginRight: 8 },
  orderId: { fontSize: 16, fontFamily: 'BricolageGrotesque_700Bold' },
  meta: { fontSize: 14, marginTop: 4 },
  date: { fontSize: 12, marginTop: 2 },
  rightCol: { alignItems: 'flex-end', gap: 8 },
  total: { fontSize: 15, fontWeight: '700' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 60 },
  muted: { fontSize: 14 },
});
