// Customer wishlist screen — saved products with quick add-to-cart.
// Route: app/customer/wishlist/index.tsx (linked from Profile menu;
// becomes a tab automatically if the tab worker adds it to _layout).
import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Image,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTheme } from '../../../src/theme/ThemeContext';
import { useLanguage } from '../../../src/i18n/LanguageContext';
import { shouldRefetch } from '../../../src/utils/focusCache';
import { Screen } from '../../../src/components/common/Screen';
import { Card } from '../../../src/components/common/Card';
import { AppButton } from '../../../src/components/common/AppButton';
import { WishlistHeart } from '../../../src/components/customer/WishlistHeart';
import { ErrorPopup } from '../../../src/components/common/ErrorPopup';
import {
  listWishlist,
  removeFromWishlist,
} from '../../../src/services/customer/marketplaceService';
import { clearSession } from '../../../src/api/client';
import { addToCart } from '../../../src/services/customer/cartService';
import { productImageFor } from '../../../src/components/customer/productImages';
import { ShopBadge } from '../../../src/components/common/ShopBadge';
import type { WishlistItem } from '../../../src/types/customerModels';

const STR = {
  wishlist: { en: 'Wishlist', ur: 'پسندیدہ اشیاء' },
  subtitle: { en: 'Your saved products', ur: 'آپ کی محفوظ کردہ مصنوعات' },
  product: { en: 'Product', ur: 'مصنوعات' },
  unavailableProduct: { en: 'Unavailable product', ur: 'دستیاب نہیں' },
  addToCart: { en: 'Add to Cart', ur: 'کارٹ میں شامل کریں' },
  remove: { en: 'Remove', ur: 'ہٹائیں' },
  noSaved: { en: 'No saved items yet', ur: 'ابھی کوئی محفوظ شدہ چیز نہیں' },
  tapHeart: {
    en: 'Tap the heart on any product to save it here.',
    ur: 'کسی مصنوع پر دل والا بٹن دبائیں تو وہ یہاں محفوظ ہو جائے گی۔',
  },
  browseMarketplace: { en: 'Browse Marketplace', ur: 'مارکیٹ دیکھیں' },
};

function productName(item: WishlistItem, fallback: string, unavailable: string): string {
  const p = item.product;
  if (p && typeof p.name === 'string') return p.name;
  // No embedded product (removed or unavailable): do not render a bare
  // "Product" row that looks purchasable.
  return p ? fallback : unavailable;
}

function productPrice(item: WishlistItem): string {
  const p = item.product;
  const raw = p ? (p.final_price ?? p.price) : null;
  const n = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(n) && n > 0 ? `Rs ${n.toFixed(0)}` : '';
}


// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

type Palette = ReturnType<typeof useTheme>['colors'];
const makeStyles = (c: Palette) =>
  StyleSheet.create({
    list: { paddingBottom: 24, gap: 12 },
    card: {
      marginBottom: 4, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8,
      shadowOffset: { width: 0, height: 2 }, elevation: 2,
    },
    row: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
    thumb: {
      width: 56, height: 56, borderRadius: 16, backgroundColor: c.surfaceAlt,
      alignItems: 'center', justifyContent: 'center', marginRight: 12, overflow: 'hidden',
    },
    thumbImage: { width: '100%', height: '100%' },
    info: { flex: 1, marginRight: 8 },
    name: {
      fontSize: 16,
      color: c.text,
      fontFamily: 'BricolageGrotesque_700Bold' },
    shopRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
    shop: { flexShrink: 1, fontSize: 12, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular' },
    price: { fontSize: 16, color: c.primary, marginTop: 4, fontFamily: 'BricolageGrotesque_700Bold' },
    actions: { flexDirection: 'row', alignItems: 'center', marginTop: 12, gap: 12 },
    removeHit: { padding: 8 },
    removeText: { fontSize: 14, color: c.danger, fontWeight: '600' },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingTop: 60 },
    emptyTitle: { fontSize: 18, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
    emptyBody: { fontSize: 14, color: c.textMuted, textAlign: 'center', marginBottom: 8 },
    errorText: { fontSize: 14, color: c.danger, textAlign: 'center', marginBottom: 8 },
    errorWrap: { paddingHorizontal: 20, paddingTop: 12 },
  });

export default function WishlistScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const styles = makeStyles(c);
  const router = useRouter();
  // Forward-referenced routes (built by parallel workers); typed as never
  // until expo-router regenerates route types.
  const go = (path: string) => router.push(path as never);
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      setItems((await listWishlist()) ?? []);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(e instanceof Error ? e.message : 'Failed to load wishlist.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (shouldRefetch('wishlist')) load(); // 30s cache: skip refetch spam
    }, [load]),
  );

  async function handleRemove(productId: string) {
    setItems((prev) => prev.filter((i) => i.product_id !== productId));
    try {
      await removeFromWishlist(productId);
    } catch {
      load(); // restore on failure
    }
  }

  async function handleAddToCart(productId: string) {
    setAddingId(productId);
    try {
      await addToCart(productId, 1);
      go('/(customer)/cart');
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(e instanceof Error ? e.message : 'Could not add to cart.');
    } finally {
      setAddingId(null);
    }
  }

  function renderItem({ item }: { item: WishlistItem }) {
    const unavailable = !item.product || item.product.is_available === false;
    const p = item.product;
    return (
      <Card style={styles.card}>
        <View style={styles.row}>
          {p ? (
            <View style={styles.thumb}>
              <Image source={productImageFor(p)} style={styles.thumbImage} resizeMode="cover" />
            </View>
          ) : null}
          <Pressable
            style={styles.info}
            onPress={() => go(`/(customer)/marketplace/${item.product_id}`)}
          >
            <Text style={styles.name} numberOfLines={2}>
              {productName(item, t(STR.product), t(STR.unavailableProduct))}
            </Text>
            {p?.manager?.center_name ? (
              <View style={styles.shopRow}>
                <Text style={styles.shop} numberOfLines={1}>{p.manager.center_name}</Text>
                <ShopBadge isVerified={p.manager?.is_verified} hasIot={p.manager?.has_iot_device} />
              </View>
            ) : null}
            {productPrice(item) ? <Text style={styles.price}>{productPrice(item)}</Text> : null}
          </Pressable>
          <WishlistHeart
            productId={item.product_id}
            initialWishlisted
            onToggle={(w) => {
              if (!w) setItems((prev) => prev.filter((i) => i.product_id !== item.product_id));
              // WishlistHeart rolls back to wishlisted on a failed removal
              // and reports it as true: reload so the row comes back.
              else load();
            }}
          />
        </View>
        <View style={styles.actions}>
          <AppButton
            label={t(STR.addToCart)}
            onPress={() => handleAddToCart(item.product_id)}
            loading={addingId === item.product_id}
            disabled={unavailable}
          />
          <Pressable onPress={() => handleRemove(item.product_id)} style={styles.removeHit}>
            <Text style={styles.removeText}>{t(STR.remove)}</Text>
          </Pressable>
        </View>
      </Card>
    );
  }

  return (
    <Screen title={t(STR.wishlist)} subtitle={t(STR.subtitle)} backgroundColor={c.background}>
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={c.primary} />
        </View>
      ) : (
        <>
          <FlatList
          data={items}
          keyExtractor={(i) => i.product_id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => { shouldRefetch('wishlist', true); load(true); }} colors={[c.primary]} />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.emptyTitle}>{t(STR.noSaved)}</Text>
              <Text style={styles.emptyBody}>
                {t(STR.tapHeart)}
              </Text>
              <AppButton
                label={t(STR.browseMarketplace)}
                onPress={() => go('/(customer)/marketplace')}
                variant="outline"
              />
            </View>
          }
          />
        </>
      )}
      <ErrorPopup
        visible={!!error}
        message={error}
        onClose={() => setError(null)}
        onRetry={() => load()}
      />
    </Screen>
  );
}
