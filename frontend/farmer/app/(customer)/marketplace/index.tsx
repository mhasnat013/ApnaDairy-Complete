// app/(customer)/marketplace/index.tsx
// Marketplace: Daraz-style 2-column product grid with search, category
// filter, and sort. Data: GET /marketplace/products/ via marketplaceService.
// Each card shows the category picture (CategoryIcon fallback), name,
// shop name + city, selling price, discount badge when present, the
// freshness Category A/B/C badge, and the AI price alongside the
// selling price. Milk cards also show the sale-time AI milk test line
// (freshness score + grade, or "Not available yet" when the milk has
// no accepted IoT test); byproducts show no AI test line. Milk cards
// show availability from listed_l via the API's available_qty field;
// a milk product with 0 available stays visible with an out-of-stock
// state, it is never hidden.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { listProducts } from '../../../src/services/customer/marketplaceService';
import type { Product } from '../../../src/types/customerModels';
import { isExpiredProduct } from '../../../src/types/customerModels';
import { colors } from '../../../src/theme/colors';
import { ErrorPopup } from '../../../src/components/common/ErrorPopup';
import { font } from '../../../src/theme/theme';
import { Ionicons } from '@expo/vector-icons';
import { CategoryIcon } from '../../../src/components/marketplace/CategoryIcon';
import { AiMilkReading } from '../../../src/components/customer/AiMilkReading';
import { ShopBadge } from '../../../src/components/common/ShopBadge';
import { pictureForCategory } from '../../../src/components/marketplace/categoryPictures';
import { FilterDrawer, type MarketplaceFilters } from '../../../src/components/marketplace/FilterDrawer';
import { clearSession } from '../../../src/api/client';

const F = font.family;

function formatRs(value: number | null | undefined): string {
  if (value == null) return '—';
  return `Rs ${Number(value).toLocaleString('en-PK')}`;
}

// Category filter options. Values are DB enum values from the web
// `products` table's category column (milk, ghee, yogurt, butter,
// cheese, cream, lassi) — these are what the API receives. Labels are
// user-friendly display text only. Paneer is deliberately NOT a filter
// option: the enum has no paneer value, so a paneer filter returns
// an empty list.
const CATEGORIES: Array<{ value: string; label: string }> = [
  { value: '', label: 'All' },
  { value: 'milk', label: 'Milk' },
  { value: 'ghee', label: 'Ghee' },
  { value: 'yogurt', label: 'Yogurt' },
  { value: 'butter', label: 'Butter' },
  { value: 'cheese', label: 'Cheese' },
  { value: 'cream', label: 'Cream' },
  { value: 'lassi', label: 'Lassi' },
];

// Older label-style category params (from earlier builds or deep links)
// mapped to DB enum values, so an old link still lands on the right list.
// Paneer has no enum value, so it falls back to All instead of filtering
// to an empty list.
const LEGACY_CATEGORY_VALUES: Record<string, string> = {
  sab: '',
  all: '',
  doodh: 'milk',
  dahi: 'yogurt',
  curd: 'yogurt',
  makhan: 'butter',
  'desi ghee': 'ghee',
  paneer: '',
};

function normalizeCategoryParam(param: string | undefined): string {
  if (!param) return '';
  const key = param.trim().toLowerCase();
  if (CATEGORIES.some((c) => c.value === key)) return key;
  return LEGACY_CATEGORY_VALUES[key] ?? '';
}

const SORTS: Array<{ key: 'newest' | 'price_asc' | 'price_desc'; label: string }> = [
  { key: 'newest', label: 'Newest' },
  { key: 'price_asc', label: 'Price: low to high' },
  { key: 'price_desc', label: 'Price: high to low' },
];

// Category badge color: A = fresh, B = mid-life, C = near expiry.
// The label is a freshness category, never an AI grade claim.
function categoryBadgeBg(category: string | null | undefined): string {
  if (category === 'A') return colors.forest;
  if (category === 'B') return colors.amber;
  if (category === 'C') return colors.danger;
  return colors.sage;
}

// Availability for the card: milk availability comes from listed_l,
// exposed by the API as available_qty (stock_qty is NULL for milk rows
// by constraint). Non-milk availability is stock_qty. A product is out
// of stock when it is unavailable or its available quantity is 0.
function isOutOfStock(item: Product): boolean {
  if (item.is_available === false) return true;
  const qty = item.available_qty ?? (item.category === 'milk' ? item.listed_l : item.stock_qty);
  if (qty == null) return false;
  return Number(qty) <= 0;
}

function ProductCard({ item, onPress, onShopPress }: { item: Product; onPress: () => void; onShopPress: () => void }): React.JSX.Element {
  const price = item.final_price ?? item.price;
  const hasDiscount = (item.discount_pct ?? 0) > 0;
  const picture = item.category ? pictureForCategory(item.category) : null;
  const outOfStock = isOutOfStock(item);
  // Expired cards stay visible with an "Expired" badge; the detail
  // screen disables Add to cart and Order Now for them.
  const expired = isExpiredProduct(item);
  const shopName = item.manager?.center_name ?? null;
  return (
    <TouchableOpacity
      onPress={onPress}
      style={{
        flex: 1, backgroundColor: colors.ivory, borderRadius: 20, padding: 10,
        marginBottom: 12, overflow: 'hidden',
      }}
    >
      <View
        style={{
          height: 120, borderRadius: 14, backgroundColor: colors.cream,
          alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
        }}
      >
        {picture ? (
          <Image source={{ uri: picture }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
        ) : (
          <CategoryIcon category={item.category} name={item.name} size={44} color={colors.forest} />
        )}
      </View>
      <View style={{ paddingHorizontal: 4, paddingTop: 10, paddingBottom: 4 }}>
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: colors.ink }} numberOfLines={2}>
          {item.name ?? 'Product'}
        </Text>
        {shopName ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
            <Pressable onPress={onShopPress} hitSlop={6} style={{ flexShrink: 1 }}>
              <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 11, color: colors.sage }} numberOfLines={1}>
                {shopName}
                {item.manager?.city ? ` • ${item.manager.city}` : ''}
              </Text>
            </Pressable>
            <ShopBadge isVerified={item.manager?.is_verified} hasIot={item.manager?.has_iot_device} />
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 16, color: colors.forest }}>
            {formatRs(price)}
          </Text>
          {hasDiscount ? (
            <View style={{ backgroundColor: colors.amber, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, marginLeft: 8 }}>
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 11, color: colors.ink }}>
                -{item.discount_pct}%
              </Text>
            </View>
          ) : null}
        </View>
        {item.ai_price != null ? (
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 12, color: colors.sage, marginTop: 2 }}>
            AI price: {formatRs(item.ai_price)}
          </Text>
        ) : null}
        {/* Sale-time AI milk test, milk only: byproducts are never
            IoT-tested and show no test line. The Category A/B/C badge
            below is a shelf-life band from expiry dates, not this test. */}
        {item.category === 'milk' ? (
          <AiMilkReading reading={item.ai_reading} variant="line" />
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {item.freshness_category ? (
            <View style={{ backgroundColor: categoryBadgeBg(item.freshness_category), borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 11, color: colors.cream }}>
                Category {item.freshness_category}
              </Text>
            </View>
          ) : null}
          {outOfStock ? (
            <View style={{ backgroundColor: colors.dangerTint, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 11, color: colors.danger }}>
                Out of stock
              </Text>
            </View>
          ) : null}
          {expired ? (
            <View style={{ backgroundColor: colors.dangerTint, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 11, color: colors.danger }}>
                Expired
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </TouchableOpacity>
  );
}


// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

export default function MarketplaceScreen(): React.JSX.Element {
  const params = useLocalSearchParams<{ category?: string; city?: string }>();
  const [items, setItems] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [category, setCategory] = useState(normalizeCategoryParam(params.category));
  const [sort, setSort] = useState<'newest' | 'price_asc' | 'price_desc'>('newest');
  const [city, setCity] = useState(params.city ?? '');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [filterVisible, setFilterVisible] = useState(false);
  const activeFilterCount =
    (category !== '' ? 1 : 0) +
    (city.trim() !== '' ? 1 : 0) +
    (minPrice.trim() !== '' ? 1 : 0) +
    (maxPrice.trim() !== '' ? 1 : 0) +
    (sort !== 'newest' ? 1 : 0);
  // Debounce: wait 400ms after the last keystroke before searching, so we
  // don't fire a request per character.
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Sequence guard: ignore responses from older requests that finish after
  // a newer one (stale results).
  const requestSeq = useRef(0);

  const load = useCallback(async () => {
    const seq = ++requestSeq.current;
    try {
      setError(null);
      const min = minPrice.trim() === '' ? undefined : Number(minPrice);
      const max = maxPrice.trim() === '' ? undefined : Number(maxPrice);
      const res = await listProducts({
        q: debouncedQuery.trim() || undefined,
        category: category !== '' ? category : undefined,
        city: city.trim() || undefined,
        min_price: min !== undefined && Number.isFinite(min) && min >= 0 ? min : undefined,
        max_price: max !== undefined && Number.isFinite(max) && max >= 0 ? max : undefined,
        sort,
        page_size: 50,
      });
      // Only apply if this is still the latest request.
      if (seq === requestSeq.current) {
        setItems(res.items ?? []);
      }
    } catch (e) {
      if (seq === requestSeq.current) {
        if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
        setError(e instanceof Error ? e.message : 'The products could not be loaded.');
      }
    }
  }, [debouncedQuery, category, city, minPrice, maxPrice, sort]);

  useEffect(() => {
    if (params.category) setCategory(normalizeCategoryParam(params.category));
  }, [params.category]);

  useEffect(() => {
    if (params.city) {
      setCity(params.city);
    }
  }, [params.city]);

  // Debounce the query text: 400ms after last keystroke.
  useEffect(() => {
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => setDebouncedQuery(query), 400);
    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
    };
  }, [query]);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const openProduct = useCallback((id: string | null) => {
    if (id) router.push(`/(customer)/marketplace/${encodeURIComponent(id)}`);
  }, []);

  const openShop = useCallback((id: string | null | undefined) => {
    if (id) router.push(`/(customer)/shops/${encodeURIComponent(id)}`);
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: colors.cream, alignItems: 'center' }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 1024 }}>
      <View style={{ padding: 16, paddingBottom: 8 }}>
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 24, color: colors.ink }}>Marketplace</Text>
        <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: colors.sage, marginTop: 2 }}>
          Fresh milk and traditional dairy products
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 }}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => load()}
            placeholder="Search products..."
            placeholderTextColor={colors.sage}
            returnKeyType="search"
            style={{
              flex: 1, backgroundColor: colors.ivory, borderRadius: 999,
              paddingHorizontal: 18, minHeight: 48, fontFamily: 'BricolageGrotesque_400Regular', fontSize: 15, color: colors.ink }}
          />
          <TouchableOpacity
            onPress={() => setFilterVisible(true)}
            accessibilityLabel="Open filters"
            style={{
              width: 48, height: 48, borderRadius: 24, backgroundColor: colors.forest,
              alignItems: 'center', justifyContent: 'center',
            }}
          >
            <Ionicons name="options" size={22} color={colors.cream} />
            {activeFilterCount > 0 ? (
              <View style={{ position: 'absolute', top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.amber, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
                <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 11, color: colors.ink }}>{activeFilterCount}</Text>
              </View>
            ) : null}
          </TouchableOpacity>
        </View>
      </View>

      {/* Category chips: values are DB enum values sent to the API. */}
      <View style={{ paddingHorizontal: 16, marginBottom: 4 }}>
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={CATEGORIES}
          keyExtractor={(c) => c.value || 'all'}
          renderItem={({ item: cat }) => {
            const active = category === cat.value;
            return (
              <TouchableOpacity
                onPress={() => setCategory(cat.value)}
                style={{
                  backgroundColor: active ? colors.forest : colors.ivory,
                  borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9,
                  marginRight: 8, minHeight: 40, justifyContent: 'center',
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <CategoryIcon category={cat.value || 'all'} name={null} size={16} color={active ? colors.cream : colors.forest} />
                <Text style={{ fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 13, color: active ? colors.cream : colors.ink }}>
                  {cat.label}
                </Text>
              </View>
              </TouchableOpacity>
            );
          }}
        />
      </View>

      {loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator size="large" color={colors.forest} />
        </View>
      ) : (
        <FlatList
          numColumns={2}
          columnWrapperStyle={{ gap: 12 }}
          data={items}
          keyExtractor={(item, i) => String(item.id ?? i)}
          contentContainerStyle={{ padding: 16, paddingTop: 4, paddingBottom: 32 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.forest} />}
          renderItem={({ item }) => <ProductCard item={item} onPress={() => openProduct(item.id)} onShopPress={() => openShop(item.manager?.id)} />}
          ListEmptyComponent={
            <View style={{ alignItems: 'center', marginTop: 48 }}>
              <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 15, color: colors.sage }}>No products found.</Text>
            </View>
          }
        />
      )}
      </View>
      <FilterDrawer
        visible={filterVisible}
        onClose={() => setFilterVisible(false)}
        initial={{ category, minPrice, maxPrice, city, sort }}
        onApply={(f: MarketplaceFilters) => {
          setCategory(f.category);
          setCity(f.city);
          setMinPrice(f.minPrice);
          setMaxPrice(f.maxPrice);
          setSort(f.sort);
          setFilterVisible(false);
        }}
        onClear={() => {
          setCategory('');
          setCity('');
          setMinPrice('');
          setMaxPrice('');
          setSort('newest');
          setFilterVisible(false);
        }}
      />
      <ErrorPopup
        visible={!!error}
        message={error}
        onClose={() => setError(null)}
        onRetry={onRefresh}
      />
    </View>
  );
}
