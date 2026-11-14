// Customer home screen — the landing tab after customer login/signup.
// Storefront layout in the same colours (src/theme/colors.ts): compact
// header, search, category chips, hero banner, active-order card, product
// carousels, nearby shops, quick actions. No brand block, no profile
// data dump and no log out here — email/phone and log out live on the
// Profile tab (app/(customer)/profile/index.tsx).
//
// Loading is partial, not full-screen: profile, feed, cart count and
// the active order load independently, so the feed renders while the
// profile is still loading and the search bar and chips are usable
// immediately. Each section shows a lightweight skeleton until its own
// data arrives; only a failed feed with nothing to show renders the
// error card with Retry.
import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Alert,
  ScrollView,
  RefreshControl,
  SafeAreaView,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { shouldRefetch } from '../../src/utils/focusCache';
import { AppButton } from '../../src/components/common/AppButton';
import { Card } from '../../src/components/common/Card';
import { CategoryChips } from '../../src/components/customer/CategoryChips';
import { SectionHeader } from '../../src/components/customer/SectionHeader';
import { CompactHeader } from '../../src/components/customer/CompactHeader';
import { HomeHeroCard } from '../../src/components/customer/HomeHeroCard';
import { HomeProductCarousel } from '../../src/components/customer/HomeProductCarousel';
import { ShopCarousel } from '../../src/components/customer/ShopCarousel';
import { ActiveOrderCard } from '../../src/components/customer/ActiveOrderCard';
import { QuickActionsRow } from '../../src/components/customer/QuickActionsRow';
import { colors } from '../../src/theme/colors';
import { clearSession } from '../../src/api/client';
import { getMyProfile } from '../../src/services/customer/authService';
import { getHomeFeed } from '../../src/services/customer/homeService';
import { listOrders, trackOrder } from '../../src/services/customer/orderService';
import { getCart, addToCart } from '../../src/services/customer/cartService';
import type { CustomerProfile, HomeFeed, Order, Product } from '../../src/types/customerModels';

// Statuses that keep the active-order card visible (same vocabulary as
// the track screen; delivered/cancelled/rejected are not active).
const ACTIVE_STATUSES = new Set(['pending', 'accepted', 'preparing', 'dispatched']);

// Chip label -> marketplace DB enum value (marketplace/index.tsx
// CATEGORIES). The catalogue has no meat category, so there is no Meat
// chip: routing to it would return an empty list.
const CHIP_TO_ENUM: Record<string, string> = {
  Milk: 'milk',
  'Desi Ghee': 'ghee',
  Cheese: 'cheese',
  Butter: 'butter',
  Yogurt: 'yogurt',
};

// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

// Count of milk products whose sale-time AI test was stamped today, for
// the hero badge. An unparseable stamp counts as not today.
function countTestedToday(products: Product[]): number {
  const today = new Date().toDateString();
  let count = 0;
  for (const p of products) {
    if (p.category !== 'milk') continue;
    const testedAt = p.ai_reading?.tested_at;
    if (!testedAt) continue;
    const d = new Date(testedAt);
    if (!Number.isNaN(d.getTime()) && d.toDateString() === today) count += 1;
  }
  return count;
}

export default function CustomerHomeScreen() {
  const router = useRouter();
  const [me, setMe] = useState<CustomerProfile | null>(null);
  const [feed, setFeed] = useState<HomeFeed | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [feedLoaded, setFeedLoaded] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [cartCount, setCartCount] = useState(0);
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [riderName, setRiderName] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const profileP = getMyProfile()
      .then((profile) => {
        setMe(profile);
      })
      .catch((e) => {
        if (isUnauthorized(e)) {
          void clearSession();
          router.replace('/(auth)/login');
        }
      })
      .finally(() => setProfileLoaded(true));

    const feedP = getHomeFeed()
      .then((homeFeed) => {
        setFeed(homeFeed);
        setFeedError(null);
      })
      .catch((e) => {
        if (isUnauthorized(e)) {
          void clearSession();
          router.replace('/(auth)/login');
          return;
        }
        setFeedError(e instanceof Error ? e.message : 'Could not load the home feed.');
      })
      .finally(() => setFeedLoaded(true));

    // Cart count and active order are best-effort widgets: a failure
    // hides the badge/card instead of breaking the home screen.
    const cartP = getCart()
      .then((cart) => setCartCount(cart.total_items ?? 0))
      .catch(() => undefined);

    const ordersP = (async () => {
      try {
        const res = await listOrders(undefined, 1, 20);
        // Sort client-side by created_at descending: the API states no
        // ordering, so the newest active order is picked deterministically
        // instead of depending on page-1 order. Unparseable stamps sort
        // last; ties break on id so the pick is stable.
        const sorted = [...(res.orders ?? [])].sort((a, b) => {
          const ta = Date.parse(a.created_at ?? '');
          const tb = Date.parse(b.created_at ?? '');
          const sa = Number.isNaN(ta) ? -Infinity : ta;
          const sb = Number.isNaN(tb) ? -Infinity : tb;
          if (sb !== sa) return sb - sa;
          return String(b.id ?? '').localeCompare(String(a.id ?? ''));
        });
        const active = sorted.find((o) => ACTIVE_STATUSES.has(o.status));
        setActiveOrder(active ?? null);
        setRiderName(null);
        if (active) {
          try {
            const delivery = await trackOrder(active.id);
            setRiderName(delivery.rider?.name ?? null);
          } catch {
            // No rider assigned yet: the card renders without a rider line.
          }
        }
      } catch {
        // Active-order card stays hidden.
      }
    })();

    await Promise.allSettled([profileP, feedP, cartP, ordersP]);
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      if (shouldRefetch('customer-home')) void load();
    }, [load]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const displayName =
    [me?.first_name, me?.last_name].filter(Boolean).join(' ') ||
    feed?.customer_name ||
    null;
  const isVerified = me
    ? me.verification_status === 'approved'
    : (feed?.is_verified ?? false);

  const featured = feed?.featured ?? [];
  const valuePicks = feed?.value_picks ?? [];
  const nearbyManagers = feed?.nearby_managers ?? [];
  const testedToday = countTestedToday([
    ...new Map([...featured, ...valuePicks].map((p) => [p.id, p])).values(),
  ]);

  const openProduct = (id: string | null | undefined) => {
    if (id) router.push(`/(customer)/marketplace/${encodeURIComponent(id)}` as never);
  };

  const openCity = (city: string | null | undefined) => {
    if (city) router.push(`/(customer)/marketplace?city=${encodeURIComponent(city)}` as never);
  };

  const openCategory = (label: string) => {
    if (label === 'All') {
      router.push('/(customer)/marketplace');
      return;
    }
    const value = CHIP_TO_ENUM[label];
    if (value) {
      router.push(`/(customer)/marketplace?category=${encodeURIComponent(value)}` as never);
    }
  };

  const handleAdd = useCallback(
    async (product: Product) => {
      if (!product.id) return;
      try {
        await addToCart(product.id, 1);
      } catch (e) {
        if (isUnauthorized(e)) {
          void clearSession();
          router.replace('/(auth)/login');
          return;
        }
        Alert.alert(
          'Could not add to cart',
          e instanceof Error ? e.message : 'Please try again.',
        );
        throw e;
      }
      // Cart-count refresh is best-effort and separate from the add: the
      // item is already in the cart, so a failed refresh must not be
      // reported as a failed add. The count updates on the next focus
      // refetch if this refresh fails.
      try {
        const cart = await getCart();
        setCartCount(cart.total_items ?? 0);
      } catch {
        // Leave the stale count; the add itself succeeded.
      }
    },
    [router],
  );

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.forest} />}
      >
        {profileLoaded ? (
          <CompactHeader name={displayName} isVerified={isVerified} />
        ) : (
          <View style={styles.headerSkeleton}>
            <View style={styles.skeletonMark} />
            <View style={styles.skeletonLine} />
          </View>
        )}

        <View style={styles.searchWrap}>
          <Pressable style={styles.searchBar} onPress={() => router.push('/(customer)/search')}>
            <Ionicons name="search-outline" size={20} color={colors.sage} />
            <Text style={styles.searchText}>Search products...</Text>
          </Pressable>
        </View>

        <CategoryChips selected="" onSelect={openCategory} />

        {!feedLoaded ? (
          <>
            <View style={[styles.skeletonBlock, styles.heroSkeleton]} />
            <View style={[styles.skeletonBlock, styles.cardsSkeleton]} />
          </>
        ) : feedError && !feed ? (
          <Card style={styles.errorCard}>
            <Text style={styles.error}>{feedError}</Text>
            <View style={styles.gap}>
              <AppButton label="Retry" onPress={() => void load()} />
            </View>
          </Card>
        ) : (
          <>
            <HomeHeroCard
              testedToday={testedToday}
              onShopPress={() => openCategory('Milk')}
            />

            {activeOrder ? (
              <ActiveOrderCard
                order={activeOrder}
                riderName={riderName}
                onTrack={() =>
                  router.push(
                    `/(customer)/orders/track?orderId=${encodeURIComponent(activeOrder.id)}` as never,
                  )
                }
              />
            ) : null}

            {featured.length ? (
              <View style={styles.section}>
                <SectionHeader
                  title="Fresh today"
                  actionLabel="See all"
                  onAction={() => router.push('/(customer)/marketplace')}
                />
                <HomeProductCarousel
                  products={featured}
                  onPress={(p) => openProduct(p.id)}
                  onAdd={handleAdd}
                />
              </View>
            ) : null}

            {valuePicks.length ? (
              <View style={styles.section}>
                <SectionHeader
                  title="Value picks"
                  actionLabel="See all"
                  onAction={() => router.push('/(customer)/marketplace')}
                />
                <HomeProductCarousel
                  products={valuePicks}
                  onPress={(p) => openProduct(p.id)}
                  onAdd={handleAdd}
                />
              </View>
            ) : null}

            {nearbyManagers.length ? (
              <View style={styles.section}>
                <SectionHeader
                  title="Nearby shops"
                  actionLabel="See all"
                  onAction={() => router.push('/(customer)/marketplace')}
                />
                <ShopCarousel managers={nearbyManagers} onPress={(m) => openCity(m.city)} />
              </View>
            ) : null}
          </>
        )}

        <QuickActionsRow
          cartCount={cartCount}
          onNavigate={(route) => router.push(route as never)}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.cream },
  scroll: { paddingBottom: 24 },
  headerSkeleton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 4,
    gap: 12,
  },
  skeletonMark: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.line },
  skeletonLine: { flex: 1, height: 20, borderRadius: 10, backgroundColor: colors.line },
  skeletonBlock: { borderRadius: 20, backgroundColor: colors.line, marginHorizontal: 20 },
  heroSkeleton: { height: 148, marginTop: 16 },
  cardsSkeleton: { height: 220, marginTop: 16 },
  searchWrap: { paddingHorizontal: 20, marginTop: 12 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.ivory,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    minHeight: 48,
    paddingHorizontal: 18,
    gap: 10,
  },
  searchText: { fontSize: 15, color: colors.sage },
  errorCard: { marginHorizontal: 20, marginTop: 16 },
  error: { color: colors.danger, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  gap: { marginTop: 12 },
  section: { marginTop: 8 },
});
