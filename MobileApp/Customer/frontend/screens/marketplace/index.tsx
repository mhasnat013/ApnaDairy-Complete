// app/(customer)/marketplace/index.tsx
// Category tab: search, category circles, quality/date filters, and
// EVERY product matching the filters — all pages (listAllProducts), and
// no one-product-per-shop dedupe: a shop with ten products shows all
// ten. Only the user's own search/category/quality/date/price filters
// narrow the list. Data: GET /marketplace/products/ via marketplaceService.
// Each row shows the product image, name, shop name + verified blue tick +
// IoT badge, price per litre, the AI test line, and the grade WORD
// (Excellent / Good / Fair) — never "Category A/B/C", never "AI price:".
// A milk product with 0 available stays visible with an out-of-stock
// state, it is never hidden.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppImage } from '@shared/components/common/AppImage';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@shared/theme/ThemeContext';
import { useGradient } from '@shared/theme/gradient';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { listAllProducts } from '@customer/services/marketplaceService';
import type { Product } from '@customer/types/customerModels';
import { isExpiredProduct } from '@customer/types/customerModels';
import { productImageFor, productImages } from '@customer/components/productImages';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { EmptyState } from '@shared/components/common/EmptyState';
import { font } from '@shared/theme/theme';
import { Ionicons } from '@expo/vector-icons';
import { CategoryIcon } from '@customer/components/marketplace/CategoryIcon';
import { ShopBadge } from '@shared/components/common/ShopBadge';
import { FilterDrawer, type MarketplaceFilters } from '@customer/components/marketplace/FilterDrawer';
import { clearSession } from '@shared/api/client';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Logo } from '@shared/components/common/Logo';

// Ink label on amber fills (#e2a93b) — same in both modes;
// the palette contract has no ink token, so this local const is the label colour.
const INK = '#14231a';


const F = font.family;

const STR = {
  categories: { en: 'Categories', ur: 'زمرے' },
  subtitle: {
    en: 'Fresh milk and traditional dairy products',
    ur: 'تازہ دودھ اور روایتی ڈیری مصنوعات',
  },
  searchPlaceholder: { en: 'Search products or shops...', ur: 'مصنوعات یا دکانیں تلاش کریں...' },
  all: { en: 'All', ur: 'سب' },
  milk: { en: 'Milk', ur: 'دودھ' },
  desiGhee: { en: 'Desi Ghee', ur: 'دیسی گھی' },
  cheese: { en: 'Cheese', ur: 'پنیر' },
  butter: { en: 'Butter', ur: 'مکھن' },
  yogurt: { en: 'Yogurt', ur: 'دہی' },
  cream: { en: 'Cream', ur: 'کریم' },
  lassi: { en: 'Lassi', ur: 'لسی' },
  qualityAll: { en: 'Quality: All', ur: 'معیار: سب' },
  dateAll: { en: 'Date: All', ur: 'تاریخ: سب' },
  today: { en: 'Today', ur: 'آج' },
  twoDays: { en: '2 days', ur: '2 دن' },
  excellent: { en: 'Excellent', ur: 'بہترین' },
  good: { en: 'Good', ur: 'اچھا' },
  fair: { en: 'Fair', ur: 'مناسب' },
  premium: { en: 'Premium', ur: 'پریمیم' },
  fresh: { en: 'Fresh', ur: 'تازہ' },
  standard: { en: 'Standard', ur: 'معیاری' },
  outOfStock: { en: 'Out of stock', ur: 'اسٹاک ختم' },
  expired: { en: 'Expired', ur: 'میعاد ختم' },
  noProducts: { en: 'No products found.', ur: 'کوئی مصنوعات نہیں ملیں۔' },
  freshness: { en: 'Freshness', ur: 'تازگی' },
  aiTested: { en: 'AI tested', ur: 'AI سے جانچا گیا' },
  product: { en: 'Product', ur: 'مصنوعات' },
  productsCount: { en: 'products', ur: 'مصنوعات' },
};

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
const CATEGORIES: Array<{ value: string; labelKey: 'all' | 'milk' | 'desiGhee' | 'cheese' | 'butter' | 'yogurt' | 'cream' | 'lassi' }> = [
  { value: '', labelKey: 'all' },
  { value: 'milk', labelKey: 'milk' },
  { value: 'ghee', labelKey: 'desiGhee' },
  { value: 'cheese', labelKey: 'cheese' },
  { value: 'butter', labelKey: 'butter' },
  { value: 'yogurt', labelKey: 'yogurt' },
  { value: 'cream', labelKey: 'cream' },
  { value: 'lassi', labelKey: 'lassi' },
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

// Grade word, same mapping as Home: freshness score >= 90 Excellent,
// 70-89 Good, below 70 Fair. Falls back to the freshness_category
// letter (A/B/C) when no AI freshness score is present.
export type GradeWord = 'Excellent' | 'Good' | 'Fair';

function gradeWord(item: Product): GradeWord | null {
  const score = item.ai_reading?.freshness_score;
  if (typeof score === 'number') {
    if (score >= 90) return 'Excellent';
    if (score >= 70) return 'Good';
    return 'Fair';
  }
  if (item.freshness_category === 'A') return 'Excellent';
  if (item.freshness_category === 'B') return 'Good';
  if (item.freshness_category === 'C') return 'Fair';
  return null;
}

// Availability for the row: milk availability comes from listed_l,
// exposed by the API as available_qty (stock_qty is NULL for milk rows
// by constraint). Non-milk availability is stock_qty. A product is out
// of stock when it is unavailable or its available quantity is 0.
function isOutOfStock(item: Product): boolean {
  if (item.is_available === false) return true;
  const qty = item.available_qty ?? (item.category === 'milk' ? item.listed_l : item.stock_qty);
  if (qty == null) return false;
  return Number(qty) <= 0;
}

// Product picture: distinct per product type (productImageFor), so the
// milk types no longer share one bottle image. Every product has a
// local picture, so no remote/fallback branch is needed here.
function productPicture(item: Product, index?: number): ReturnType<typeof productImageFor> {
  return productImageFor(item, index);
}

function todayStr(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
}

// Days since the product was made, from made_on. Null when made_on is
// missing — such items are never hidden by the date filter.
function daysSinceMade(item: Product): number | null {
  if (!item.made_on) return null;
  const made = item.made_on.slice(0, 10);
  const today = todayStr();
  if (made > today) return 0;
  const ms = Date.parse(`${today}T00:00:00`) - Date.parse(`${made}T00:00:00`);
  if (!Number.isFinite(ms)) return null;
  return Math.floor(ms / 86400000);
}

type QualityFilter = 'all' | GradeWord;
type DateFilter = 'all' | 'today' | '2days';

const QUALITY_OPTIONS: Array<{ value: QualityFilter; labelKey: 'all' | 'excellent' | 'good' | 'fair' }> = [
  { value: 'all', labelKey: 'all' },
  { value: 'Excellent', labelKey: 'excellent' },
  { value: 'Good', labelKey: 'good' },
  { value: 'Fair', labelKey: 'fair' },
];

const DATE_OPTIONS: Array<{ value: DateFilter; labelKey: 'all' | 'today' | 'twoDays' }> = [
  { value: 'all', labelKey: 'all' },
  { value: 'today', labelKey: 'today' },
  { value: '2days', labelKey: 'twoDays' },
];

function ProductRow({ item, index, onPress, onShopPress }: { item: Product; index?: number; onPress: () => void; onShopPress: () => void }): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const price = item.final_price ?? item.price;
  const hasDiscount = (item.discount_pct ?? 0) > 0;
  const picture = productPicture(item, index);
  const outOfStock = isOutOfStock(item);
  // Expired rows stay visible with an "Expired" badge; the detail
  // screen disables Order Now for them.
  const expired = isExpiredProduct(item);
  const shopName = item.manager?.center_name ?? null;
  const word = gradeWord(item);
  const score = item.ai_reading?.freshness_score;
  const gradeLabel =
    item.ai_reading?.grade === 'premium'
      ? t(STR.premium)
      : item.ai_reading?.grade === 'fresh'
        ? t(STR.fresh)
        : item.ai_reading?.grade === 'standard'
          ? t(STR.standard)
          : null;
  // Grade chip: tint background + strong text (readable on light and true-black dark).
  const gradeChip =
    word === 'Excellent'
      ? { bg: c.successTint, text: c.greenText }
      : word === 'Good'
        ? { bg: c.amberTint, text: c.yellowText }
        : { bg: c.dangerTint, text: c.redText };
  const gradeText = word === 'Excellent' ? t(STR.excellent) : word === 'Good' ? t(STR.good) : t(STR.fair);
  // Price per litre first; the unit is per litre for milk, otherwise
  // the product's own unit.
  const unitLabel = item.category === 'milk' ? 'L' : item.unit;
  return (
    <TouchableOpacity
      onPress={onPress}
      style={{
        backgroundColor: c.card, borderRadius: 20, padding: 12, borderWidth: 1, borderColor: c.sectionBorder, borderTopWidth: 4, borderTopColor: c.secondary,
        marginBottom: 12, flexDirection: 'row', gap: 12,
        shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8,
        shadowOffset: { width: 0, height: 2 }, elevation: 2,
      }}
    >
      <View
        style={{
          width: 96, height: 96, borderRadius: 16, backgroundColor: c.surfaceAlt,
          alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
        }}
      >
        {picture ? (
          <AppImage
            source={typeof picture === 'string' ? { uri: picture } : picture}
            style={{ width: '100%', height: '100%' }}
            resizeMode="cover"
          />
        ) : (
          <CategoryIcon category={item.category} name={item.name} size={40} color={c.greenText} />
        )}
      </View>
      <View style={{ flex: 1, paddingVertical: 2 }}>
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.text }} numberOfLines={2}>
          {item.name ?? t(STR.product)}
        </Text>
        {shopName ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
            <Pressable
              onPress={onShopPress}
              hitSlop={6}
              style={({ pressed }) => [{ flexShrink: 1 }, pressed && { opacity: 0.7 }]}
            >
              <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 12, color: c.textMuted }} numberOfLines={1}>
                {shopName}
                {item.manager?.city ? ` • ${item.manager.city}` : ''}
              </Text>
            </Pressable>
            <ShopBadge isVerified={item.manager?.is_verified} hasIot={item.manager?.has_iot_device} />
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'baseline', marginTop: 6 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 18, color: c.greenText }}>
            {formatRs(price)}
          </Text>
          {unitLabel ? (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 12, color: c.textMuted }}>
              /{unitLabel}
            </Text>
          ) : null}
          {hasDiscount ? (
            <View style={{ backgroundColor: c.accent, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2, marginLeft: 8 }}>
              {/* Deal badge: amber fill, dark forest label. */}
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 11, color: c.primaryDeep }}>
                -{item.discount_pct}%
              </Text>
            </View>
          ) : null}
        </View>
        {typeof score === 'number' ? (
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 12, color: c.textMuted, marginTop: 2 }} numberOfLines={1}>
            {t(STR.aiTested)} ✓ · {t(STR.freshness)} {score}/100{gradeLabel ? ` · ${gradeLabel}` : ''}
          </Text>
        ) : word ? (
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 12, color: c.textMuted, marginTop: 2 }} numberOfLines={1}>
            {t(STR.freshness)} {gradeText}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {word ? (
            <View style={{ backgroundColor: gradeChip.bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 11, color: gradeChip.text }}>
                {gradeText}
              </Text>
            </View>
          ) : null}
          {outOfStock ? (
            <View style={{ backgroundColor: c.dangerTint, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 11, color: c.redText }}>
                {t(STR.outOfStock)}
              </Text>
            </View>
          ) : null}
          {expired ? (
            <View style={{ backgroundColor: c.dangerTint, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 11, color: c.redText }}>
                {t(STR.expired)}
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
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const params = useLocalSearchParams<{ category?: string; city?: string }>();
  const [items, setItems] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [category, setCategory] = useState(normalizeCategoryParam(params.category));
  const [quality, setQuality] = useState<QualityFilter>('all');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [sort, setSort] = useState<'newest' | 'price_asc' | 'price_desc'>('newest');
  const [city, setCity] = useState(params.city ?? '');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [filterVisible, setFilterVisible] = useState(false);
  const activeFilterCount =
    (category !== '' ? 1 : 0) +
    (quality !== 'all' ? 1 : 0) +
    (dateFilter !== 'all' ? 1 : 0) +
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

  // Header gradient from the shared theme helper (web: CSS gradient; native: solid primary).
  const gradient = useGradient();

  const load = useCallback(async () => {
    const seq = ++requestSeq.current;
    try {
      setError(null);
      const min = minPrice.trim() === '' ? undefined : Number(minPrice);
      const max = maxPrice.trim() === '' ? undefined : Number(maxPrice);
      const res = await listAllProducts({
        q: debouncedQuery.trim() || undefined,
        category: category !== '' ? category : undefined,
        city: city.trim() || undefined,
        min_price: min !== undefined && Number.isFinite(min) && min >= 0 ? min : undefined,
        max_price: max !== undefined && Number.isFinite(max) && max >= 0 ? max : undefined,
        sort,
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

  // Client-side filtering on the fetched list: shop-name search (the
  // server search covers product name/description, so those matches are
  // kept too), quality grade word, and date. NO per-shop dedupe — every
  // product from every shop stays listed.
  const visibleItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (q) {
        const haystack = [item.name, item.description, item.manager?.center_name]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      if (quality !== 'all' && gradeWord(item) !== quality) return false;
      if (dateFilter !== 'all') {
        const age = daysSinceMade(item);
        if (age != null) {
          if (dateFilter === 'today' && age !== 0) return false;
          if (dateFilter === '2days' && age > 1) return false;
        }
      }
      return true;
    });
  }, [items, query, quality, dateFilter]);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: c.background, alignItems: 'center' }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 1024 }}>
      <View style={[gradient, { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 18, borderBottomWidth: 4, borderBottomColor: c.secondary, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden' }]}>
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '30%', backgroundColor: c.gloss }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}><Logo size={40} /></View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 24, color: c.white }}>{t(STR.categories)}</Text>
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.chatTint, marginTop: 2 }}>{t(STR.subtitle)}</Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 }}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => load()}
            placeholder={t(STR.searchPlaceholder)}
            placeholderTextColor={c.textMuted}
            returnKeyType="search"
            style={{
              flex: 1, backgroundColor: c.input, borderRadius: 999, borderWidth: 1, borderColor: c.border,
              paddingHorizontal: 18, minHeight: 48, fontFamily: 'BricolageGrotesque_400Regular', fontSize: 15, color: c.text }}
          />
          <TouchableOpacity
            onPress={() => setFilterVisible(true)}
            accessibilityLabel={t({ en: 'Open filters', ur: 'فلٹر کھولیں' })}
            style={{
              width: 48, height: 48, borderRadius: 16, backgroundColor: c.accent,
              alignItems: 'center', justifyContent: 'center',
            }}
          >
            <Ionicons name="options" size={22} color={INK} />
            {activeFilterCount > 0 ? (
              <View style={{ position: 'absolute', top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: c.amberTint, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderWidth: 1, borderColor: c.border }}>
                <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 11, color: c.text }}>{activeFilterCount}</Text>
              </View>
            ) : null}
          </TouchableOpacity>
        </View>
      </View>

      {/* Category circles: values are DB enum values sent to the API. */}
      <View style={{ paddingTop: 12, paddingBottom: 4 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}>
          {CATEGORIES.map((cat) => {
            const active = category === cat.value;
            const picture = cat.value ? productImages[cat.value] : null;
            return (
              <TouchableOpacity
                key={cat.value || 'all'}
                onPress={() => setCategory(cat.value)}
                style={{ alignItems: 'center', width: 64 }}
              >
                <View
                  style={{
                    width: 56, height: 56, borderRadius: 28, overflow: 'hidden',
                    backgroundColor: active ? c.accentTint : c.surface,
                    borderWidth: active ? 3 : 1, borderColor: active ? c.accent : c.sectionBorder,
                    alignItems: 'center', justifyContent: 'center',
                  }}
                >
                  {picture ? (
                    <AppImage source={picture} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                  ) : (
                    <Ionicons name="grid" size={24} color={active ? c.white : c.greenText} />
                  )}
                </View>
                <Text
                  style={{
                    fontFamily: active ? 'BricolageGrotesque_700Bold' : 'BricolageGrotesque_400Regular',
                    fontSize: 11, color: active ? c.greenText : c.text,
                    marginTop: 4, textAlign: 'center',
                  }}
                  numberOfLines={1}
                >
                  {t(STR[cat.labelKey])}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Quality + date filter row (client-side, on the fetched list). */}
      <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4, gap: 8 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {QUALITY_OPTIONS.map((opt) => {
            const active = quality === opt.value;
            return (
              <TouchableOpacity
                key={opt.value}
                onPress={() => setQuality(opt.value)}
                style={{
                  backgroundColor: active ? c.accent : c.surface,
                  borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8,
                  borderWidth: 1, borderColor: active ? c.accent : c.border,
                }}
              >
                <Text style={{ fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 12, color: active ? INK : c.text }}>
                  {opt.value === 'all' ? t(STR.qualityAll) : t(STR[opt.labelKey])}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {DATE_OPTIONS.map((opt) => {
            const active = dateFilter === opt.value;
            return (
              <TouchableOpacity
                key={opt.value}
                onPress={() => setDateFilter(opt.value)}
                style={{
                  backgroundColor: active ? c.accent : c.surface,
                  borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8,
                  borderWidth: 1, borderColor: active ? c.accent : c.border,
                }}
              >
                <Text style={{ fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 12, color: active ? INK : c.text }}>
                  {opt.value === 'all' ? t(STR.dateAll) : t(STR[opt.labelKey])}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator size="large" color={c.greenText} />
        </View>
      ) : (
        <FlatList
          data={visibleItems}
          initialNumToRender={12}
          windowSize={7}
          ListHeaderComponent={
            visibleItems.length ? (
              <Text style={{ fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 13, color: c.textMuted, marginBottom: 10 }}>
                {visibleItems.length} {t(STR.productsCount)}
              </Text>
            ) : null
          }
          keyExtractor={(item, i) => String(item.id ?? i)}
          contentContainerStyle={{ padding: 16, paddingTop: 8, paddingBottom: 32 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.primary} />}
          renderItem={({ item, index }) => <ProductRow item={item} index={index} onPress={() => openProduct(item.id ?? null)} onShopPress={() => openShop(item.manager?.id)} />}
          ListEmptyComponent={
            <EmptyState title={t(STR.noProducts)} message={t(STR.subtitle)} />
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
    </SafeAreaView>
  );
}
