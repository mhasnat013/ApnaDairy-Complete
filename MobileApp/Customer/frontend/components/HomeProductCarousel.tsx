// HomeProductCarousel — horizontal product cards for the customer home
// ("Fresh today" / "Value picks" / "Discount offers"). Card language:
// local product photo (productImages.ts, distinct per product type),
// name, shop with verified blue tick + IoT badge, price per litre
// first, the sale-time AI milk test line for milk (AiMilkReading,
// variant "line"), and a freshness word pill — Excellent / Good /
// Fair, never a "Category A/B/C" label and never an "AI price:" line.
// Button workflow: Add to Cart adds and STAYS (button shows Added),
// Order Now opens direct checkout; the card itself opens the product.
//
// v4: each card carries an amber top accent (amber is the secondary
// accent), a deeper shadow, and the Order button has depth — a
// crimsonDeep bottom edge + shadow — while staying amber (v4 red->yellow,
// 2026-12-04 UI feedback). The Order label and discount badge are DARK
// on amber (c.primaryDeep, 6.0:1) — white on amber is 2.1:1. Stock,
// expiry and freshness logic untouched.
import React, { useEffect, useRef, useState } from 'react';
import { AppImage } from '@shared/components/common/AppImage';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { AiMilkReading } from '@customer/components/AiMilkReading';
import { ShopBadge } from '@shared/components/common/ShopBadge';
import { productImageFor } from '@customer/components/productImages';
import type { Product } from '@customer/types/customerModels';
import { isExpiredProduct } from '@customer/types/customerModels';

const STR = {
  excellent: { en: 'Excellent', ur: 'بہترین' },
  good: { en: 'Good', ur: 'اچھا' },
  fair: { en: 'Fair', ur: 'مناسب' },
  outOfStock: { en: 'Out of stock', ur: 'اسٹاک ختم' },
  expired: { en: 'Expired', ur: 'میعاد ختم' },
  addToCart: { en: 'Add to Cart', ur: 'ٹوکری میں ڈالیں' },
  adding: { en: 'Adding...', ur: 'شامل ہو رہا ہے...' },
  added: { en: 'Added ✓', ur: 'شامل ہو گیا ✓' },
  orderNow: { en: 'Order Now', ur: 'ابھی آرڈر کریں' },
};

export function formatRs(value: number | null | undefined): string {
  if (value == null) return '—';
  return `Rs ${Number(value).toLocaleString('en-PK')}`;
}

// Freshness in words, never "Category A/B/C". The AI freshness score
// (0-100) decides when the milk has one; otherwise the expiry-band
// freshness_category maps A -> Excellent, B -> Good, C -> Fair.
export type GradeKey = 'excellent' | 'good' | 'fair';
export function freshnessKey(item: Product): GradeKey | null {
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

// Milk availability comes from listed_l, exposed by the API as
// available_qty (stock_qty is NULL for milk rows by constraint).
export function isOutOfStock(item: Product): boolean {
  if (item.is_available === false) return true;
  const qty = item.available_qty ?? (item.category === 'milk' ? item.listed_l : item.stock_qty);
  if (qty == null) return false;
  return Number(qty) <= 0;
}

interface Props {
  products: Product[];
  onPress: (product: Product) => void;
  onOrder: (product: Product) => void | Promise<void>;
  onAddToCart: (product: Product) => Promise<void>;
}

type Palette = ReturnType<typeof useTheme>['colors'];
const makeStyles = (c: Palette) =>
  StyleSheet.create({
    row: { paddingHorizontal: 20, paddingVertical: 4, gap: 12 },
    card: {
      width: 168,
      backgroundColor: c.card,
      borderRadius: 20,
      padding: 12,
      borderWidth: 1, borderColor: c.sectionBorder,
      // v4: amber top accent + deeper shadow for depth.
      borderTopWidth: 3,
      borderTopColor: c.accent,
      shadowColor: '#000',
      shadowOpacity: 0.1,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
      elevation: 4,
    },
    thumb: {
      height: 124,
      borderRadius: 14,
      backgroundColor: c.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      marginBottom: 8,
    },
    thumbImage: { width: '100%', height: '100%' },
    offBadge: {
      position: 'absolute',
      top: 8,
      right: 8,
      backgroundColor: c.crimson,
      borderRadius: 999,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    offText: { fontSize: 11, color: c.primaryDeep, fontFamily: 'BricolageGrotesque_700Bold' }, // dark on amber (6.0:1); white on amber is 2.1:1
    name: {
      fontSize: 14,
      color: c.text,
      fontFamily: 'BricolageGrotesque_700Bold',
      minHeight: 36,
    },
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
    categoryBadge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
    categoryBadgeText: {
      fontSize: 11,
      fontFamily: 'BricolageGrotesque_700Bold',
    },
    outOfStockBadge: {
      backgroundColor: c.dangerTint,
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 3,
    },
    outOfStockText: { fontSize: 11, color: c.danger, fontFamily: 'BricolageGrotesque_700Bold' },
    aiRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
    aiTick: { color: c.success, fontSize: 13, fontFamily: 'BricolageGrotesque_700Bold' },
    aiLine: { flex: 1 },
    addButton: {
      backgroundColor: c.crimson,
      borderRadius: 12,
      minHeight: 38,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 10,
      // v4 depth: crimsonDeep bottom edge + shadow (disabled state keeps
      // the flat surfaceAlt look — no depth on a button that cannot act).
      borderBottomWidth: 3,
      borderBottomColor: c.crimsonDeep,
      shadowColor: '#000',
      shadowOpacity: 0.2,
      shadowRadius: 5,
      shadowOffset: { width: 0, height: 3 },
      elevation: 3,
    },
    addButtonDisabled: { backgroundColor: c.surfaceAlt, borderBottomWidth: 0, shadowOpacity: 0, elevation: 0 },
    addText: { fontSize: 14, color: c.primaryDeep, fontFamily: 'BricolageGrotesque_700Bold' }, // dark on amber (6.0:1); white on amber is 2.1:1
    addTextDisabled: { color: c.textMuted },
  });

/** Horizontal product card rail: Add to Cart + Order Now on each card. */
export function HomeProductCarousel({ products, onPress, onOrder, onAddToCart }: Props) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const s = makeStyles(c);
  const list = Array.isArray(products) ? products : [];
  const [busyId, setBusyId] = useState<string | null>(null);
  const [addedId, setAddedId] = useState<string | null>(null);
  const addedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clear the "Ordered" label if the carousel unmounts before the timer fires.
  useEffect(
    () => () => {
      if (addedTimerRef.current) clearTimeout(addedTimerRef.current);
    },
    [],
  );

  // Add to Cart: add and stay on Home; button confirms with Added.
  // Order Now is separate below and opens direct checkout.
  const handleAdd = async (item: Product) => {
    const id = item.id ?? null;
    if (!id || busyId === id) return;
    setBusyId(id);
    try {
      await onAddToCart(item);
      setAddedId(id);
      if (addedTimerRef.current) clearTimeout(addedTimerRef.current);
      addedTimerRef.current = setTimeout(() => setAddedId(null), 2000);
    } catch {
      // Caller shows the simple error popup; stay on Home.
    } finally {
      setBusyId(null);
    }
  };

  // Tint chip per grade word (readable on light and true-black dark).
  const gradeChip = (key: GradeKey) =>
    key === 'excellent'
      ? { bg: c.successTint, text: c.success }
      : key === 'good'
        ? { bg: c.amberTint, text: c.amberDark }
        : { bg: c.dangerTint, text: c.danger };

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row}>
      {list.map((p, i) => {
        const id = String(p.id ?? i);
        const price = p.final_price ?? p.price;
        const hasDiscount = (p.discount_pct ?? 0) > 0;
        const picture = productImageFor(p, i);
        const outOfStock = isOutOfStock(p);
        const expired = isExpiredProduct(p);
        const shopLine = [p.manager?.center_name, p.manager?.city].filter(Boolean).join(' • ');
        const busy = busyId === id;
        const added = addedId === id && !busy;
        const addDisabled = outOfStock || expired || busy;
        const freshness = freshnessKey(p);
        const chip = freshness ? gradeChip(freshness) : null;
        // Milk is always priced per litre, whatever unit string the API sent.
        const unitLabel =
          p.category === 'milk' ? '/litre' : p.unit ? `/${p.unit}` : null;
        return (
          <View key={id} style={s.card}>
            {/* Neutral press only: subtle opacity, never a coloured flash. */}
            <Pressable
              onPress={() => onPress(p)}
              style={({ pressed }) => [pressed && { opacity: 0.7 }]}
            >
              <View style={s.thumb}>
                <AppImage source={picture} style={s.thumbImage} resizeMode="cover" />
                {hasDiscount ? (
                  <View style={s.offBadge}>
                    <Text style={s.offText}>-{p.discount_pct}%</Text>
                  </View>
                ) : null}
              </View>
              <Text style={s.name} numberOfLines={2}>
                {p.name ?? 'Product'}
              </Text>
              {shopLine ? (
                <View style={s.managerRow}>
                  <Text style={s.manager} numberOfLines={1}>
                    {shopLine}
                  </Text>
                  <ShopBadge isVerified={p.manager?.is_verified} hasIot={p.manager?.has_iot_device} />
                </View>
              ) : null}
              <View style={s.priceRow}>
                <Text style={s.price}>{formatRs(price)}</Text>
                {unitLabel ? <Text style={s.unit}>{unitLabel}</Text> : null}
              </View>
              {p.category === 'milk' ? (
                <View style={s.aiRow}>
                  <Text style={s.aiTick}>✓</Text>
                  <View style={s.aiLine}>
                    <AiMilkReading reading={p.ai_reading} variant="line" />
                  </View>
                </View>
              ) : null}
              <View style={s.badgeRow}>
                {freshness && chip ? (
                  <View style={[s.categoryBadge, { backgroundColor: chip.bg }]}>
                    <Text style={[s.categoryBadgeText, { color: chip.text }]}>
                      {t(STR[freshness])}
                    </Text>
                  </View>
                ) : null}
                {outOfStock ? (
                  <View style={s.outOfStockBadge}>
                    <Text style={s.outOfStockText}>{t(STR.outOfStock)}</Text>
                  </View>
                ) : null}
                {expired ? (
                  <View style={s.outOfStockBadge}>
                    <Text style={s.outOfStockText}>{t(STR.expired)}</Text>
                  </View>
                ) : null}
              </View>
            </Pressable>
            <Pressable
              onPress={() => void handleAdd(p)}
              disabled={addDisabled}
              style={({ pressed }) => [
                s.addButton,
                { backgroundColor: c.primary, borderBottomColor: c.primaryDeep },
                addDisabled && s.addButtonDisabled,
                pressed && !addDisabled && { opacity: 0.7 },
              ]}
            >
              <Text style={[{ fontSize: 14, color: '#ffffff', fontFamily: 'BricolageGrotesque_700Bold' }, addDisabled && s.addTextDisabled]}>
                {expired ? t(STR.expired) : outOfStock ? t(STR.outOfStock) : busy ? t(STR.adding) : added ? t(STR.added) : t(STR.addToCart)}
              </Text>
            </Pressable>
            {!expired && !outOfStock ? (
              <Pressable
                onPress={() => void onOrder(p)}
                style={({ pressed }) => [s.addButton, pressed && { opacity: 0.7 }]}
              >
                <Text style={s.addText}>{t(STR.orderNow)}</Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
    </ScrollView>
  );
}
