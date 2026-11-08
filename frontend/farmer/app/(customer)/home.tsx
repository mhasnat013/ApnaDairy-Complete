// Customer home screen — the landing tab after customer login/signup.
// Loads the real customer profile (authService.getMyProfile, via b2cClient)
// and the personalized home feed (homeService.getHomeFeed): featured
// products, value picks and nearby shops from area managers (web project).
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Alert, ScrollView, Image } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { shouldRefetch } from '../../src/utils/focusCache';
import { Screen } from '../../src/components/common/Screen';
import { AppButton } from '../../src/components/common/AppButton';
import { Card } from '../../src/components/common/Card';
import { AnimatedPressable, enterFade } from '../../src/components/common/AnimatedPressable';
import { Logo } from '../../src/components/common/Logo';
import { CategoryIcon } from '../../src/components/marketplace/CategoryIcon';
import { pictureForCategory } from '../../src/components/marketplace/categoryPictures';
import { colors } from '../../src/theme/colors';
import { clearSession } from '../../src/api/client';
import { getMyProfile } from '../../src/services/customer/authService';
import { getHomeFeed } from '../../src/services/customer/homeService';
import type { CustomerProfile, HomeFeed, ManagerOut, Product } from '../../src/types/customerModels';

const QUICK_LINKS = [
  { label: 'Marketplace', icon: 'storefront-outline', route: '/(customer)/marketplace' as const },
  { label: 'Cart', icon: 'cart-outline', route: '/(customer)/cart' as const },
  { label: 'Orders', icon: 'receipt-outline', route: '/(customer)/orders' as const },
  { label: 'Rider', icon: 'bicycle-outline', route: '/(customer)/rider' as const },
] as const;

function formatRs(value: number | null | undefined): string {
  if (value == null) return '—';
  return `Rs ${Number(value).toLocaleString('en-PK')}`;
}

// Category badge color: A = fresh, B = mid-life, C = near expiry.
// The label is a freshness category, never an AI grade claim.
function categoryBadgeBg(category: string | null | undefined): string {
  if (category === 'A') return colors.forest;
  if (category === 'B') return colors.amber;
  if (category === 'C') return colors.danger;
  return colors.sage;
}

// Milk availability comes from listed_l, exposed by the API as
// available_qty (stock_qty is NULL for milk rows by constraint).
function isOutOfStock(item: Product): boolean {
  if (item.is_available === false) return true;
  const qty = item.available_qty ?? (item.category === 'milk' ? item.listed_l : item.stock_qty);
  if (qty == null) return false;
  return Number(qty) <= 0;
}

function ProductRow({ item, onPress }: { item: Product; onPress: () => void }) {
  const price = item.final_price ?? item.price;
  const hasDiscount = (item.discount_pct ?? 0) > 0;
  const picture = item.category ? pictureForCategory(item.category) : null;
  const outOfStock = isOutOfStock(item);
  const shopLine = [item.manager?.center_name, item.manager?.city].filter(Boolean).join(' • ');
  return (
    <AnimatedPressable onPress={onPress} style={styles.productRow}>
      <View style={styles.productVisual}>
        {picture ? (
          <Image source={{ uri: picture }} style={styles.productImage} resizeMode="cover" />
        ) : (
          <CategoryIcon category={item.category} name={item.name} size={28} color={colors.forest} />
        )}
      </View>
      <View style={styles.productFlex}>
        <Text style={styles.productName} numberOfLines={1}>
          {item.name ?? 'Product'}
        </Text>
        <Text style={styles.productSub} numberOfLines={1}>
          {shopLine || (item.unit ? `/${item.unit}` : '')}
        </Text>
        <View style={styles.priceRow}>
          <Text style={styles.productPrice}>{formatRs(price)}</Text>
          {hasDiscount ? (
            <View style={styles.discountBadge}>
              <Text style={styles.discountText}>-{item.discount_pct}%</Text>
            </View>
          ) : null}
        </View>
        {item.ai_price != null ? (
          <Text style={styles.aiPrice}>AI price: {formatRs(item.ai_price)}</Text>
        ) : null}
        <View style={styles.badgeRow}>
          {item.freshness_category ? (
            <View style={[styles.categoryBadge, { backgroundColor: categoryBadgeBg(item.freshness_category) }]}>
              <Text style={styles.categoryBadgeText}>Category {item.freshness_category}</Text>
            </View>
          ) : null}
          {outOfStock ? (
            <View style={styles.outOfStockBadge}>
              <Text style={styles.outOfStockText}>Out of stock</Text>
            </View>
          ) : null}
        </View>
      </View>
    </AnimatedPressable>
  );
}

function ManagerRow({ item, onPress }: { item: ManagerOut; onPress: () => void }) {
  return (
    <AnimatedPressable onPress={onPress} style={styles.productRow}>
      <View style={styles.productFlex}>
        <Text style={styles.productName} numberOfLines={1}>
          {item.center_name ?? 'Shop'}
        </Text>
        {item.city ? (
          <Text style={styles.productSub} numberOfLines={1}>
            {item.city}
          </Text>
        ) : null}
      </View>
    </AnimatedPressable>
  );
}

// Loading skeleton in theme colors: haldi-soft (amberTint) blocks on the
// cream page, pulsing while the profile + feed load. Same shapes as the
// loaded content, so nothing jumps when data arrives.
function HomeSkeleton() {
  const opacity = useSharedValue(0.45);
  useEffect(() => {
    opacity.value = withRepeat(withTiming(1, { duration: 900 }), -1, true);
  }, [opacity]);
  const pulse = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <View>
      <Animated.View style={[styles.skeletonCard, pulse]} />
      <Animated.View style={[styles.skeletonSearch, pulse]} />
      <View style={styles.quickGrid}>
        {[0, 1, 2, 3].map((i) => (
          <Animated.View key={i} style={[styles.skeletonQuick, pulse]} />
        ))}
      </View>
      <View style={styles.section}>
        {[0, 1, 2].map((i) => (
          <Animated.View key={i} style={[styles.skeletonRow, pulse]} />
        ))}
      </View>
    </View>
  );
}


// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

export default function CustomerHomeScreen() {
  const router = useRouter();
  const [me, setMe] = useState<CustomerProfile | null>(null);
  const [feed, setFeed] = useState<HomeFeed | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [profile, homeFeed] = await Promise.all([getMyProfile(), getHomeFeed()]);
      setMe(profile);
      setFeed(homeFeed);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(e instanceof Error ? e.message : 'Could not load your profile.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (shouldRefetch('customer-home')) load();
    }, [load])
  );

  const handleLogout = () => {
    Alert.alert('Log out', 'Are you sure you want to log out?', [
      { text: 'No', style: 'cancel' },
      {
        text: 'Yes, log out',
        style: 'destructive',
        onPress: async () => {
          await clearSession();
          router.replace('/(auth)/login');
        },
      },
    ]);
  };

  const displayName =
    [me?.first_name, me?.last_name].filter(Boolean).join(' ') || 'Customer';

  const openProduct = (id: string | null | undefined) => {
    if (id) router.push(`/(customer)/marketplace/${encodeURIComponent(id)}` as never);
  };

  const openCity = (city: string | null | undefined) => {
    if (city) router.push(`/(customer)/marketplace?city=${encodeURIComponent(city)}` as never);
  };

  return (
    <Screen title="Home" subtitle="Welcome to ApnaDairy">
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <View style={styles.brand}>
          <Logo size={72} />
          <Text style={styles.brandName}>ApnaDairy</Text>
          <Text style={styles.brandTag}>Pure milk, delivered fresh</Text>
        </View>

        {loading ? (
          <HomeSkeleton />
        ) : error || !me ? (
          <Card style={styles.card}>
            <Text style={styles.error}>{error ?? 'Something went wrong.'}</Text>
            <View style={styles.gap}>
              <AppButton label="Retry" onPress={load} />
            </View>
          </Card>
        ) : (
          <>
            <Card style={styles.card}>
              <Text style={styles.hello}>Hello, {displayName}!</Text>
              {me.email ? <Text style={styles.row}>Email: {me.email}</Text> : null}
              {me.phone ? <Text style={styles.row}>Phone: {me.phone}</Text> : null}
              <Text style={styles.row}>
                Verification: {me.verification_status === 'approved' ? 'Verified' : 'Pending verification'}
              </Text>
            </Card>

            <AnimatedPressable style={styles.searchBar} onPress={() => router.push('/(customer)/search')}>
              <Ionicons name="search-outline" size={20} color={colors.sage} />
              <Text style={styles.searchText}>Search products...</Text>
            </AnimatedPressable>

            <View style={styles.quickGrid}>
              {QUICK_LINKS.map((link) => (
                <AnimatedPressable
                  key={link.label}
                  style={styles.quickItem}
                  onPress={() => router.push(link.route)}
                >
                  <Ionicons name={link.icon as any} size={28} color={colors.forest} />
                  <Text style={styles.quickLabel}>{link.label}</Text>
                </AnimatedPressable>
              ))}
            </View>

            {feed?.featured?.length ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Featured products</Text>
                {feed.featured.map((p, i) => (
                  <Animated.View key={String(p.id ?? i)} entering={enterFade.delay(i * 60)}>
                    <ProductRow item={p} onPress={() => openProduct(p.id)} />
                  </Animated.View>
                ))}
              </View>
            ) : null}

            {feed?.value_picks?.length ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Value picks</Text>
                {feed.value_picks.map((p, i) => (
                  <Animated.View key={String(p.id ?? i)} entering={enterFade.delay(120 + i * 60)}>
                    <ProductRow item={p} onPress={() => openProduct(p.id)} />
                  </Animated.View>
                ))}
              </View>
            ) : null}

            {feed?.nearby_managers?.length ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Nearby shops</Text>
                {feed.nearby_managers.map((m, i) => (
                  <Animated.View key={String(m.id ?? i)} entering={enterFade.delay(240 + i * 60)}>
                    <ManagerRow item={m} onPress={() => openCity(m.city)} />
                  </Animated.View>
                ))}
              </View>
            ) : null}
          </>
        )}

        <Pressable onPress={handleLogout} style={styles.linkRow}>
          <Text style={styles.link}>Log out</Text>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: 24 },
  brand: { alignItems: 'center', marginTop: 8, marginBottom: 8 },
  brandName: { fontSize: 26, fontFamily: 'BricolageGrotesque_700Bold', color: colors.forest, marginTop: 8 },
  brandTag: { fontSize: 14, color: colors.sage, marginTop: 4 },
  card: { marginTop: 12 },
  hello: { fontSize: 20, fontWeight: '700', color: colors.ink, marginBottom: 12 },
  row: { fontSize: 15, color: colors.ink, marginTop: 6 },
  error: { color: colors.danger, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  gap: { marginTop: 12 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.ivory,
    borderRadius: 999,
    minHeight: 48,
    paddingHorizontal: 18,
    marginTop: 16,
    gap: 10,
  },
  searchText: { fontSize: 15, color: colors.sage },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 16,
    gap: 12,
  },
  quickItem: {
    flex: 1,
    minWidth: '45%',
    alignItems: 'center',
    backgroundColor: colors.ivory,
    borderRadius: 12,
    paddingVertical: 20,
    borderWidth: 1,
    borderColor: colors.line,
  },
  quickLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.ink,
    marginTop: 8,
  },
  section: { marginTop: 20 },
  sectionTitle: { fontSize: 18, fontFamily: 'BricolageGrotesque_700Bold', color: colors.ink, marginBottom: 10 },
  productRow: {
    backgroundColor: colors.ivory,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  productVisual: {
    width: 64, height: 64, borderRadius: 12, backgroundColor: colors.cream,
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  productImage: { width: '100%', height: '100%' },
  productFlex: { flex: 1 },
  productName: { fontSize: 15, color: colors.ink, fontFamily: 'BricolageGrotesque_700Bold' },
  productSub: { fontSize: 12, color: colors.sage, marginTop: 2, fontFamily: 'BricolageGrotesque_400Regular' },
  priceRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  productPrice: { fontSize: 16, color: colors.forest, fontFamily: 'BricolageGrotesque_700Bold' },
  discountBadge: {
    backgroundColor: colors.amber,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginLeft: 8,
  },
  discountText: { fontSize: 11, color: colors.ink, fontFamily: 'BricolageGrotesque_700Bold' },
  aiPrice: { fontSize: 12, color: colors.sage, fontFamily: 'BricolageGrotesque_400Regular', marginTop: 2 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  categoryBadge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  categoryBadgeText: { fontSize: 11, color: colors.cream, fontFamily: 'BricolageGrotesque_700Bold' },
  outOfStockBadge: { backgroundColor: colors.dangerTint, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  outOfStockText: { fontSize: 11, color: colors.danger, fontFamily: 'BricolageGrotesque_700Bold' },
  skeletonCard: { backgroundColor: colors.amberTint, borderRadius: 16, height: 132, marginTop: 12 },
  skeletonSearch: { backgroundColor: colors.amberTint, borderRadius: 999, height: 48, marginTop: 16 },
  skeletonQuick: { flex: 1, minWidth: '45%', backgroundColor: colors.amberTint, borderRadius: 12, height: 86 },
  skeletonRow: { backgroundColor: colors.amberTint, borderRadius: 16, height: 92, marginBottom: 10 },
  linkRow: { alignItems: 'center', marginTop: 24 },
  link: { color: colors.forest, fontWeight: '700', fontSize: 15 },
});

