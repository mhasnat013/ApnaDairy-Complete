// HomeProductCarousel — horizontal product cards for the customer home
// ("Fresh today" / "Value picks"). Same card language as the marketplace
// list: category picture (remote image_url when it is a real URL),
// name, shop, selling price, AI price, the sale-time AI milk test line
// for milk (AiMilkReading, variant "line"), and the freshness
// Category A/B/C chip (expiry band, never an AI grade claim). The Add
// button adds one unit to the cart; the card itself opens the product.
import React, { useEffect, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors } from '../../theme/colors';
import { CategoryIcon } from '../marketplace/CategoryIcon';
import { pictureForCategory } from '../marketplace/categoryPictures';
import { AiMilkReading } from './AiMilkReading';
import { ShopBadge } from '../common/ShopBadge';
import type { Product } from '../../types/customerModels';
import { isExpiredProduct } from '../../types/customerModels';

function formatRs(value: number | null | undefined): string {
  if (value == null) return '—';
  return `Rs ${Number(value).toLocaleString('en-PK')}`;
}

// Category badge color: A = fresh, B = mid-life, C = near expiry.
// The label is a freshness category, never an AI grade claim.
function categoryBadgeBg(category: string | null | undefined): string {
  if (category === 'A') return colors.forest;
  if (category === 'B') return colors.amber;
  if (category === 'C') return colors.danger;
  return colors.sage;
}

// Milk availability comes from listed_l, exposed by the API as
// available_qty (stock_qty is NULL for milk rows by constraint).
function isOutOfStock(item: Product): boolean {
  if (item.is_available === false) return true;
  const qty = item.available_qty ?? (item.category === 'milk' ? item.listed_l : item.stock_qty);
  if (qty == null) return false;
  return Number(qty) <= 0;
}

// The marketplace uses the category picture; a product image_url is only
// trusted when it is a real remote URL.
function productImage(item: Product): string | null {
  if (typeof item.image_url === 'string' && /^https?:\/\//.test(item.image_url)) {
    return item.image_url;
  }
  return item.category ? pictureForCategory(item.category) : null;
}

interface Props {
  products: Product[];
  onPress: (product: Product) => void;
  onAdd: (product: Product) => Promise<void>;
}

/** Horizontal product card rail with an Add button on each card. */
export function HomeProductCarousel({ products, onPress, onAdd }: Props) {
  const list = Array.isArray(products) ? products : [];
  const [busyId, setBusyId] = useState<string | null>(null);
  const [addedId, setAddedId] = useState<string | null>(null);
  const addedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clear the "Added" label if the carousel unmounts before the timer fires.
  useEffect(
    () => () => {
      if (addedTimerRef.current) clearTimeout(addedTimerRef.current);
    },
    [],
  );

  const handleAdd = async (item: Product) => {
    const id = item.id ?? null;
    if (!id || busyId === id) return;
    setBusyId(id);
    try {
      await onAdd(item);
      setAddedId(id);
      if (addedTimerRef.current) clearTimeout(addedTimerRef.current);
      addedTimerRef.current = setTimeout(() => setAddedId(null), 2000);
    } catch {
      // The caller already showed the error; leave the button as Add.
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
        const picture = productImage(p);
        const outOfStock = isOutOfStock(p);
        const expired = isExpiredProduct(p);
        const shopLine = [p.manager?.center_name, p.manager?.city].filter(Boolean).join(' • ');
        const busy = busyId === id;
        const added = addedId === id && !busy;
        const addDisabled = outOfStock || expired || busy;
        return (
          <View key={id} style={styles.card}>
            <Pressable onPress={() => onPress(p)}>
              <View style={styles.thumb}>
                {picture ? (
                  <Image source={{ uri: picture }} style={styles.thumbImage} resizeMode="cover" />
                ) : (
                  <CategoryIcon category={p.category} name={p.name} size={44} color={colors.forest} />
                )}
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
                {p.unit ? <Text style={styles.unit}>/{p.unit}</Text> : null}
              </View>
              {p.ai_price != null ? (
                <Text style={styles.aiPrice}>AI price: {formatRs(p.ai_price)}</Text>
              ) : null}
              {p.category === 'milk' ? (
                <AiMilkReading reading={p.ai_reading} variant="line" />
              ) : null}
              <View style={styles.badgeRow}>
                {p.freshness_category ? (
                  <View
                    style={[
                      styles.categoryBadge,
                      { backgroundColor: categoryBadgeBg(p.freshness_category) },
                    ]}
                  >
                    <Text style={styles.categoryBadgeText}>Category {p.freshness_category}</Text>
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
              onPress={() => void handleAdd(p)}
              disabled={addDisabled}
              style={[styles.addButton, addDisabled && styles.addButtonDisabled]}
            >
              <Text style={[styles.addText, addDisabled && styles.addTextDisabled]}>
                {expired ? 'Expired' : outOfStock ? 'Out of stock' : busy ? 'Adding...' : added ? 'Added' : 'Add'}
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
  aiPrice: {
    fontSize: 12,
    color: colors.sage,
    fontFamily: 'BricolageGrotesque_400Regular',
    marginTop: 2,
  },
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
