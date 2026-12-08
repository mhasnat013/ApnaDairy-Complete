// app/customer/marketplace/[id].tsx
// Product detail: distinct product photo, price per litre, AI-tested
// line + freshness word, verified + IoT badges, quantity stepper and
// a single Order button (direct checkout — no add to cart). Milk
// products also show the full sale-time AI milk test result (grade,
// freshness score, AI price per litre, temperature / pH / EC / TDS,
// tested time); a milk product with no accepted test yet says so
// plainly. Byproducts show no AI test section.
// Data: GET /marketplace/products/{id},
// POST/DELETE /marketplace/wishlist/.
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useTheme } from '../../../src/theme/ThemeContext';
import { useLanguage } from '../../../src/i18n/LanguageContext';
import { getProduct, listWishlist, addToWishlist, removeFromWishlist } from '../../../src/services/customer/marketplaceService';
import { clearSession } from '../../../src/api/client';
import type { Product } from '../../../src/types/customerModels';
import { isExpiredProduct } from '../../../src/types/customerModels';
import { AppButton } from '../../../src/components/common/AppButton';
import { ErrorPopup } from '../../../src/components/common/ErrorPopup';
import { font } from '../../../src/theme/theme';
import { AiMilkReading } from '../../../src/components/customer/AiMilkReading';
import { ShopBadge } from '../../../src/components/common/ShopBadge';
import { productImageFor } from '../../../src/components/customer/productImages';

const F = font.family;

const STR = {
  excellent: { en: 'Excellent', ur: 'بہترین' },
  good: { en: 'Good', ur: 'اچھا' },
  fair: { en: 'Fair', ur: 'مناسب' },
  fresh: { en: 'Fresh', ur: 'تازہ' },
  expired: { en: 'Expired', ur: 'میعاد ختم' },
  unknown: { en: 'Unknown', ur: 'نامعلوم' },
  daysRemaining: { en: 'days remaining', ur: 'دن باقی ہیں' },
  outOfStock: { en: 'Out of stock', ur: 'اسٹاک ختم' },
  unavailable: { en: 'Currently unavailable', ur: 'فی الحال دستیاب نہیں' },
  available: { en: 'Available', ur: 'دستیاب' },
  orderNow: { en: 'Order Now', ur: 'ابھی آرڈر کریں' },
  aiPrice: { en: 'AI price', ur: 'AI قیمت' },
  description: { en: 'Description', ur: 'تفصیل' },
  orderComment: { en: 'Order comment', ur: 'آرڈر پر تبصرہ' },
  orderCommentPlaceholder: { en: 'Anything the shop should know? (optional)', ur: 'دکان کو کچھ بتانا چاہتے ہیں؟ (اختیاری)' },
  product: { en: 'Product', ur: 'مصنوعات' },
};

function formatRs(value: number | null | undefined): string {
  if (value == null) return '—';
  return `Rs ${Number(value).toLocaleString('en-PK')}`;
}

// Freshness in words, never "Category A/B/C". The AI freshness score
// (0-100) decides when present; otherwise the expiry-band
// freshness_category maps A -> Excellent, B -> Good, C -> Fair.
type GradeKey = 'excellent' | 'good' | 'fair';
function freshnessKey(product: Product): GradeKey | null {
  const score = product.ai_reading?.freshness_score;
  if (typeof score === 'number' && Number.isFinite(score)) {
    if (score >= 90) return 'excellent';
    if (score >= 70) return 'good';
    return 'fair';
  }
  const cat = (product.freshness_category ?? '').trim().toUpperCase();
  if (cat === 'A') return 'excellent';
  if (cat === 'B') return 'good';
  if (cat === 'C') return 'fair';
  return null;
}

// Availability for the detail screen: milk availability comes from
// listed_l, exposed by the API as available_qty (stock_qty is NULL for
// milk rows by constraint). A milk product with 0 available stays
// visible with an out-of-stock state and cannot be ordered.
function isOutOfStock(product: Product): boolean {
  if (product.is_available === false) return true;
  const qty = product.available_qty ?? (product.category === 'milk' ? product.listed_l : product.stock_qty);
  if (qty == null) return false;
  return Number(qty) <= 0;
}

// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

function Stepper({ qty, onChange, disabled, c }: { qty: number; onChange: (q: number) => void; disabled?: boolean; c: ReturnType<typeof useTheme>['colors'] }): React.JSX.Element {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <TouchableOpacity
        onPress={() => onChange(Math.max(1, qty - 1))}
        disabled={disabled}
        accessibilityLabel="Decrease quantity"
        style={{
          width: 48, height: 48, borderRadius: 8, backgroundColor: c.accent,
          alignItems: 'center', justifyContent: 'center',
        }}
      >
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 22, color: c.primaryDeep }}>−</Text>
      </TouchableOpacity>
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 20, color: c.text, marginHorizontal: 18, minWidth: 32, textAlign: 'center' }}>
        {qty}
      </Text>
      <TouchableOpacity
        onPress={() => onChange(Math.min(99, qty + 1))}
        disabled={disabled}
        accessibilityLabel="Increase quantity"
        style={{
          width: 48, height: 48, borderRadius: 8, backgroundColor: c.crimson,
          alignItems: 'center', justifyContent: 'center',
        }}
      >
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 22, color: c.primaryDeep }}>+</Text>
        {/* ^ dark label on the amber (+) button (6.0:1); white on amber is 2.1:1. */}
      </TouchableOpacity>
    </View>
  );
}

export default function ProductDetailScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t, lang } = useLanguage();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [comment, setComment] = useState('');
  const [wishlisted, setWishlisted] = useState(false);

  // Freshness badge label: green = fresh, amber = use soon, red-ish = low.
  // An expired product (expiry date before today) shows "Expired", never
  // a negative "days remaining" label.
  const freshnessLabel = (days: number | null | undefined): string => {
    if (days == null) return t(STR.unknown);
    if (days < 0) return t(STR.expired);
    if (days >= 7) return lang === 'ur' ? `${t(STR.fresh)} (${days} ${t(STR.daysRemaining)})` : `${t(STR.fresh)} (${days} days)`;
    return `${days} ${t(STR.daysRemaining)}`;
  };

  const availabilityText = (p: Product): string => {
    if (isExpiredProduct(p)) return t(STR.expired);
    if (p.is_available === false) return t(STR.unavailable);
    if (p.category === 'milk') {
      const qty = p.available_qty ?? p.listed_l;
      if (qty != null) {
        return Number(qty) <= 0 ? t(STR.outOfStock) : `${t(STR.available)}: ${qty} ${p.unit ?? ''}`.trim();
      }
    }
    return `${t(STR.available)}: ${p.stock_qty ?? '—'} ${p.unit ?? ''}`;
  };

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

  // Order Now: direct checkout for this product + quantity. The cart is
  // never touched — the checkout screen opens in direct mode.
  const handleOrderNow = useCallback(() => {
    if (!product?.id || isExpiredProduct(product)) return;
    router.push({
      pathname: '/(customer)/checkout' as never,
      params: { direct: '1', productId: product.id, quantity: String(qty), comment: comment.trim() },
    });
  }, [product, qty, comment]);

  if (loading || !product) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' }}>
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
          <ActivityIndicator size="large" color={c.success} />
        )}
      </View>
    );
  }

  const price = product.final_price ?? product.price;
  const freshDays = product.freshness_days;
  // Freshness chip: tint background + strong text (readable on light and true-black dark).
  const freshChip =
    freshDays == null
      ? { bg: c.surfaceAlt, text: c.textMuted }
      : freshDays < 0
        ? { bg: c.dangerTint, text: c.danger }
        : freshDays >= 7
          ? { bg: c.successTint, text: c.success }
          : freshDays >= 2
            ? { bg: c.amberTint, text: c.amberDark }
            : { bg: c.dangerTint, text: c.danger };
  const grade = freshnessKey(product);
  const gradeChip =
    grade === 'excellent'
      ? { bg: c.successTint, text: c.success }
      : grade === 'good'
        ? { bg: c.amberTint, text: c.amberDark }
        : { bg: c.dangerTint, text: c.danger };
  const outOfStock = isOutOfStock(product);
  // Expired products cannot be ordered from this screen; the
  // checkout gate rejects them server-side as well.
  const expired = isExpiredProduct(product);
  const buyDisabled = outOfStock || expired;
  const unitLabel = product.category === 'milk' ? 'L' : product.unit;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ paddingBottom: 32, maxWidth: 1024, alignSelf: 'center', width: '100%' }}>
      {/* Distinct product photo + back + wishlist */}
      <View style={{ height: 320, backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderBottomLeftRadius: 24, borderBottomRightRadius: 24 }}>
        <Image source={productImageFor(product)} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
        <TouchableOpacity
          onPress={() => router.back()}
          accessibilityLabel="Back"
          style={{
            position: 'absolute', top: 52, left: 16,
            width: 44, height: 44, borderRadius: 22, backgroundColor: c.card,
            alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: c.border,
          }}
        >
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 20, color: c.text }}>‹</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={toggleWishlist}
          accessibilityLabel="Wishlist"
          style={{
            position: 'absolute', top: 52, right: 16,
            width: 44, height: 44, borderRadius: 22, backgroundColor: c.card,
            alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: c.border,
          }}
        >
          <View
            style={{
              width: 18, height: 18, borderRadius: 9,
              backgroundColor: wishlisted ? c.accent : 'transparent',
              borderWidth: 2, borderColor: wishlisted ? c.accent : c.textMuted,
            }}
          />
        </TouchableOpacity>
      </View>

      <View style={{ padding: 20 }}>
        {/* Freshness + grade-word badges (words only, never "Category A/B/C") */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, marginBottom: 10 }}>
          <View style={{ backgroundColor: freshChip.bg, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 }}>
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 12, color: freshChip.text }}>
              {freshnessLabel(freshDays)}
            </Text>
          </View>
          {grade ? (
            <View style={{ backgroundColor: gradeChip.bg, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 }}>
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 12, color: gradeChip.text }}>
                {t(STR[grade])}
              </Text>
            </View>
          ) : null}
        </View>

        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 24, color: c.text }}>
          {product.name ?? t(STR.product)}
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
              <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.success }} numberOfLines={1}>
                {product.manager.center_name}
                {product.manager?.city ? ` • ${product.manager.city}` : ''}
                {product.milk_type ? ` • ${product.milk_type}` : ''}
              </Text>
            </TouchableOpacity>
            <ShopBadge isVerified={product.manager?.is_verified} hasIot={product.manager?.has_iot_device} />
          </View>
        ) : (
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 4 }}>
            {product.milk_type ?? ''}
          </Text>
        )}

        {/* Price per litre first */}
        <View style={{ flexDirection: 'row', alignItems: 'baseline', marginTop: 12 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 28, color: c.success }}>
            {formatRs(price)}
          </Text>
          {unitLabel ? (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 15, color: c.textMuted }}> / {unitLabel}</Text>
          ) : null}
          {(product.discount_pct ?? 0) > 0 ? (
            <>
              <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginLeft: 10, textDecorationLine: 'line-through' }}>
                {formatRs(product.price)}
              </Text>
              <View style={{ backgroundColor: c.crimson, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, marginLeft: 8 }}>
                {/* Dark label on the amber badge (6.0:1); white on amber is 2.1:1. */}
                <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 12, color: c.primaryDeep }}>
                  -{product.discount_pct}%
                </Text>
              </View>
            </>
          ) : null}
        </View>

        {/* AI price, shown alongside the selling price when present. */}
        {product.ai_price != null ? (
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 6 }}>
            {t(STR.aiPrice)}: {formatRs(product.ai_price)}
          </Text>
        ) : null}

        {/* Sale-time AI milk test result, milk only. Byproducts are never
            IoT-tested and show no section. */}
        {product.category === 'milk' ? (
          <AiMilkReading reading={product.ai_reading} variant="card" />
        ) : null}

        {/* Description */}
        {product.description ? (
          <View style={{ marginTop: 16 }}>
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 16, color: c.text }}>
              {t(STR.description)}
            </Text>
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.text, marginTop: 6, lineHeight: 22 }}>
              {product.description}
            </Text>
          </View>
        ) : null}

        {/* Order comment (sent with the direct order) */}
        <View style={{ marginTop: 16 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 16, color: c.text }}>
            {t(STR.orderComment)}
          </Text>
          <TextInput
            value={comment}
            onChangeText={setComment}
            placeholder={t(STR.orderCommentPlaceholder)}
            placeholderTextColor={c.textMuted}
            multiline
            style={{
              marginTop: 8, backgroundColor: c.input, borderRadius: 16,
              borderWidth: 1, borderColor: c.border, paddingHorizontal: 14,
              paddingVertical: 12, minHeight: 48, fontFamily: 'BricolageGrotesque_400Regular',
              fontSize: 14, color: c.text, textAlignVertical: 'top',
            }}
          />
        </View>

        {/* Stock: milk availability comes from listed_l (available_qty). */}
        <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: outOfStock ? c.danger : c.textMuted, marginTop: 10 }}>
          {availabilityText(product)}
        </Text>

        {/* Quantity + total */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 20, backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 }}>
          <Stepper qty={qty} onChange={setQty} disabled={buyDisabled} c={c} />
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 18, color: c.text }}>
            {formatRs((price ?? 0) * qty)}
          </Text>
        </View>

        <View style={{ marginTop: 16 }}>
          <AppButton
            label={expired ? t(STR.expired) : outOfStock ? t(STR.outOfStock) : t(STR.orderNow)}
            onPress={handleOrderNow}
            disabled={buyDisabled}
          />
        </View>

      </View>
      <ErrorPopup
        visible={!!error}
        message={error}
        onClose={() => setError(null)}
      />
    </ScrollView>
  );
}
