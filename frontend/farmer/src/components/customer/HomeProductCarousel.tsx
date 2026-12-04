// HomeProductCarousel — horizontal product cards for the customer home
// ("Fresh today" / "Value picks" / "Discount offers"). Card language:
// local product photo (productImages.ts, distinct per product type),
// name, shop with verified blue tick + IoT badge, price per litre
// first, the sale-time AI milk test line for milk (AiMilkReading,
// variant "line"), and a freshness word pill — Excellent / Good /
// Fair, never a "Category A/B/C" label and never an "AI price:" line.
// The Order button opens direct checkout for the product; the card
// itself opens the product.
import React, { useEffect, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors } from '../../theme/colors';
import { AiMilkReading } from './AiMilkReading';
import { ShopBadge } from '../common/ShopBadge';
import { productImageFor } from './productImages';
import type { Product } from '../../types/customerModels';
import { isExpiredProduct } from '../../types/customerModels';

function formatRs(value: number | null | undefined): string {
  if (value == null) return '—';
  return `Rs ${Number(value).toLocaleString('en-PK')}`;
}

// Freshness in words, never "Category A/B/C". The AI freshness score
// (0-100) decides when the milk has one; otherwise the expiry-band
// freshness_category maps A -> Excellent, B -> Good, C -> Fair.
function freshnessWord(item: Product): { label: string; bg: string; text: string } | null {
  const score = item.ai_reading?.freshness_score;
  if (typeof score === 'number' && Number.isFinite(score)) {
    if (score >= 90) return { label: 'Excellent', bg: colors.forest, text: colors.cream };
    if (score >= 70) return { label: 'Good', bg: colors.amber, text: colors.ink };
    return { label: 'Fair', bg: colors.danger, text: colors.cream };
  }
  const cat = (item.freshness_category ?? '').trim().toUpperCase();
  if (cat === 'A') return { label: 'Excellent', bg: colors.forest, text: colors.cream };
  if (cat === 'B') return { label: 'Good', bg: colors.amber, text: colors.ink };
  if (cat === 'C') return { label: 'Fair', bg: colors.danger, text: colors.cream };
  return null;
}

// Milk availability comes from listed_l, exposed by the API as
// available_qty (stock_qty is NULL for milk rows by constraint).
function isOutOfStock(item: Product): boolean {
  if (item.is_available === false) return true;
  const qty = item.available_qty ?? (item.category === 'milk' ? item.listed_l : item.stock_qty);
  if (qty == null) return false;
  return Number(qty) <= 0;
}

interface Props {
  products: Product[];
  onPress: (product: Product) => void;
  onOrder: (product: Product) => void | Promise<void>;
}

/** Horizontal product card rail with an Order button on each card. */
export function HomeProductCarousel({ products, onPress, onOrder }: Props) {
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

  // Open direct checkout for the product and show a brief confirmation
  // on the button. A failure leaves the button as Order.
  const handleOrder = async (item: Product) => {
    const id = item.id ?? null;
    if (!id || busyId === id) return;
    setBusyId(id);
    try {
      await onOrder(item);
      setAddedId(id);
      if (addedTimerRef.current) clearTimeout(addedTimerRef.current);
      addedTimerRef.current = setTimeout(() => setAddedId(null), 2000);
    } catch {
      // The caller already showed the error; leave the button as Order.
    } finally {
      setBusyId(null);
    }
  };

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {list.map((p, i) => {
        const id = String(p.id ?? i);
        const price = p.final_price ?? p.price;
        const hasDiscount = (p.discount_pct ?? 0) > 0;
        const picture = productImageFor(p);
        const outOfStock = isOutOfStock(p);
        const expired = isExpiredProduct(p);
        const shopLine = [p.manager?.center_name, p.manager?.city].filter(Boolean).join(' • ');
        const busy = busyId === id;
        const added = addedId === id && !busy;
        const addDisabled = outOfStock || expired || busy;
        const freshness = freshnessWord(p);
        // Milk is always priced per litre, whatever unit string the API sent.
        const unitLabel =
          p.category === 'milk' ? '/litre' : p.unit ? `/${p.unit}` : null;
        return (
          <View key={id} style={styles.card}>
            <Pressable onPress={() => onPress(p)}>
              <View style={styles.thumb}>
                <Image source={picture} style={styles.thumbImage} resizeMode="cover" />
                {hasDiscount ? (
                  <View style={styles.offBadge}>
                    <Text style={styles.offText}>-{p.discount_pct}%</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.name} numberOfLines={2}>
                {p.name ?? 'Product'}
              </Text>
              {shopLine ? (
                <View style={styles.managerRow}>
                  <Text style={styles.manager} numberOfLines={1}>
                    {shopLine}
                  </Text>
                  <ShopBadge isVerified={p.manager?.is_verified} hasIot={p.manager?.has_iot_device} />
                </View>
              ) : null}
              <View style={styles.priceRow}>
                <Text style={styles.price}>{formatRs(price)}</Text>
                {unitLabel ? <Text style={styles.unit}>{unitLabel}</Text> : null}
              </View>
              {p.category === 'milk' ? (
                <View style={styles.aiRow}>
                  <Text style={styles.aiTick}>✓</Text>
                  <View style={styles.aiLine}>
                    <AiMilkReading reading={p.ai_reading} variant="line" />
                  </View>
                </View>
              ) : null}
              <View style={styles.badgeRow}>
                {freshness ? (
                  <View style={[styles.categoryBadge, { backgroundColor: freshness.bg }]}>
                    <Text style={[styles.categoryBadgeText, { color: freshness.text }]}>
                      {freshness.label}
                    </Text>
                  </View>
                ) : null}
                {outOfStock ? (
                  <View style={styles.outOfStockBadge}>
                    <Text style={styles.outOfStockText}>Out of stock</Text>
                  </View>
                ) : null}
                {expired ? (
                  <View style={styles.outOfStockBadge}>
                    <Text style={styles.outOfStockText}>Expired</Text>
                  </View>
                ) : null}
              </View>
            </Pressable>
            <Pressable
              onPress={() => void handleOrder(p)}
              disabled={addDisabled}
              style={[styles.addButton, addDisabled && styles.addButtonDisabled]}
            >
              <Text style={[styles.addText, addDisabled && styles.addTextDisabled]}>
                {expired ? 'Expired' : outOfStock ? 'Out of stock' : busy ? 'Ordering...' : added ? 'Ordered' : 'Order'}
              </Text>
            </Pressable>
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 20, paddingVertical: 4, gap: 12 },
  card: {
    width: 168,
    backgroundColor: colors.ivory,
    borderRadius: 20,
    padding: 12,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  thumb: {
    height: 110,
    borderRadius: 14,
    backgroundColor: colors.cream,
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
    backgroundColor: colors.amber,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  offText: { fontSize: 11, color: colors.ink, fontFamily: 'BricolageGrotesque_700Bold' },
  name: {
    fontSize: 14,
    color: colors.ink,
    fontFamily: 'BricolageGrotesque_700Bold',
    minHeight: 36,
  },
  managerRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  manager: {
    flexShrink: 1,
    fontSize: 12,
    color: colors.sage,
    fontFamily: 'BricolageGrotesque_400Regular',
  },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 6 },
  price: { fontSize: 16, color: colors.forest, fontFamily: 'BricolageGrotesque_700Bold' },
  unit: { fontSize: 12, color: colors.sage, marginLeft: 2, fontFamily: 'BricolageGrotesque_400Regular' },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  categoryBadge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  categoryBadgeText: {
    fontSize: 11,
    color: colors.cream,
    fontFamily: 'BricolageGrotesque_700Bold',
  },
  outOfStockBadge: {
    backgroundColor: colors.dangerTint,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  outOfStockText: { fontSize: 11, color: colors.danger, fontFamily: 'BricolageGrotesque_700Bold' },
  aiRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  aiTick: { color: colors.success, fontSize: 13, fontFamily: 'BricolageGrotesque_700Bold' },
  aiLine: { flex: 1 },
  addButton: {
    backgroundColor: colors.forest,
    borderRadius: 999,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  addButtonDisabled: { backgroundColor: colors.line },
  addText: { fontSize: 14, color: colors.cream, fontFamily: 'BricolageGrotesque_700Bold' },
  addTextDisabled: { color: colors.sage },
});
