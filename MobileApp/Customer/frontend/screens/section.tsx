// Customer home section list — the in-Home list behind a section's
// "See all" arrow. It lives inside the Home tab (declared with
// href: null in the customer _layout, so the tab bar stays visible)
// and shows JUST that section's items, never the Categories tab:
// ?section=fresh-today | value-picks | discount-offers |
// nearby-shops | category:<enum>.
//
// Items come from the same sources as Home: the home feed plus the
// full catalogue (listAllProducts, every page, the same call the
// marketplace makes), so the list is never capped at the feed's
// ~6-item pool. "Today" means made_on == the device's local date;
// ai_reading.tested_at only stamps when the milk was AI-tested and
// never decides freshness here. Stock is shown exactly as the
// carousel shows it (listed_l / available_qty): an out-of-stock or
// expired product is listed with its badge and a disabled Order
// button, never as available.
//
// v4 (visual only): amber accent on the back button and on each
// card's left edge, Order button with depth (crimsonDeep bottom
// edge + shadow), deeper card shadows, and an item-count line under
// the title. Fetch, section definitions, stock rule, expiry gate,
// navigation and ErrorPopup behaviour are unchanged from v3.
import React, { useCallback, useEffect, useState } from 'react';
import { AppImage } from '@shared/components/common/AppImage';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  RefreshControl,
  } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { AiMilkReading } from '@customer/components/AiMilkReading';
import { ShopBadge } from '@shared/components/common/ShopBadge';
import { productImageFor } from '@customer/components/productImages';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { BackButton } from '@shared/components/common/BackButton';
import { EmptyState } from '@shared/components/common/EmptyState';
import { PictureImage, pickPhoto } from '@shared/components/common/PictureImage';
import { ActivityIndicator } from 'react-native';
import { getHomeFeed } from '@customer/services/homeService';
import { listAllProducts } from '@customer/services/marketplaceService';
import { addToCart } from '@customer/services/cartService';
import { clearSession } from '@shared/api/client';
import type { ManagerOut, Product } from '@customer/types/customerModels';
import { isExpiredProduct } from '@customer/types/customerModels';

const STR = {
  freshToday: { en: 'Fresh today', ur: 'آج کی تازہ اشیاء' },
  valuePicks: { en: 'Value picks', ur: 'بہترین انتخاب' },
  discountOffers: { en: 'Discount offers', ur: 'رعایتی پیشکشیں' },
  nearbyShops: { en: 'Nearby shops', ur: 'قریبی دکانیں' },
  section: { en: 'Section', ur: 'سیکشن' },
  loading: { en: 'Loading...', ur: 'لوڈ ہو رہا ہے...' },
  empty: { en: 'Nothing here yet.', ur: 'یہاں ابھی کچھ نہیں ہے۔' },
  couldNotLoad: { en: 'Could not load this section.', ur: 'یہ سیکشن لوڈ نہیں ہو سکا۔' },
  catMilk: { en: 'Milk', ur: 'دودھ' },
  catGhee: { en: 'Desi Ghee', ur: 'دیسی گھی' },
  catCheese: { en: 'Cheese', ur: 'پنیر' },
  catButter: { en: 'Butter', ur: 'مکھن' },
  catYogurt: { en: 'Yogurt', ur: 'دہی' },
  catCream: { en: 'Cream', ur: 'کریم' },
  catLassi: { en: 'Lassi', ur: 'لسی' },
  excellent: { en: 'Excellent', ur: 'بہترین' },
  good: { en: 'Good', ur: 'اچھا' },
  fair: { en: 'Fair', ur: 'مناسب' },
  outOfStock: { en: 'Out of stock', ur: 'اسٹاک ختم' },
  expired: { en: 'Expired', ur: 'میعاد ختم' },
  addToCart: { en: 'Add to Cart', ur: 'ٹوکری میں ڈالیں' },
  adding: { en: 'Adding...', ur: 'شامل ہو رہا ہے...' },
  added: { en: 'Added ✓', ur: 'شامل ہو گیا ✓' },
  orderNow: { en: 'Order Now', ur: 'ابھی آرڈر کریں' },
  couldNotAdd: { en: 'Could not add to cart. Please try again.', ur: 'ٹوکری میں شامل نہیں ہو سکا۔ دوبارہ کوشش کریں۔' },
  productsWord: { en: 'products', ur: 'مصنوعات' },
  shopsWord: { en: 'shops', ur: 'دکانیں' },
};

const CATEGORY_ORDER = ['milk', 'ghee', 'cheese', 'butter', 'yogurt', 'cream', 'lassi'];

const CATEGORY_LABELS: Record<string, keyof typeof STR> = {
  milk: 'catMilk',
  ghee: 'catGhee',
  cheese: 'catCheese',
  butter: 'catButter',
  yogurt: 'catYogurt',
  cream: 'catCream',
  lassi: 'catLassi',
};

function formatRs(value: number | null | undefined): string {
  if (value == null) return '—';
  return `Rs ${Number(value).toLocaleString('en-PK')}`;
}

// Same rules as Home (home.tsx): category rank for the Fresh today
// order, made_on == local today, lower grade for Discount offers.
function categoryRank(product: Product): number {
  const rank = CATEGORY_ORDER.indexOf((product.category ?? '').trim().toLowerCase());
  return rank === -1 ? CATEGORY_ORDER.length : rank;
}

function isMadeToday(product: Product): boolean {
  const madeOn = (product.made_on ?? '').slice(0, 10);
  if (!madeOn) return false;
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
  return madeOn === today;
}

function isLowerGrade(product: Product): boolean {
  const score = product.ai_reading?.freshness_score;
  if (typeof score === 'number' && Number.isFinite(score)) return score < 80;
  const cat = (product.freshness_category ?? '').trim().toUpperCase();
  return cat === 'B' || cat === 'C';
}

function dedupeProducts(products: Product[]): Product[] {
  const seen = new Set<string>();
  const kept: Product[] = [];
  for (const p of products) {
    const id = p.id || null;
    if (id !== null) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    kept.push(p);
  }
  return kept;
}

function orderFreshToday(products: Product[]): Product[] {
  return products
    .map((p, index) => ({ p, index }))
    .sort((a, b) => categoryRank(a.p) - categoryRank(b.p) || a.index - b.index)
    .map(({ p }) => p);
}

// Mirrors HomeProductCarousel's stock rule exactly: milk availability
// is listed_l (exposed as available_qty); is_available === false is
// out of stock; a missing quantity never fakes stock either way.
function isOutOfStock(item: Product): boolean {
  if (item.is_available === false) return true;
  const qty = item.available_qty ?? (item.category === 'milk' ? item.listed_l : item.stock_qty);
  if (qty == null) return false;
  return Number(qty) <= 0;
}

// Freshness in words, never "Category A/B/C" — same mapping as the
// carousel: AI score decides when present, else freshness_category.
type GradeKey = 'excellent' | 'good' | 'fair';
function freshnessKey(item: Product): GradeKey | null {
  const score = item.ai_reading?.freshness_score;
  if (typeof score === 'number' && Number.isFinite(score)) {
    if (score >= 90) return 'excellent';
    if (score >= 70) return 'good';
    return 'fair';
  }
  const cat = (item.freshness_category ?? '').trim().toUpperCase();
  if (cat === 'A') return 'excellent';
  if (cat === 'B') return 'good';
  if (cat === 'C') return 'fair';
  return null;
}

type Palette = ReturnType<typeof useTheme>['colors'];
const makeStyles = (c: Palette) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.background },
    scroll: { paddingBottom: 24 },
    wide: { width: '100%', maxWidth: 1120, alignSelf: 'center' },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 18,
      paddingTop: 12,
      paddingBottom: 18,
      gap: 12,
      backgroundColor: c.primaryDeep,
      borderBottomWidth: 4,
      borderBottomColor: c.secondary,
      borderBottomLeftRadius: 28,
      borderBottomRightRadius: 28,
      overflow: 'hidden',
    },
    backButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: c.card,
      borderWidth: 1,
      // v4: amber accent border on the back button.
      borderColor: c.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: { flex: 1, fontSize: 22, color: c.white, fontFamily: 'BricolageGrotesque_700Bold' },
    // v4: item-count line under the title ("22 products").
    countText: { paddingHorizontal: 20, marginTop: 12, fontSize: 13, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular' },
    list: { paddingHorizontal: 20, paddingTop: 12, gap: 12 },
    card: {
      backgroundColor: c.card,
      borderRadius: 20,
      padding: 12,
      borderWidth: 1,
      borderColor: c.sectionBorder,
      // amber left accent + deeper shadow for depth.
      borderLeftWidth: 3,
      borderLeftColor: c.accent,
      shadowColor: '#000',
      shadowOpacity: 0.08,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 3 },
      elevation: 3,
    },
    row: { flexDirection: 'row', gap: 12 },
    thumb: {
      width: 76,
      height: 76,
      borderRadius: 14,
      backgroundColor: c.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      flexShrink: 0,
    },
    thumbImage: { width: '100%', height: '100%' },
    info: { flex: 1, minWidth: 0 },
    name: { fontSize: 15, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
    managerRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
    manager: {
      flexShrink: 1,
      fontSize: 12,
      color: c.textMuted,
      fontFamily: 'BricolageGrotesque_400Regular',
    },
    priceRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 6 },
    price: { fontSize: 16, color: c.success, fontFamily: 'BricolageGrotesque_700Bold' },
    unit: { fontSize: 12, color: c.textMuted, marginLeft: 2, fontFamily: 'BricolageGrotesque_400Regular' },
    badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
    gradeBadge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
    gradeText: { fontSize: 11, fontFamily: 'BricolageGrotesque_700Bold' },
    stockBadge: {
      backgroundColor: c.dangerTint,
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 3,
    },
    stockText: { fontSize: 11, color: c.danger, fontFamily: 'BricolageGrotesque_700Bold' },
    buttonRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
    cartButton: {
      flex: 1,
      backgroundColor: c.primary,
      borderRadius: 12,
      minHeight: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderBottomWidth: 3,
      borderBottomColor: c.primaryDeep,
      elevation: 3,
    },
    cartText: { fontSize: 14, color: '#ffffff', fontFamily: 'BricolageGrotesque_700Bold' },
    orderButton: {
      flex: 1,
      backgroundColor: c.crimson,
      borderRadius: 12,
      minHeight: 42,
      alignItems: 'center',
      justifyContent: 'center',
      // v4 depth: crimsonDeep bottom edge + shadow (disabled stays flat).
      borderBottomWidth: 3,
      borderBottomColor: c.crimsonDeep,
      shadowColor: '#000',
      shadowOpacity: 0.2,
      shadowRadius: 5,
      shadowOffset: { width: 0, height: 3 },
      elevation: 3,
    },
    orderButtonDisabled: { backgroundColor: c.surfaceAlt, borderBottomWidth: 0, shadowOpacity: 0, elevation: 0 },
    orderText: { fontSize: 14, color: c.primaryDeep, fontFamily: 'BricolageGrotesque_700Bold' },
    orderTextDisabled: { color: c.textMuted },
    shopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.card,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: c.sectionBorder,
      paddingHorizontal: 12,
      paddingVertical: 14,
      gap: 8,
    },
    shopName: { flex: 1, fontSize: 15, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
    shopCity: { fontSize: 12, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular' },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 48 },
    centerText: { fontSize: 15, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular' },
  });

export default function CustomerHomeSectionScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const s = makeStyles(c);
  const router = useRouter();
  const params = useLocalSearchParams<{ section?: string }>();
  const rawSection = Array.isArray(params.section) ? params.section[0] : params.section;
  const section = rawSection ?? '';
  const categoryParam = section.startsWith('category:') ? section.slice('category:'.length) : null;

  const [products, setProducts] = useState<Product[]>([]);
  const [managers, setManagers] = useState<ManagerOut[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [addedId, setAddedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [homeFeed, catalogue] = await Promise.all([
        getHomeFeed(),
        listAllProducts({ sort: 'newest' }),
      ]);
      setProducts(
        dedupeProducts([
          ...(catalogue.items ?? []),
          ...(homeFeed.featured ?? []),
          ...(homeFeed.value_picks ?? []),
        ]).filter((p) => !isExpiredProduct(p)),
      );
      setManagers(homeFeed.nearby_managers ?? []);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t(STR.couldNotLoad));
    } finally {
      setLoaded(true);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  // The section's full item set — the same definitions Home uses,
  // without the rail caps, so "See all" shows everything.
  let items: Product[] = [];
  let title = t(STR.section);
  if (section === 'fresh-today') {
    title = t(STR.freshToday);
    items = orderFreshToday(products.filter(isMadeToday));
  } else if (section === 'value-picks') {
    title = t(STR.valuePicks);
    items = dedupeProducts(products.filter((p) => (p.discount_pct ?? 0) > 0));
  } else if (section === 'discount-offers') {
    title = t(STR.discountOffers);
    items = products.filter(isLowerGrade);
  } else if (categoryParam && CATEGORY_ORDER.includes(categoryParam)) {
    title = t(STR[CATEGORY_LABELS[categoryParam]]);
    items = products.filter((p) => (p.category ?? '').trim().toLowerCase() === categoryParam);
  } else if (section === 'nearby-shops') {
    title = t(STR.nearbyShops);
  }

  const openProduct = (id: string | null | undefined) => {
    if (id) router.push(`/(customer)/marketplace/${encodeURIComponent(id)}` as never);
  };

  const openShop = (id: string | null | undefined) => {
    if (id) router.push(`/(customer)/shops/${encodeURIComponent(id)}` as never);
  };

  // Add to Cart: add one and STAY on this list (button shows Added).
  const handleAddToCart = async (product: Product) => {
    if (!product.id || addingId === product.id) return;
    setAddingId(product.id);
    try {
      await addToCart(product.id, 1);
      setAddedId(product.id);
      setTimeout(() => setAddedId(null), 2000);
    } catch (e) {
      if (e instanceof Error && /failed: 401\b/.test(e.message)) {
        void clearSession();
        router.replace('/(auth)/login');
      } else {
        setError(t(STR.couldNotAdd));
      }
    } finally {
      setAddingId(null);
    }
  };

  // Order Now: straight to checkout for that product.
  const handleOrder = (product: Product) => {
    if (!product.id) return;
    router.push(
      `/(customer)/checkout?direct=1&productId=${encodeURIComponent(product.id)}&quantity=1` as never,
    );
  };

  const gradeChip = (key: GradeKey) =>
    key === 'excellent'
      ? { bg: c.successTint, text: c.success }
      : key === 'good'
        ? { bg: c.amberTint, text: c.amberDark }
        : { bg: c.dangerTint, text: c.danger };

  // v4: item-count line under the title (shops for nearby-shops, else products).
  const listCount = section === 'nearby-shops' ? managers.length : items.length;
  const countWord = section === 'nearby-shops' ? 'shopsWord' : 'productsWord';

  return (
    <SafeAreaView style={s.safe}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.primary} />}
      >
        <View style={s.wide}>
          <View style={s.header}>
<BackButton light fallback="/(customer)/home" />
            <Text style={s.title} numberOfLines={1}>
              {title}
            </Text>
          </View>
          {loaded ? (
            <Text style={s.countText}>
              {listCount} {t(STR[countWord])}
            </Text>
          ) : null}

          {!loaded ? (
            <View style={s.center}>
              <ActivityIndicator size="large" color={c.primary} />
              <Text style={[s.centerText, { marginTop: 12 }]}>{t(STR.loading)}</Text>
            </View>
          ) : section === 'nearby-shops' ? (
            <View style={s.list}>
              {managers.length ? (
                managers.map((m, i) => (
                  <Pressable
                    key={String(m.id ?? i)}
                    style={s.shopRow}
                    onPress={() => openShop(m.id)}
                  >
                    <PictureImage uri={pickPhoto(m.shop_photo_url, m.photo_url, m.image_url, m.profile_photo_url)} kind="nearby" seed={m.id ?? m.center_name} index={i} label={m.center_name ?? undefined} style={{ width: 56, height: 56, borderRadius: 16 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={s.shopName} numberOfLines={1}>
                        {m.center_name ?? 'Shop'}
                      </Text>
                      {m.city ? <Text style={s.shopCity}>{m.city}</Text> : null}
                    </View>
                    <ShopBadge isVerified={m.is_verified} hasIot={m.has_iot_device} />
                    <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
                  </Pressable>
                ))
              ) : (
                <EmptyState title={t(STR.empty)} />
              )}
            </View>
          ) : items.length ? (
            <View style={s.list}>
              {items.map((p, i) => {
                const id = String(p.id ?? i);
                const price = p.final_price ?? p.price;
                const picture = productImageFor(p, i);
                const outOfStock = isOutOfStock(p);
                const expired = isExpiredProduct(p);
                const shopLine = [p.manager?.center_name, p.manager?.city]
                  .filter(Boolean)
                  .join(' • ');
                const freshness = freshnessKey(p);
                const chip = freshness ? gradeChip(freshness) : null;
                const unitLabel =
                  p.category === 'milk' ? '/litre' : p.unit ? `/${p.unit}` : null;
                const orderDisabled = outOfStock || expired;
                return (
                  <View key={id} style={s.card}>
                    <View style={s.row}>
                      <Pressable style={s.thumb} onPress={() => openProduct(p.id)}>
                        <AppImage source={picture} style={s.thumbImage} resizeMode="cover" />
                      </Pressable>
                      <Pressable style={s.info} onPress={() => openProduct(p.id)}>
                        <Text style={s.name} numberOfLines={2}>
                          {p.name ?? 'Product'}
                        </Text>
                        {shopLine ? (
                          <View style={s.managerRow}>
                            <Text style={s.manager} numberOfLines={1}>
                              {shopLine}
                            </Text>
                            <ShopBadge
                              isVerified={p.manager?.is_verified}
                              hasIot={p.manager?.has_iot_device}
                            />
                          </View>
                        ) : null}
                        <View style={s.priceRow}>
                          <Text style={s.price}>{formatRs(price)}</Text>
                          {unitLabel ? <Text style={s.unit}>{unitLabel}</Text> : null}
                        </View>
                        {p.category === 'milk' ? (
                          <AiMilkReading reading={p.ai_reading} variant="line" />
                        ) : null}
                        <View style={s.badgeRow}>
                          {freshness && chip ? (
                            <View style={[s.gradeBadge, { backgroundColor: chip.bg }]}>
                              <Text style={[s.gradeText, { color: chip.text }]}>
                                {t(STR[freshness])}
                              </Text>
                            </View>
                          ) : null}
                          {outOfStock ? (
                            <View style={s.stockBadge}>
                              <Text style={s.stockText}>{t(STR.outOfStock)}</Text>
                            </View>
                          ) : null}
                          {expired ? (
                            <View style={s.stockBadge}>
                              <Text style={s.stockText}>{t(STR.expired)}</Text>
                            </View>
                          ) : null}
                        </View>
                      </Pressable>
                    </View>
                    {orderDisabled ? (
                      <View style={s.buttonRow}>
                        <View style={[s.orderButton, s.orderButtonDisabled]}>
                          <Text style={[s.orderText, s.orderTextDisabled]}>
                            {expired ? t(STR.expired) : t(STR.outOfStock)}
                          </Text>
                        </View>
                      </View>
                    ) : (
                      <View style={s.buttonRow}>
                        <Pressable
                          onPress={() => void handleAddToCart(p)}
                          disabled={addingId === p.id}
                          style={({ pressed }) => [s.cartButton, pressed && { opacity: 0.7 }]}
                        >
                          <Text style={s.cartText}>
                            {addingId === p.id ? t(STR.adding) : addedId === p.id ? t(STR.added) : t(STR.addToCart)}
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() => handleOrder(p)}
                          style={({ pressed }) => [s.orderButton, pressed && { opacity: 0.7 }]}
                        >
                          <Text style={s.orderText}>{t(STR.orderNow)}</Text>
                        </Pressable>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          ) : (
            <View style={s.center}>
              <Text style={s.centerText}>{t(STR.empty)}</Text>
            </View>
          )}
        </View>
      </ScrollView>
      <ErrorPopup
        visible={!!error}
        message={error}
        onClose={() => setError(null)}
        onRetry={() => void load()}
      />
    </SafeAreaView>
  );
}
