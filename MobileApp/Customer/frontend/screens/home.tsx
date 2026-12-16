// Customer home screen — the landing tab after customer login/signup.
// Marham-style storefront: compact header, search, category chips,
// quick-action tiles, amber hero banner, auto-scrolling partner-shop
// banner carousel, then VARIED product sections — never one repeated
// card: Fresh today is a horizontal rail, Value picks a two-column
// tile grid, Discount offers a vertical row list, and the per-category
// sections rotate rail / list / grid. Nearby shops closes the page.
// No brand block, no profile data dump and no log out here — email/
// phone and log out live on the Profile tab.
//
// Loading is partial, not full-screen: profile and feed load
// independently, so the feed renders while the profile is still
// loading and the search bar and chips are usable immediately. Each
// section shows a lightweight skeleton until its own data arrives;
// only a failed feed with nothing to show renders the error card
// with Retry.
//
// Forest/amber theme throughout (original palette; the Google-colours
// retheme is dead). Data rules kept: full catalogue (listAllProducts —
// every page, so no product or partner shop is hidden by a page cap)
// + getHomeFeed in parallel, feed-only fallback, Fresh today = ALL
// same-day products with the rail previewing the first 8, "See all"
// opens section.tsx ON Home (never Categories), no product repeats
// across sections, stock never faked (available_qty / listed_l for
// milk, stock_qty otherwise, is_available === false = out of stock).
// Partner-shop banner cards are real managers only (feed
// nearby_managers + managers embedded on catalogue products); an
// offer pill appears only for a real discount_pct on that shop's
// products. Section order: hero → partner shops → Fresh today →
// Value picks → Discount offers → category sections → Nearby shops.
import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppImage } from '@shared/components/common/AppImage';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { shouldRefetch } from '@shared/utils/focusCache';
import { productImages } from '@customer/components/productImages';
import { SectionHeader } from '@customer/components/SectionHeader';
import { CompactHeader } from '@customer/components/CompactHeader';
import { HomeHeroCard } from '@customer/components/HomeHeroCard';
import { HomeProductCarousel } from '@customer/components/HomeProductCarousel';
import { ShopCarousel } from '@customer/components/ShopCarousel';
import { PartnerShopBanner, type PartnerShop } from '@customer/components/home/PartnerShopBanner';
import { HomeProductGrid, HomeProductList } from '@customer/components/home/HomeProductLayouts';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { clearSession } from '@shared/api/client';
import { getMyProfile } from '@customer/services/authService';
import { getHomeFeed } from '@customer/services/homeService';
import { listAllProducts } from '@customer/services/marketplaceService';
import { addToCart } from '@customer/services/cartService';
import type { CustomerProfile, HomeFeed, Product } from '@customer/types/customerModels';
import { isExpiredProduct } from '@customer/types/customerModels';

const STR = {
  welcomeBack: {
    en: 'fresh milk, AI-tested and ready for you today',
    ur: 'تازہ دودھ، AI سے جانچا ہوا، آج آپ کے لیے تیار ہے',
  },
  searchProducts: { en: 'Search for milk, yogurt, ghee and more...', ur: 'دودھ، دہی، گھی اور مزید تلاش کریں...' },
  salaam: { en: 'Assalam-o-Alaikum', ur: 'السلام علیکم' },
  welcomeMarket: { en: 'Welcome to ApnaDairy, your trusted dairy marketplace.', ur: 'ApnaDairy میں خوش آمدید، آپ کا قابل اعتماد ڈیری بازار۔' },
  featured: { en: 'Featured Products', ur: 'نمایاں مصنوعات' },
  viewAll: { en: 'View All', ur: 'سب دیکھیں' },
  freshToday: { en: 'Fresh today', ur: 'آج کی تازہ اشیاء' },
  valuePicks: { en: 'Value picks', ur: 'بہترین انتخاب' },
  discountOffers: { en: 'Discount offers', ur: 'رعایتی پیشکشیں' },
  nearbyShops: { en: 'Nearby shops', ur: 'قریبی دکانیں' },
  seeAll: { en: 'See all', ur: 'سب دیکھیں' },
  shopByCategory: { en: 'Shop by category', ur: 'زمرے کے مطابق خریدیں' },
  productsWord: { en: 'products', ur: 'مصنوعات' },
  shopsWord: { en: 'shops', ur: 'دکانیں' },
  catMilk: { en: 'Milk', ur: 'دودھ' },
  catGhee: { en: 'Desi Ghee', ur: 'دیسی گھی' },
  catCheese: { en: 'Cheese', ur: 'پنیر' },
  catButter: { en: 'Butter', ur: 'مکھن' },
  catYogurt: { en: 'Yogurt', ur: 'دہی' },
  catCream: { en: 'Cream', ur: 'کریم' },
  catGheeShort: { en: 'Ghee', ur: 'گھی' },
  catLassi: { en: 'Lassi', ur: 'لسی' },
  quickCategories: { en: 'Categories', ur: 'زمرے' },
  quickCart: { en: 'Cart', ur: 'ٹوکری' },
  quickSearch: { en: 'Search', ur: 'تلاش' },
  quickWishlist: { en: 'Wishlist', ur: 'پسندیدہ' },
  quickOrders: { en: 'My orders', ur: 'میرے آرڈرز' },
  couldNotAdd: { en: 'Could not add to cart. Please try again.', ur: 'ٹوکری میں شامل نہیں ہو سکا۔ دوبارہ کوشش کریں۔' },
};

// Chip label -> marketplace DB enum value (marketplace/index.tsx
// CATEGORIES). The catalogue has no meat category, so there is no Meat
// chip: routing to it would return an empty list.
const CHIP_TO_ENUM: Record<string, string> = {
  Milk: 'milk',
  'Desi Ghee': 'ghee',
  Cheese: 'cheese',
  Butter: 'butter',
  Yogurt: 'yogurt',
  Cream: 'cream',
  Ghee: 'ghee',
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

// Lower grade for the Discount offers section: the AI freshness score
// (0-100) decides when the milk has one (below 80), otherwise the
// expiry-band freshness_category B/C. Same fields as the carousel's
// freshness-word pill (HomeProductCarousel freshnessKey).
function isLowerGrade(product: Product): boolean {
  const score = product.ai_reading?.freshness_score;
  if (typeof score === 'number' && Number.isFinite(score)) return score < 80;
  const cat = (product.freshness_category ?? '').trim().toUpperCase();
  return cat === 'B' || cat === 'C';
}

// Fresh today order: milk first, desi ghee second, then the rest
// grouped by category in Cheese, Butter, Yogurt, Cream, Lassi order.
// Values are the marketplace DB enum values (see marketplace_service
// VALID_CATEGORIES); matching is case-insensitive. An unknown or
// missing category sorts last, keeping its server order.
const CATEGORY_ORDER = ['milk', 'ghee', 'cheese', 'butter', 'yogurt', 'cream', 'lassi'];

function categoryRank(product: Product): number {
  const rank = CATEGORY_ORDER.indexOf((product.category ?? '').trim().toLowerCase());
  return rank === -1 ? CATEGORY_ORDER.length : rank;
}

// "Today" is the product's made_on date == the device's local date.
// made_on is a YYYY-MM-DD date (no time), so compare date strings,
// not timestamps. This is NOT ai_reading.tested_at: that stamps when
// the milk was AI-tested and only feeds the hero badge count.
function isMadeToday(product: Product): boolean {
  const madeOn = (product.made_on ?? '').slice(0, 10);
  if (!madeOn) return false;
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
  return madeOn === today;
}

// Keep the first occurrence of each product id, in order. Products
// without an id cannot be matched, so they are always kept.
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

// Fresh today order: stable sort by category rank. The index tiebreak
// keeps the server order inside each category.
function orderFreshToday(products: Product[]): Product[] {
  return products
    .map((p, index) => ({ p, index }))
    .sort((a, b) => categoryRank(a.p) - categoryRank(b.p) || a.index - b.index)
    .map(({ p }) => p);
}


// The Fresh today rail is a preview: the first few same-day products,
// milk first. The FULL same-day list lives behind its "See all"
// (section.tsx ?section=fresh-today). The cap also leaves products
// for the per-category sections below, under the one-product-one-
// section rule — without it, on a day when everything was made
// today the category sections would be empty.
const FRESH_RAIL_LIMIT = 8;

type Palette = ReturnType<typeof useTheme>['colors'];
const makeStyles = (c: Palette) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.background },
    // Compact: no big reserved blank band for the floating chatbot
    // button — it floats over content above the tab bar.
    scroll: { paddingBottom: 20 },
    // Wide (web) screens: centre the Home content in a capped column so
    // cards do not stretch full-width. On a phone the cap never binds
    // (width 100%), so the phone layout is unchanged.
    wide: { width: '100%', maxWidth: 1120, alignSelf: 'center' },
    headerSkeleton: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 4,
      gap: 12,
    },
    skeletonMark: { width: 44, height: 44, borderRadius: 12, backgroundColor: c.successTint },
    skeletonLine: { flex: 1, height: 20, borderRadius: 10, backgroundColor: c.amberTint },
    skeletonBlock: { borderRadius: 20, backgroundColor: c.amberTint, marginHorizontal: 20 },
    heroSkeleton: { height: 148, marginTop: 16 },
    cardsSkeleton: { height: 220, marginTop: 16 },
    searchWrap: { paddingHorizontal: 16, marginTop: 12 },
    greetingWrap: { paddingHorizontal: 16, marginTop: 14 },
    salaam: { paddingRight: 56, fontSize: 24, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
    greetingSub: { marginTop: 2, fontSize: 13, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular' },
    dots: { flexDirection: 'row', gap: 4, position: 'absolute', right: 16, top: 6 },
    dot: { width: 7, height: 7, borderRadius: 4 },
    circlesRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 24, marginTop: 18 },
    circleWrap: { alignItems: 'center', gap: 6, width: 72 },
    circle: { width: 66, height: 66, borderRadius: 33, backgroundColor: c.amberTint, borderWidth: 1, borderColor: c.sectionBorder, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
    circleImg: { width: '100%', height: '100%' },
    circleLabel: { width: 72, textAlign: 'center', fontSize: 13, color: c.text, fontFamily: 'BricolageGrotesque_600SemiBold' },
    searchBar: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.input,
      borderRadius: 999,
      borderWidth: 1.5,
      // Forest search outline + forest icon.
      borderColor: c.primary,
      minHeight: 48,
      paddingHorizontal: 18,
      gap: 10,
    },
    searchText: { flex: 1, minWidth: 0, fontSize: 15, color: c.textMuted },
    // Forest/amber: every Home section is a tinted card with a thick
    // top border in its own identity (overrides below / inline per
    // category) — no two neighbouring sections look alike.
    section: {
      marginTop: 16,
      marginHorizontal: 16,
      borderWidth: 1,
      borderColor: c.border,
      borderTopWidth: 5,
      borderRadius: 20,
      backgroundColor: c.surface,
      paddingBottom: 12,
      overflow: 'hidden',
    },
    sectionFresh: { backgroundColor: c.successTint, borderTopColor: c.primary },
    sectionValue: { backgroundColor: c.amberTint, borderTopColor: c.accent },
    sectionDiscount: { backgroundColor: c.crimsonTint, borderTopColor: c.crimsonDeep },
    sectionShops: { backgroundColor: c.band, borderTopColor: c.primaryDeep },
    // The in-depth category sections sit together in one tinted
    // band so Home reads as Fresh → Value → Discount → categories.
    categoryBand: {
      backgroundColor: c.band,
      borderRadius: 24,
      marginHorizontal: 16,
      marginTop: 16,
      paddingBottom: 16,
      borderWidth: 1,
      borderColor: c.border,
    },
    categoryBandTitle: {
      fontSize: 13,
      color: c.greenText,
      fontFamily: 'BricolageGrotesque_700Bold',
      paddingHorizontal: 20,
      marginTop: 16,
      textTransform: 'uppercase',
      letterSpacing: 1,
    },
    quickRow: {
      flexDirection: 'row',
      paddingHorizontal: 20,
      marginTop: 12,
      gap: 10,
    },
    quickTile: {
      flex: 1,
      alignItems: 'center',
      gap: 6,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 16,
      paddingVertical: 12,
    },
    quickIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
    },
    quickLabel: {
      fontSize: 11,
      color: c.text,
      fontFamily: 'BricolageGrotesque_600SemiBold',
      textAlign: 'center',
    },
  });

export default function CustomerHomeScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const s = makeStyles(c);
  const router = useRouter();
  const [me, setMe] = useState<CustomerProfile | null>(null);
  const [feed, setFeed] = useState<HomeFeed | null>(null);
  const [catalogue, setCatalogue] = useState<Product[] | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [feedLoaded, setFeedLoaded] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);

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

    // Full catalogue for the Home sections (listAllProducts: every
    // page, newest first — a page cap would hide products and partner
    // shops). A failure here must not break Home: the feed-only
    // sections below still render.
    const catalogueP = listAllProducts({ sort: 'newest' })
      .then((res) => {
        setCatalogue(res.items ?? []);
      })
      .catch(() => {
        // Keep the previous catalogue (or null -> feed-only Home).
      });

    await Promise.allSettled([profileP, feedP, catalogueP]);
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

  // One product id appears in at most one Home section. The pool is
  // the full catalogue plus the feed's featured / value picks (the
  // feed can carry a product the catalogue page missed). Fresh today
  // wins: every same-day product, milk first — the rail previews the
  // first few and "See all" lists them all. Value picks are the
  // discounted products (feed picks plus any discounted catalogue
  // product); Discount offers then takes the lower-grade products
  // from what is left. Category sections take the remainder, grouped
  // by category in CATEGORY_ORDER, so every category with products
  // gets its own left-to-right rail on Home.
  const pool = dedupeProducts([
    ...(catalogue ?? []),
    ...(feed?.featured ?? []),
    ...(feed?.value_picks ?? []),
  ]).filter((p) => !isExpiredProduct(p));
  const featured = dedupeProducts([...(feed?.featured ?? []), ...pool]).filter((p) => !isExpiredProduct(p)).slice(0, 4);
  const featuredIds = new Set(featured.map((p) => p.id).filter(Boolean));
  const freshAll = orderFreshToday(pool.filter((p) => isMadeToday(p) && (!p.id || !featuredIds.has(p.id))));
  const freshRail = freshAll.slice(0, FRESH_RAIL_LIMIT);
  const freshRailIds = new Set(freshRail.map((p) => p.id).filter(Boolean));
  const valuePicks = dedupeProducts([
    ...(feed?.value_picks ?? []),
    ...pool.filter((p) => (p.discount_pct ?? 0) > 0),
  ]).filter((p) => !p.id || (!freshRailIds.has(p.id) && !featuredIds.has(p.id)));
  const valueIds = new Set(valuePicks.map((p) => p.id).filter(Boolean));
  const discountOffers = dedupeProducts(pool).filter(
    (p) => isLowerGrade(p) && (!p.id || (!freshRailIds.has(p.id) && !valueIds.has(p.id) && !featuredIds.has(p.id))),
  );
  const nearbyManagers = feed?.nearby_managers ?? [];
  const testedToday = countTestedToday(pool);

  // Partner-shop banner data: REAL managers only — the feed's nearby
  // managers plus every manager embedded on a catalogue product,
  // merged by id (catalogue copy wins: it carries shop_type/badges).
  // maxDiscountPct / productCount come from that shop's real catalogue
  // products; shops with a real discount lead the carousel.
  const partnerShops: PartnerShop[] = (() => {
    const byId = new Map<string, PartnerShop>();
    for (const m of nearbyManagers) {
      if (m?.id) byId.set(m.id, { manager: m, maxDiscountPct: 0, productCount: 0 });
    }
    for (const product of pool) {
      const m = product.manager;
      if (!m?.id) continue;
      const entry = byId.get(m.id) ?? { manager: m, maxDiscountPct: 0, productCount: 0 };
      entry.manager = { ...entry.manager, ...m };
      entry.productCount += 1;
      if (!entry.imageUrl && product.image_url) entry.imageUrl = product.image_url;
      entry.maxDiscountPct = Math.max(entry.maxDiscountPct, product.discount_pct ?? 0);
      byId.set(m.id, entry);
    }
    return [...byId.values()].sort(
      (a, b) => b.maxDiscountPct - a.maxDiscountPct || b.productCount - a.productCount,
    );
  })();

  const openProduct = (id: string | null | undefined) => {
    if (id) router.push(`/(customer)/marketplace/${encodeURIComponent(id)}` as never);
  };

  const openShop = (id: string | null | undefined) => {
    if (id) router.push(`/(customer)/shops/${encodeURIComponent(id)}` as never);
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

  // A section's "See all" opens that section's own list inside the
  // Home tab — never the Categories tab.
  const openSection = (section: string) => {
    router.push(`/(customer)/section?section=${encodeURIComponent(section)}` as never);
  };

  // Add to Cart: add one and STAY on Home (button shows Added).
  // Never navigates to checkout/order. Failure = simple popup + rethrow
  // so the button does not show Added.
  const handleAddToCart = useCallback(async (product: Product) => {
    if (!product.id) throw new Error('missing product');
    try {
      await addToCart(product.id, 1);
    } catch (e) {
      if (isUnauthorized(e)) {
        void clearSession();
        router.replace('/(auth)/login');
      } else {
        setCartError(t(STR.couldNotAdd));
      }
      throw e;
    }
  }, [router, t]);

  // Order Now goes straight to checkout for that product — the
  // checkout screen reads the direct/productId/quantity params.
  const handleOrder = useCallback(
    (product: Product) => {
      if (!product.id) return;
      router.push(
        `/(customer)/checkout?direct=1&productId=${encodeURIComponent(product.id)}&quantity=1` as never,
      );
    },
    [router],
  );

  const firstName = displayName ? displayName.split(' ')[0] : '';

  // v4: section subtitles are item counts ("8 fresh products"), built
  // from the bundled EN/UR words above — no new data, just depth.
  const countText = (n: number, word: keyof typeof STR) => `${n} ${t(STR[word])}`;

  return (
    <SafeAreaView style={s.safe}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.primary} />}
      >
        <View style={s.wide}>
        {profileLoaded ? (
          <CompactHeader name={displayName} isVerified={isVerified} city={nearbyManagers[0]?.city ?? 'Islamabad'} onLocation={() => router.push('/(customer)/profile/addresses' as never)} onBell={() => router.push('/(customer)/profile/notifications' as never)} />
        ) : (
          <View style={s.headerSkeleton}>
            <View style={s.skeletonMark} />
            <View style={s.skeletonLine} />
          </View>
        )}

        <View style={s.greetingWrap}>
          <Text style={s.salaam} numberOfLines={1}>{t(STR.salaam)}{firstName ? `, ${firstName}` : ''}</Text>
          <Text style={s.greetingSub}>{t(STR.welcomeMarket)}</Text>
          <View style={s.dots}>{[c.gBlue, c.gRed, c.gYellow, c.gGreen].map((d) => <View key={d} style={[s.dot, { backgroundColor: d }]} />)}</View>
        </View>

        <View style={s.searchWrap}>
          <Pressable style={s.searchBar} onPress={() => router.push('/(customer)/search')}>
            <Ionicons name="search-outline" size={20} color={c.primary} />
            <Text style={s.searchText} numberOfLines={1}>{t(STR.searchProducts)}</Text>
            <Ionicons name="options-outline" size={20} color={c.secondary} />
          </Pressable>
        </View>

        <HomeHeroCard testedToday={testedToday} onShopPress={() => openSection('fresh-today')} />

        <View style={s.circlesRow}>
          {([
            { label: 'Milk', str: 'catMilk', img: productImages.milk },
            { label: 'Yogurt', str: 'catYogurt', img: productImages.yogurt },
            { label: 'Cream', str: 'catCream', img: productImages.cream },
            { label: 'Ghee', str: 'catGheeShort', img: productImages.ghee },
          ] as const).map((cat) => (
            <Pressable key={cat.label} style={({ pressed }) => [s.circleWrap, pressed && { opacity: 0.7 }]} onPress={() => openCategory(cat.label)}>
              <View style={s.circle}><AppImage source={cat.img} style={s.circleImg} resizeMode="cover" accessibilityLabel={cat.label} /></View>
              <Text style={s.circleLabel} numberOfLines={1}>{t(STR[cat.str])}</Text>
            </Pressable>
          ))}
        </View>

        {!feedLoaded ? (
          <>
            <View style={[s.skeletonBlock, s.heroSkeleton]} />
            <View style={[s.skeletonBlock, s.cardsSkeleton]} />
          </>
        ) : (
          <>
            <PartnerShopBanner shops={partnerShops} onPress={(m) => openShop(m.id)} />

            {featured.length ? (
              <View style={[s.section, s.sectionValue]}>
                <SectionHeader title={t(STR.featured)} subtitle={countText(featured.length, 'productsWord')} actionLabel={t(STR.viewAll)} onAction={() => router.push('/(customer)/marketplace')} />
                <HomeProductGrid products={featured} onPress={(p) => openProduct(p.id)} onOrder={handleOrder} onAddToCart={handleAddToCart} />
              </View>
            ) : null}

            {freshRail.length ? (
              <View style={[s.section, s.sectionFresh]}>
                <SectionHeader
                  title={t(STR.freshToday)}
                  subtitle={countText(freshAll.length, 'productsWord')}
                  actionLabel={t(STR.seeAll)}
                  onAction={() => openSection('fresh-today')}
                />
                <HomeProductCarousel
                  products={freshRail}
                  onPress={(p) => openProduct(p.id)}
                  onOrder={handleOrder} onAddToCart={handleAddToCart}
                />
              </View>
            ) : null}

            {valuePicks.length ? (
              <View style={[s.section, s.sectionValue]}>
                <SectionHeader
                  title={t(STR.valuePicks)}
                  subtitle={countText(valuePicks.length, 'productsWord')}
                  actionLabel={t(STR.seeAll)}
                  onAction={() => openSection('value-picks')}
                />
                <HomeProductGrid
                  products={valuePicks}
                  onPress={(p) => openProduct(p.id)}
                  onOrder={handleOrder} onAddToCart={handleAddToCart}
                />
              </View>
            ) : null}

            {discountOffers.length ? (
              <View style={[s.section, s.sectionDiscount]}>
                <SectionHeader
                  title={t(STR.discountOffers)}
                  subtitle={countText(discountOffers.length, 'productsWord')}
                  actionLabel={t(STR.seeAll)}
                  onAction={() => openSection('discount-offers')}
                />
                <HomeProductList
                  products={discountOffers}
                  onPress={(p) => openProduct(p.id)}
                  onOrder={handleOrder} onAddToCart={handleAddToCart}
                />
              </View>
            ) : null}

            {nearbyManagers.length ? (
              <View style={[s.section, s.sectionShops]}>
                <SectionHeader
                  title={t(STR.nearbyShops)}
                  subtitle={countText(nearbyManagers.length, 'shopsWord')}
                  actionLabel={t(STR.seeAll)}
                  onAction={() => openSection('nearby-shops')}
                />
                <ShopCarousel managers={nearbyManagers} onPress={(m) => openShop(m.id)} />
              </View>
            ) : null}
          </>
        )}

        <ErrorPopup
          visible={!!cartError}
          message={cartError}
          onClose={() => setCartError(null)}
        />
        <ErrorPopup
          visible={!!feedError && !feed}
          message={feedError}
          onClose={() => setFeedError(null)}
          onRetry={() => void load()}
        />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
