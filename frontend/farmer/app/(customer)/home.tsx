// Customer home screen — the landing tab after customer login/signup.
// Loads the real customer profile (authService.getMyProfile, via b2cClient)
// and the personalized home feed (homeService.getHomeFeed): featured
// products, value picks and nearby shops from area managers (web project).
import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, Pressable, Alert, ScrollView } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { shouldRefetch } from '../../src/utils/focusCache';
import { Screen } from '../../src/components/common/Screen';
import { AppButton } from '../../src/components/common/AppButton';
import { Card } from '../../src/components/common/Card';
import { Logo } from '../../src/components/common/Logo';
import { colors } from '../../src/theme/colors';
import { clearSession } from '../../src/api/client';
import { getMyProfile } from '../../src/services/customer/authService';
import { getHomeFeed } from '../../src/services/customer/homeService';
import type { CustomerProfile, HomeFeed, ManagerOut, Product } from '../../src/types/customerModels';

const QUICK_LINKS = [
  { label: 'Marketplace', icon: 'storefront-outline', route: '/(customer)/marketplace' as const },
  { label: 'Cart', icon: 'cart-outline', route: '/(customer)/cart' as const },
  { label: 'Orders', icon: 'receipt-outline', route: '/(customer)/orders' as const },
] as const;

function formatRs(value: number | null | undefined): string {
  if (value == null) return '—';
  return `Rs ${Number(value).toLocaleString('en-PK')}`;
}

function ProductRow({ item, onPress }: { item: Product; onPress: () => void }) {
  const price = item.final_price ?? item.price;
  const hasDiscount = (item.discount_pct ?? 0) > 0;
  return (
    <Pressable onPress={onPress} style={styles.productRow}>
      <View style={styles.productFlex}>
        <Text style={styles.productName} numberOfLines={1}>
          {item.name ?? 'Product'}
        </Text>
        <Text style={styles.productSub} numberOfLines={1}>
          {[item.manager?.center_name, item.unit ? `/${item.unit}` : null].filter(Boolean).join(' ')}
        </Text>
        <View style={styles.priceRow}>
          <Text style={styles.productPrice}>{formatRs(price)}</Text>
          {hasDiscount ? (
            <View style={styles.discountBadge}>
              <Text style={styles.discountText}>-{item.discount_pct}%</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

function ManagerRow({ item, onPress }: { item: ManagerOut; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.productRow}>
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
    </Pressable>
  );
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
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.forest} />
          </View>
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

            <Pressable style={styles.searchBar} onPress={() => router.push('/(customer)/search')}>
              <Ionicons name="search-outline" size={20} color={colors.sage} />
              <Text style={styles.searchText}>Search products...</Text>
            </Pressable>

            <View style={styles.quickGrid}>
              {QUICK_LINKS.map((link) => (
                <Pressable
                  key={link.label}
                  style={styles.quickItem}
                  onPress={() => router.push(link.route)}
                >
                  <Ionicons name={link.icon as any} size={28} color={colors.forest} />
                  <Text style={styles.quickLabel}>{link.label}</Text>
                </Pressable>
              ))}
            </View>

            {feed?.featured?.length ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Featured products</Text>
                {feed.featured.map((p, i) => (
                  <ProductRow key={String(p.id ?? i)} item={p} onPress={() => openProduct(p.id)} />
                ))}
              </View>
            ) : null}

            {feed?.value_picks?.length ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Value picks</Text>
                {feed.value_picks.map((p, i) => (
                  <ProductRow key={String(p.id ?? i)} item={p} onPress={() => openProduct(p.id)} />
                ))}
              </View>
            ) : null}

            {feed?.nearby_managers?.length ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Nearby shops</Text>
                {feed.nearby_managers.map((m, i) => (
                  <ManagerRow key={String(m.id ?? i)} item={m} onPress={() => openCity(m.city)} />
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
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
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
  },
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
  linkRow: { alignItems: 'center', marginTop: 24 },
  link: { color: colors.forest, fontWeight: '700', fontSize: 15 },
});
