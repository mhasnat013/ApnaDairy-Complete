// ProductCarousel — horizontal scroll of product cards (featured / value picks).
import React from 'react';
import { ScrollView, Pressable, View, Text, StyleSheet, Image } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { ShopBadge } from '../common/ShopBadge';
import { productImageFor } from './productImages';
import type { Product } from '../../types/customerModels';

const STR = {
  off: { en: '% off', ur: '% رعایت' },
};

interface Props {
  products: Product[];
  onPress: (product: Product) => void;
}

type Palette = ReturnType<typeof useTheme>['colors'];
const makeStyles = (c: Palette) =>
  StyleSheet.create({
    row: { paddingHorizontal: 20, paddingVertical: 4, gap: 12 },
    card: {
      width: 150, backgroundColor: c.card, borderRadius: 20, padding: 12,
      borderWidth: 1, borderColor: c.border,
      shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 8, elevation: 2,
    },
    thumb: {
      height: 90, borderRadius: 14, backgroundColor: c.surfaceAlt,
      alignItems: 'center', justifyContent: 'center', marginBottom: 8, overflow: 'hidden',
    },
    thumbImage: { width: '100%', height: '100%' },
    name: { fontSize: 14, color: c.text, fontFamily: 'BricolageGrotesque_700Bold', minHeight: 36 },
    managerRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
    manager: { flexShrink: 1, fontSize: 12, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular' },
    priceRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 6 },
    price: { fontSize: 16, color: c.primary, fontFamily: 'BricolageGrotesque_700Bold' },
    unit: { fontSize: 12, color: c.textMuted, marginLeft: 2, fontFamily: 'BricolageGrotesque_400Regular' },
    offBadge: {
      position: 'absolute', top: 8, right: 8, backgroundColor: c.crimson,
      borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3,
    },
    offText: { fontSize: 11, color: c.primaryDeep, fontFamily: 'BricolageGrotesque_700Bold' }, // dark on amber (6.0:1); white on amber is 2.1:1
  });

// FIX: a null products list crashed on .map (feed featured/value_picks
// are nullable), and a non-numeric price rendered as "Rs NaN" (wrong data).
function priceOf(p: Product): string {
  const v = p.final_price ?? p.price ?? 0;
  const n = Number(v);
  return `Rs ${Number.isFinite(n) ? n.toFixed(0) : '0'}`;
}

/** Horizontal product card rail. Distinct photo per product type. */
export function ProductCarousel({ products, onPress }: Props) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const s = makeStyles(c);
  const list = Array.isArray(products) ? products : [];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row}>
      {list.map((p, i) => (
        <Pressable
          key={String(p.id ?? i)}
          onPress={() => onPress(p)}
          // Neutral press only: subtle opacity, never a coloured flash.
          style={({ pressed }) => [s.card, pressed && { opacity: 0.7 }]}
        >
          <View style={s.thumb}>
            <Image source={productImageFor(p)} style={s.thumbImage} resizeMode="cover" />
          </View>
          <Text style={s.name} numberOfLines={2}>{p.name ?? 'Product'}</Text>
          {p.manager?.center_name ? (
            <View style={s.managerRow}>
              <Text style={s.manager} numberOfLines={1}>{p.manager.center_name}</Text>
              <ShopBadge isVerified={p.manager?.is_verified} hasIot={p.manager?.has_iot_device} />
            </View>
          ) : null}
          <View style={s.priceRow}>
            <Text style={s.price}>{priceOf(p)}</Text>
            {p.unit ? <Text style={s.unit}>/{p.unit}</Text> : null}
          </View>
          {p.discount_pct ? (
            <View style={s.offBadge}>
              <Text style={s.offText}>{Number(p.discount_pct).toFixed(0)}{t(STR.off)}</Text>
            </View>
          ) : null}
        </Pressable>
      ))}
    </ScrollView>
  );
}
