// app/customer/marketplace/[id].tsx
// Product detail: category picture, price, AI price, freshness badge,
// quantity stepper, Add to Cart, wishlist toggle. Milk products also
// show the full sale-time AI milk test result (grade, freshness score,
// AI price per litre, temperature / pH / EC / TDS, tested time); a milk
// product with no accepted test yet says so plainly. Byproducts show
// no AI test section.
// Data: GET /marketplace/products/{id}, POST /cart/items,
// POST/DELETE /marketplace/wishlist/.
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { getProduct, listWishlist, addToWishlist, removeFromWishlist } from '../../../src/services/customer/marketplaceService';
import { addToCart } from '../../../src/services/customer/cartService';
import { clearSession } from '../../../src/api/client';
import type { Product } from '../../../src/types/customerModels';
import { isExpiredProduct } from '../../../src/types/customerModels';
import { AppButton } from '../../../src/components/common/AppButton';
import { colors } from '../../../src/theme/colors';
import { ErrorPopup } from '../../../src/components/common/ErrorPopup';
import { font } from '../../../src/theme/theme';
import { CategoryIcon } from '../../../src/components/marketplace/CategoryIcon';
import { AiMilkReading } from '../../../src/components/customer/AiMilkReading';
import { ShopBadge } from '../../../src/components/common/ShopBadge';
import { pictureForCategory } from '../../../src/components/marketplace/categoryPictures';

const F = font.family;

function formatRs(value: number | null | undefined): string {
  if (value == null) return '—';
  return `Rs ${Number(value).toLocaleString('en-PK')}`;
}

// Freshness badge color: green = fresh, amber = use soon, red-ish = low.
// An expired product (expiry date before today) shows "Expired", never
// a negative "days remaining" label.
function freshnessStyle(days: number | null | undefined): { bg: string; label: string } {
  if (days == null) return { bg: colors.sage, label: 'Unknown' };
  if (days < 0) return { bg: colors.danger, label: 'Expired' };
  if (days >= 7) return { bg: colors.forest, label: `Fresh (${days} days)` };
  if (days >= 2) return { bg: colors.amber, label: `${days} days remaining` };
  return { bg: colors.danger, label: `${days} days remaining` };
}

// Availability for the detail screen: milk availability comes from
// listed_l, exposed by the API as available_qty (stock_qty is NULL for
// milk rows by constraint). A milk product with 0 available stays
// visible with an out-of-stock state and cannot be added to the cart.
function isOutOfStock(product: Product): boolean {
  if (product.is_available === false) return true;
  const qty = product.available_qty ?? (product.category === 'milk' ? product.listed_l : product.stock_qty);
  if (qty == null) return false;
  return Number(qty) <= 0;
}

function availabilityText(product: Product): string {
  if (isExpiredProduct(product)) return 'Expired';
  if (product.is_available === false) return 'Currently unavailable';
  if (product.category === 'milk') {
    const qty = product.available_qty ?? product.listed_l;
    if (qty != null) {
      return Number(qty) <= 0 ? 'Out of stock' : `Available: ${qty} ${product.unit ?? ''}`.trim();
    }
  }
  return `Available: ${product.stock_qty ?? '—'} ${product.unit ?? ''}`;
}

// Category badge color: A = fresh, B = mid-life, C = near expiry.
// The label is a freshness category, never an AI grade claim.
function categoryBadgeBg(category: string | null | undefined): string {
  if (category === 'A') return colors.forest;
  if (category === 'B') return colors.amber;
  if (category === 'C') return colors.danger;
  return colors.sage;
}

function Stepper({ qty, onChange, disabled }: { qty: number; onChange: (q: number) => void; disabled?: boolean }): React.JSX.Element {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <TouchableOpacity
        onPress={() => onChange(Math.max(1, qty - 1))}
        disabled={disabled}
        accessibilityLabel="Decrease quantity"
        style={{
          width: 48, height: 48, borderRadius: 24, backgroundColor: colors.ivory,
          alignItems: 'center', justifyContent: 'center',
        }}
      >
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 22, color: colors.forest }}>−</Text>
      </TouchableOpacity>
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 20, color: colors.ink, marginHorizontal: 18, minWidth: 32, textAlign: 'center' }}>
        {qty}
      </Text>
      <TouchableOpacity
        onPress={() => onChange(Math.min(99, qty + 1))}
        disabled={disabled}
        accessibilityLabel="Increase quantity"
        style={{
          width: 48, height: 48, borderRadius: 24, backgroundColor: colors.forest,
          alignItems: 'center', justifyContent: 'center',
        }}
      >
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 22, color: colors.cream }}>+</Text>
      </TouchableOpacity>
    </View>
  );
}


// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

export default function ProductDetailScreen(): React.JSX.Element {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [wishlisted, setWishlisted] = useState(false);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        setError(null);
        const p = await getProduct(id);
        setProduct(p);
        try {
          const wl = await listWishlist();
          setWishlisted(wl.some((w) => w.product_id === p.id));
        } catch {
          // wishlist is optional; ignore
        }
      } catch (e) {
        if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
        setError(e instanceof Error ? e.message : 'The product could not be loaded.');
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  const toggleWishlist = useCallback(async () => {
    if (!product?.id) return;
    const was = wishlisted;
    setWishlisted(!was);
    try {
      if (was) await removeFromWishlist(product.id);
      else await addToWishlist(product.id);
    } catch {
      setWishlisted(was); // revert on failure
    }
  }, [product, wishlisted]);

  const handleAddToCart = useCallback(async () => {
    if (!product?.id || isExpiredProduct(product)) return;
    setAdding(true);
    setAdded(false);
    try {
      await addToCart(product.id, qty);
      setAdded(true);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(e instanceof Error ? e.message : 'The item could not be added to the cart.');
    } finally {
      setAdding(false);
    }
  }, [product, qty]);

  const goToCart = useCallback(() => {
    router.push('/(customer)/cart');
  }, []);

  // Order Now: direct checkout for this product + quantity. The cart is
  // never touched — the checkout screen opens in direct mode.
  const handleOrderNow = useCallback(() => {
    if (!product?.id || isExpiredProduct(product)) return;
    router.push({
      pathname: '/(customer)/checkout' as never,
      params: { direct: '1', productId: product.id, quantity: String(qty) },
    });
  }, [product, qty]);

  if (loading || !product) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center' }}>
        {error ? (
          <ErrorPopup
            visible
            message={error}
            onClose={() => router.back()}
            onRetry={() => router.back()}
            actionLabel="Go back"
            dismissable={false}
          />
        ) : (
          <ActivityIndicator size="large" color={colors.forest} />
        )}
      </View>
    );
  }

  const price = product.final_price ?? product.price;
  const fresh = freshnessStyle(product.freshness_days);
  const picture = product.category ? pictureForCategory(product.category) : null;
  const outOfStock = isOutOfStock(product);
  // Expired products cannot be added or ordered from this screen; the
  // checkout gate rejects them server-side as well.
  const expired = isExpiredProduct(product);
  const buyDisabled = outOfStock || expired;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.cream }} contentContainerStyle={{ paddingBottom: 32 }}>
      {/* Category picture (CategoryIcon fallback) + back + wishlist */}
      <View style={{ height: 280, backgroundColor: colors.ivory, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        {picture ? (
          <Image source={{ uri: picture }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
        ) : (
          <CategoryIcon category={product.category} name={product.name} size={96} color={colors.forest} />
        )}
        <TouchableOpacity
          onPress={() => router.back()}
          accessibilityLabel="Back"
          style={{
            position: 'absolute', top: 52, left: 16,
            width: 44, height: 44, borderRadius: 22, backgroundColor: colors.cream,
            alignItems: 'center', justifyContent: 'center',
          }}
        >
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 20, color: colors.ink }}>‹</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={toggleWishlist}
          accessibilityLabel="Wishlist"
          style={{
            position: 'absolute', top: 52, right: 16,
            width: 44, height: 44, borderRadius: 22, backgroundColor: colors.cream,
            alignItems: 'center', justifyContent: 'center',
          }}
        >
          <View
            style={{
              width: 18, height: 18, borderRadius: 9,
              backgroundColor: wishlisted ? colors.amber : 'transparent',
              borderWidth: 2, borderColor: wishlisted ? colors.amber : colors.sage,
            }}
          />
        </TouchableOpacity>
      </View>

      <View style={{ padding: 20 }}>
        {/* Freshness + category badges (category is a freshness band, not an AI grade) */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, marginBottom: 10 }}>
          <View style={{ backgroundColor: fresh.bg, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 }}>
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 12, color: fresh.bg === colors.amber ? colors.ink : colors.cream }}>
              {fresh.label}
            </Text>
          </View>
          {product.freshness_category ? (
            <View style={{ backgroundColor: categoryBadgeBg(product.freshness_category), borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 }}>
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 12, color: colors.cream }}>
                Category {product.freshness_category}
              </Text>
            </View>
          ) : null}
        </View>

        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 24, color: colors.ink }}>
          {product.name ?? 'Product'}
        </Text>
        {product.manager?.center_name ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
            <TouchableOpacity
              onPress={() => {
                if (product.manager?.id) router.push(`/(customer)/shops/${encodeURIComponent(product.manager.id)}`);
              }}
              hitSlop={6}
              style={{ flexShrink: 1 }}
            >
              <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: colors.forest }} numberOfLines={1}>
                {product.manager.center_name}
                {product.manager?.city ? ` • ${product.manager.city}` : ''}
                {product.milk_type ? ` • ${product.milk_type}` : ''}
              </Text>
            </TouchableOpacity>
            <ShopBadge isVerified={product.manager?.is_verified} hasIot={product.manager?.has_iot_device} />
          </View>
        ) : (
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: colors.sage, marginTop: 4 }}>
            {product.milk_type ?? ''}
          </Text>
        )}

        {/* Price */}
        <View style={{ flexDirection: 'row', alignItems: 'baseline', marginTop: 12 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 28, color: colors.forest }}>
            {formatRs(price)}
          </Text>
          {product.unit ? (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 15, color: colors.sage }}> / {product.unit}</Text>
          ) : null}
          {(product.discount_pct ?? 0) > 0 ? (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: colors.sage, marginLeft: 10, textDecorationLine: 'line-through' }}>
              {formatRs(product.price)}
            </Text>
          ) : null}
        </View>

        {/* AI price, shown alongside the selling price when present. */}
        {product.ai_price != null ? (
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: colors.sage, marginTop: 6 }}>
            AI price: {formatRs(product.ai_price)}
          </Text>
        ) : null}

        {/* Sale-time AI milk test result, milk only. The Category A/B/C
            badge above is a shelf-life band from expiry dates, not this
            test; byproducts are never IoT-tested and show no section. */}
        {product.category === 'milk' ? (
          <AiMilkReading reading={product.ai_reading} variant="card" />
        ) : null}

        {/* Description */}
        {product.description ? (
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: colors.ink, marginTop: 14, lineHeight: 22 }}>
            {product.description}
          </Text>
        ) : null}

        {/* Stock: milk availability comes from listed_l (available_qty). */}
        <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: outOfStock ? colors.danger : colors.sage, marginTop: 10 }}>
          {availabilityText(product)}
        </Text>

        {/* Quantity + Add to cart */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 20 }}>
          <Stepper qty={qty} onChange={setQty} disabled={buyDisabled} />
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 18, color: colors.ink }}>
            {formatRs((price ?? 0) * qty)}
          </Text>
        </View>

        <View style={{ marginTop: 16, flexDirection: 'row', columnGap: 12 }}>
          <View style={{ flex: 1 }}>
            <AppButton
              label={expired ? 'Expired' : outOfStock ? 'Out of stock' : added ? 'Added to cart' : 'Add to cart'}
              onPress={handleAddToCart}
              loading={adding}
              disabled={buyDisabled}
            />
          </View>
          <View style={{ flex: 1 }}>
            <AppButton
              label="Order Now"
              variant="outline"
              onPress={handleOrderNow}
              disabled={buyDisabled}
            />
          </View>
        </View>
        {added ? (
          <TouchableOpacity onPress={goToCart} style={{ marginTop: 12, alignItems: 'center', minHeight: 44, justifyContent: 'center' }}>
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: colors.forest }}>
              View cart →
            </Text>
          </TouchableOpacity>
        ) : null}

      </View>
      <ErrorPopup
        visible={!!error}
        message={error}
        onClose={() => setError(null)}
      />
    </ScrollView>
  );
}

