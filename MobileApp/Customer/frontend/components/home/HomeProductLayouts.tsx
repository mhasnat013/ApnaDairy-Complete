// HomeProductLayouts — the non-rail Home product layouts, so Home does
// not repeat one identical card everywhere (Marham-style variety):
//   HomeProductGrid — two-column tiles (image top, price + action pills)
//   HomeProductList — full-width vertical rows (thumb left, price right)
// The horizontal rail stays HomeProductCarousel. All three share the
// same real-data rules: local product photo, shop + verified/IoT badge,
// price per unit, AI milk line for milk, freshness word (never a
// category letter), honest out-of-stock/expired states. Button
// workflow: Add to Cart adds the item and STAYS on Home (button shows
// Added), Order Now opens direct checkout via the caller's onOrder.
import React, { useEffect, useRef, useState } from 'react';
import { AppImage } from '@shared/components/common/AppImage';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { AiMilkReading } from '@customer/components/AiMilkReading';
import { ShopBadge } from '@shared/components/common/ShopBadge';
import { productImageFor } from '@customer/components/productImages';
import {
  formatRs,
  freshnessKey,
  isOutOfStock,
  type GradeKey,
} from '@customer/components/HomeProductCarousel';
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
  product: { en: 'Product', ur: 'مصنوعات' },
};

interface Props {
  products: Product[];
  onPress: (product: Product) => void;
  onOrder: (product: Product) => void | Promise<void>;
  onAddToCart: (product: Product) => Promise<void>;
}

type Palette = ReturnType<typeof useTheme>['colors'];
const makeStyles = (c: Palette) =>
  StyleSheet.create({
    // Grid tiles
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      paddingHorizontal: 20,
      paddingVertical: 4,
      gap: 12,
    },
    tile: {
      // Two columns with the 12px gap; minWidth keeps one column from
      // collapsing on very narrow screens.
      flexBasis: '47%',
      flexGrow: 1,
      minWidth: 140,
      backgroundColor: c.card,
      borderRadius: 16,
      padding: 10,
      borderWidth: 1,
      borderColor: c.border,
      borderLeftWidth: 3,
      borderLeftColor: c.primary,
      shadowColor: '#000',
      shadowOpacity: 0.08,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 3 },
      elevation: 3,
    },
    tileThumb: { height: 118, borderRadius: 12, overflow: 'hidden', marginBottom: 8 },
    // Vertical list rows
    list: { paddingHorizontal: 20, paddingVertical: 4, gap: 10 },
    rowCard: {
      flexDirection: 'row',
      gap: 12,
      backgroundColor: c.card,
      borderRadius: 16,
      padding: 10,
      borderWidth: 1,
      borderColor: c.border,
      shadowColor: '#000',
      shadowOpacity: 0.06,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
      elevation: 2,
    },
    rowThumb: { width: 80, height: 80, borderRadius: 12, overflow: 'hidden' },
    thumbImage: { width: '100%', height: '100%' },
    offBadge: {
      position: 'absolute',
      top: 6,
      right: 6,
      backgroundColor: c.accent,
      borderRadius: 999,
      paddingHorizontal: 7,
      paddingVertical: 2,
    },
    offText: { fontSize: 10, color: c.primaryDeep, fontFamily: 'BricolageGrotesque_700Bold' },
    body: { flex: 1, minWidth: 0 },
    name: { fontSize: 14, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
    managerRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
    manager: {
      flexShrink: 1,
      fontSize: 12,
      color: c.textMuted,
      fontFamily: 'BricolageGrotesque_400Regular',
    },
    aiRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
    aiTick: { color: c.success, fontSize: 13, fontFamily: 'BricolageGrotesque_700Bold' },
    aiLine: { flex: 1 },
    priceRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginTop: 8,
    },
    price: { flexShrink: 1, minWidth: 0, fontSize: 15, color: c.greenText, fontFamily: 'BricolageGrotesque_700Bold' },
    unit: { fontSize: 11, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular' },
    chip: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start', marginTop: 6 },
    chipText: { fontSize: 10, fontFamily: 'BricolageGrotesque_700Bold' },
    buttonRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
    cartPill: {
      flex: 1,
      alignItems: 'center',
      backgroundColor: c.primary,
      borderRadius: 8,
      paddingHorizontal: 2,
      paddingVertical: 8,
      borderBottomWidth: 3,
      borderBottomColor: c.primaryDeep,
    },
    orderPill: {
      flex: 1,
      alignItems: 'center',
      backgroundColor: '#c93a3a',
      borderRadius: 8,
      borderWidth: 1.5,
      borderColor: '#f0b3ad',
      paddingHorizontal: 2,
      paddingVertical: 8,
      borderBottomWidth: 3,
      borderBottomColor: '#7a1f2b',
    },
    orderPillDisabled: { backgroundColor: c.surfaceAlt, borderBottomWidth: 0 },
    orderText: { fontSize: 11, color: '#ffffff', fontFamily: 'BricolageGrotesque_700Bold' },
    orderTextDisabled: { color: c.textMuted },
    sideCol: { alignItems: 'flex-end', justifyContent: 'space-between', paddingVertical: 2 },
  });

function useCardBits() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const gradeChip = (key: GradeKey) =>
    key === 'excellent'
      ? { bg: c.successTint, text: c.greenText }
      : key === 'good'
        ? { bg: c.amberTint, text: c.yellowText }
        : { bg: c.dangerTint, text: c.redText };
  return { c, t, gradeChip };
}

function ActionButtons({
  product,
  onOrder,
  onAddToCart,
  s,
}: {
  product: Product;
  onOrder: Props['onOrder'];
  onAddToCart: Props['onAddToCart'];
  s: ReturnType<typeof makeStyles>;
}) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );
  const outOfStock = isOutOfStock(product);
  const expired = isExpiredProduct(product);
  const disabled = outOfStock || expired || !product.id;
  // Add to Cart: add and stay on this screen; the button itself
  // confirms with Added. It never navigates to checkout/order.
  const handleAdd = async () => {
    if (disabled || busy) return;
    setBusy(true);
    try {
      await onAddToCart(product);
      setAdded(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setAdded(false), 2000);
    } catch {
      // Caller shows the simple error popup; stay on Home.
    } finally {
      setBusy(false);
    }
  };
  if (disabled) {
    return (
      <View style={s.buttonRow}>
        <View style={[s.orderPill, s.orderPillDisabled]}>
          <Text style={[s.orderText, s.orderTextDisabled]} numberOfLines={1}>
            {expired ? t(STR.expired) : t(STR.outOfStock)}
          </Text>
        </View>
      </View>
    );
  }
  return (
    <View style={s.buttonRow}>
      <Pressable
        onPress={() => void handleAdd()}
        disabled={busy}
        style={({ pressed }) => [s.cartPill, pressed && { opacity: 0.7 }]}
      >
        <Text style={s.orderText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
          {busy ? t(STR.adding) : added ? t(STR.added) : t(STR.addToCart)}
        </Text>
      </Pressable>
      <Pressable
        onPress={() => void onOrder(product)}
        style={({ pressed }) => [s.orderPill, pressed && { opacity: 0.7 }]}
      >
        <Text style={s.orderText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
          {t(STR.orderNow)}
        </Text>
      </Pressable>
    </View>
  );
}

function CardBody({ product, s }: { product: Product; s: ReturnType<typeof makeStyles> }) {
  const { t, gradeChip } = useCardBits();
  const shopLine = [product.manager?.center_name, product.manager?.city]
    .filter(Boolean)
    .join(' • ');
  const freshness = freshnessKey(product);
  const chip = freshness ? gradeChip(freshness) : null;
  return (
    <>
      <Text style={s.name} numberOfLines={2}>
        {product.name ?? t(STR.product)}
      </Text>
      {shopLine ? (
        <View style={s.managerRow}>
          <Text style={s.manager} numberOfLines={1}>
            {shopLine}
          </Text>
          <ShopBadge
            isVerified={product.manager?.is_verified}
            hasIot={product.manager?.has_iot_device}
          />
        </View>
      ) : null}
      {product.category === 'milk' ? (
        <View style={s.aiRow}>
          <Text style={s.aiTick}>✓</Text>
          <View style={s.aiLine}>
            <AiMilkReading reading={product.ai_reading} variant="line" />
          </View>
        </View>
      ) : freshness && chip ? (
        <View style={[s.chip, { backgroundColor: chip.bg }]}>
          <Text style={[s.chipText, { color: chip.text }]}>{t(STR[freshness])}</Text>
        </View>
      ) : null}
    </>
  );
}

function priceLine(product: Product, s: ReturnType<typeof makeStyles>) {
  const unitLabel = product.category === 'milk' ? '/litre' : product.unit ? `/${product.unit}` : '';
  return (
    <Text style={s.price}>
      {formatRs(product.final_price ?? product.price)}
      {unitLabel ? <Text style={s.unit}>{unitLabel}</Text> : null}
    </Text>
  );
}

function discountBadge(product: Product, s: ReturnType<typeof makeStyles>) {
  if (!((product.discount_pct ?? 0) > 0)) return null;
  return (
    <View style={s.offBadge}>
      <Text style={s.offText}>-{product.discount_pct}%</Text>
    </View>
  );
}

/** Two-column product tiles (vertical flow, unlike the horizontal rail). */
export function HomeProductGrid({ products, onPress, onOrder, onAddToCart }: Props) {
  const { colors: c } = useTheme();
  const s = makeStyles(c);
  const list = Array.isArray(products) ? products : [];
  return (
    <View style={s.grid}>
      {list.map((p, i) => (
        <View key={String(p.id ?? i)} style={s.tile}>
          <Pressable
            onPress={() => onPress(p)}
            style={({ pressed }) => [pressed && { opacity: 0.7 }]}
          >
            <View style={s.tileThumb}>
              <AppImage source={productImageFor(p, i)} style={s.thumbImage} resizeMode="cover" />
              {discountBadge(p, s)}
            </View>
            <CardBody product={p} s={s} />
          </Pressable>
          <View style={s.priceRow}>{priceLine(p, s)}</View>
          <ActionButtons product={p} onOrder={onOrder} onAddToCart={onAddToCart} s={s} />
        </View>
      ))}
    </View>
  );
}

/** Full-width vertical product rows (thumb left, price + Order right). */
export function HomeProductList({ products, onPress, onOrder, onAddToCart }: Props) {
  const { colors: c } = useTheme();
  const s = makeStyles(c);
  const list = Array.isArray(products) ? products : [];
  return (
    <View style={s.list}>
      {list.map((p, i) => (
        <View key={String(p.id ?? i)} style={[s.rowCard, { flexDirection: 'column' }]}>
          <View style={{ flexDirection: 'row', gap: 12 }}>
          <Pressable
            onPress={() => onPress(p)}
            style={({ pressed }) => [pressed && { opacity: 0.7 }]}
          >
            <View style={s.rowThumb}>
              <AppImage source={productImageFor(p, i)} style={s.thumbImage} resizeMode="cover" />
              {discountBadge(p, s)}
            </View>
          </Pressable>
          <Pressable
            onPress={() => onPress(p)}
            style={({ pressed }) => [s.body, pressed && { opacity: 0.7 }]}
          >
            <CardBody product={p} s={s} />
          </Pressable>
          <View style={s.sideCol}>{priceLine(p, s)}</View>
          </View>
          <ActionButtons product={p} onOrder={onOrder} onAddToCart={onAddToCart} s={s} />
        </View>
      ))}
    </View>
  );
}
