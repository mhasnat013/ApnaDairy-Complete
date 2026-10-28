// app/(customer)/marketplace/index.tsx
// Marketplace: product list with search, category filter, and sort.
// Data: GET /marketplace/products/ via marketplaceService.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { listProducts } from '../../../src/services/customer/marketplaceService';
import type { Product } from '../../../src/types/customerModels';
import { colors } from '../../../src/theme/colors';
import { font } from '../../../src/theme/theme';
import { Ionicons } from '@expo/vector-icons';
import { CategoryIcon } from '../../../src/components/marketplace/CategoryIcon';
import { FilterDrawer, type MarketplaceFilters } from '../../../src/components/marketplace/FilterDrawer';

const F = font.family;

function formatRs(value: number | null | undefined): string {
  if (value == null) return '—';
  return `Rs ${Number(value).toLocaleString('en-PK')}`;
}

const CATEGORIES = ['Sab', 'Doodh', 'Dahi', 'Makhan', 'Desi Ghee', 'Paneer'];
// English display labels for the category chips. The chip VALUES stay unchanged:
// they are passed to the marketplace API (exact match on the web `products`
// table's category column) and arrive from the home screen via route params.
const CATEGORY_LABELS: Record<string, string> = {
  Sab: 'All',
  Doodh: 'Milk',
  Dahi: 'Yogurt',
  Makhan: 'Butter',
};
const SORTS: Array<{ key: 'newest' | 'price_asc' | 'price_desc'; label: string }> = [
  { key: 'newest', label: 'Newest' },
  { key: 'price_asc', label: 'Price: low to high' },
  { key: 'price_desc', label: 'Price: high to low' },
];

function ProductRow({ item, onPress }: { item: Product; onPress: () => void }): React.JSX.Element {
  const price = item.final_price ?? item.price;
  const hasDiscount = (item.discount_pct ?? 0) > 0;
  return (
    <TouchableOpacity
      onPress={onPress}
      style={{
        backgroundColor: colors.ivory, borderRadius: 20, padding: 14,
        marginBottom: 12, flexDirection: 'row',
      }}
    >
      <View
        style={{
          width: 76, height: 76, borderRadius: 14, backgroundColor: colors.cream,
          alignItems: 'center', justifyContent: 'center', marginRight: 12,
        }}
      >
        <CategoryIcon category={item.category} name={item.name} size={36} color={colors.forest} />
      </View>
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: colors.ink }} numberOfLines={1}>
          {item.name ?? 'Product'}
        </Text>
        <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 12, color: colors.sage, marginTop: 2 }} numberOfLines={1}>
          {[item.manager?.center_name, item.unit ? `/${item.unit}` : null].filter(Boolean).join(' ')}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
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
      </View>
    </TouchableOpacity>
  );
}

export default function MarketplaceScreen(): React.JSX.Element {
  const params = useLocalSearchParams<{ category?: string; city?: string }>();
  const [items, setItems] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [category, setCategory] = useState(params.category ?? 'Sab');
  const [sort, setSort] = useState<'newest' | 'price_asc' | 'price_desc'>('newest');
  const [city, setCity] = useState(params.city ?? '');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [filterVisible, setFilterVisible] = useState(false);
  const activeFilterCount =
    (category !== 'Sab' ? 1 : 0) +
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
        category: category !== 'Sab' ? category : undefined,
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
        setError(e instanceof Error ? e.message : 'The products could not be loaded.');
      }
    }
  }, [debouncedQuery, category, city, minPrice, maxPrice, sort]);

  useEffect(() => {
    if (params.category) setCategory(params.category);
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

  return (
    <View style={{ flex: 1, backgroundColor: colors.cream }}>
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

      {/* Category chips */}
      <View style={{ paddingHorizontal: 16, marginBottom: 4 }}>
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={CATEGORIES}
          keyExtractor={(c) => c}
          renderItem={({ item: cat }) => {
            const active = category === cat;
            return (
              <TouchableOpacity
                onPress={() => setCategory(cat)}
                style={{
                  backgroundColor: active ? colors.forest : colors.ivory,
                  borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9,
                  marginRight: 8, minHeight: 40, justifyContent: 'center',
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <CategoryIcon category={cat} name={null} size={16} color={active ? colors.cream : colors.forest} />
                <Text style={{ fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 13, color: active ? colors.cream : colors.ink }}>
                  {CATEGORY_LABELS[cat] ?? cat}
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
      ) : error ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: colors.ink, textAlign: 'center' }}>{error}</Text>
          <TouchableOpacity onPress={onRefresh} style={{ marginTop: 12 }}>
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: colors.forest }}>
              Try again
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item, i) => String(item.id ?? i)}
          contentContainerStyle={{ padding: 16, paddingTop: 4, paddingBottom: 32 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.forest} />}
          renderItem={({ item }) => <ProductRow item={item} onPress={() => openProduct(item.id)} />}
          ListEmptyComponent={
            <View style={{ alignItems: 'center', marginTop: 48 }}>
              <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 15, color: colors.sage }}>No products found.</Text>
            </View>
          }
        />
      )}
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
          setCategory('Sab');
          setCity('');
          setMinPrice('');
          setMaxPrice('');
          setSort('newest');
          setFilterVisible(false);
        }}
      />
    </View>
  );
}
