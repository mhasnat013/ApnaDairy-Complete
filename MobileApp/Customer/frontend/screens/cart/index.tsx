// app/customer/cart/index.tsx
// Cart tab: items list with quantity steppers, totals, clear cart,
// and "Proceed to Checkout" (routes to checkout flow when built).
// Data: GET /cart/, PUT /cart/items/{id}, DELETE /cart/items/{id}.
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { clearSession } from '@shared/api/client';
import { BackButton } from '@shared/components/common/BackButton';
import { getCart, updateCartItem, removeCartItem, clearCart } from '@customer/services/cartService';
import type { Cart, CartItem } from '@customer/types/customerModels';
import { isExpiredProduct } from '@customer/types/customerModels';
import { AppButton } from '@shared/components/common/AppButton';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';

// Ink label on yellow fills (Google yellow #e2a93b) — same in both modes;
// the palette contract has no ink token, so this local const is the label colour.
const INK = '#14231a';


const STR = {
  title: { en: 'Cart', ur: 'کارٹ' },
  items: { en: 'items', ur: 'اشیاء' },
  item: { en: 'item', ur: 'شے' },
  clearCart: { en: 'Clear cart', ur: 'کارٹ خالی کریں' },
  emptyTitle: { en: 'Your cart is empty', ur: 'آپ کا کارٹ خالی ہے' },
  emptyBody: { en: 'Choose fresh milk and traditional dairy products from the marketplace.', ur: 'مارکیٹ سے تازہ دودھ اور روایتی ڈیری مصنوعات منتخب کریں۔' },
  browse: { en: 'Browse marketplace', ur: 'مارکیٹ دیکھیں' },
  per: { en: 'per', ur: 'فی' },
  expired: { en: 'Expired', ur: 'زائد المیعاد' },
  expiredNote: { en: 'Remove the expired items to check out.', ur: 'چیک آؤٹ کے لیے زائد المیعاد اشیاء ہٹا دیں۔' },
  subtotal: { en: 'Subtotal', ur: 'ذیلی کل' },
  total: { en: 'Total', ur: 'کل رقم' },
  checkout: { en: 'Proceed to checkout', ur: 'چیک آؤٹ پر جائیں' },
  loading: { en: 'Loading…', ur: 'لوڈ ہو رہا ہے…' },
  failedLoad: { en: 'The cart could not be loaded.', ur: 'کارٹ لوڈ نہیں ہو سکا۔' },
  failedQty: { en: 'The quantity could not be updated.', ur: 'تعداد تبدیل نہیں ہو سکی۔' },
  failedClear: { en: 'The cart could not be cleared.', ur: 'کارٹ خالی نہیں ہو سکا۔' },
};

function formatRs(value: number): string {
  return `Rs ${Number(value).toLocaleString('en-PK')}`;
}

function QtyStepper({ qty, onChange, small, colors }: {
  qty: number;
  onChange: (q: number) => void;
  small?: boolean;
  colors: ReturnType<typeof useTheme>['colors'];
}): React.JSX.Element {
  const c = colors;
  const size = small ? 36 : 44;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <TouchableOpacity
        onPress={() => onChange(qty - 1)}
        accessibilityLabel="Decrease quantity"
        style={{
          width: size, height: size, borderRadius: 8, backgroundColor: c.fillBlue,
          alignItems: 'center', justifyContent: 'center',
        }}
      >
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 18, color: c.white }}>−</Text>
      </TouchableOpacity>
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 16, color: c.text, marginHorizontal: 12, minWidth: 24, textAlign: 'center' }}>
        {qty}
      </Text>
      <TouchableOpacity
        onPress={() => onChange(qty + 1)}
        accessibilityLabel="Increase quantity"
        style={{
          width: size, height: size, borderRadius: 8, backgroundColor: c.fillGreen,
          alignItems: 'center', justifyContent: 'center',
        }}
      >
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 18, color: c.white }}>+</Text>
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

export default function CartScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [cart, setCart] = useState<Cart | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      setCart(await getCart());
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(e instanceof Error ? e.message : t(STR.failedLoad));
    }
  }, [t]);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  // Refresh every time the tab gains focus (items added from detail screen).
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const changeQty = useCallback(async (item: CartItem, qty: number) => {
    setBusyId(item.id);
    try {
      if (qty <= 0) {
        await removeCartItem(item.id);
      } else {
        await updateCartItem(item.id, qty);
      }
      await load();
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(e instanceof Error ? e.message : t(STR.failedQty));
    } finally {
      setBusyId(null);
    }
  }, [load, t]);

  const handleClear = useCallback(async () => {
    try {
      await clearCart();
      await load();
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(e instanceof Error ? e.message : t(STR.failedClear));
    }
  }, [load, t]);

  const goCheckout = useCallback(() => {
    router.push('/(customer)/checkout' as never);
  }, []);

  const goMarketplace = useCallback(() => {
    router.push('/(customer)/marketplace');
  }, []);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={c.greenText} />
        <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 12 }}>{t(STR.loading)}</Text>
      </View>
    );
  }

  const empty = !cart || (cart.items ?? []).length === 0;
  // Expired items stay visible with an "Expired" badge and block
  // checkout until removed (stepper down to 0 removes the item). The
  // checkout gate rejects them server-side as well.
  const hasExpired = (cart?.items ?? []).some((item) => isExpiredProduct(item));

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 16 }}><BackButton fallback="/(customer)/home" /></View>
      <View style={{ padding: 16, margin: 16, marginBottom: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: c.band, borderWidth: 1, borderColor: c.border, borderRadius: 16 }}>
        <View>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 24, color: c.text }}>{t(STR.title)}</Text>
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginTop: 2 }}>
            {cart?.total_items ?? 0} {(cart?.total_items ?? 0) === 1 ? t(STR.item) : t(STR.items)}
          </Text>
        </View>
        {!empty ? (
          <TouchableOpacity onPress={handleClear} style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text style={{ fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 13, color: c.redText }}>{t(STR.clearCart)}</Text>
          </TouchableOpacity>
        ) : null}
      </View>


      {empty ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, margin: 16, backgroundColor: c.yellowTint, borderWidth: 1, borderColor: c.border, borderRadius: 20 }}>
          <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: c.fillYellow, alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}><Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 28, color: INK }}>!</Text></View>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 18, color: c.text }}>{t(STR.emptyTitle)}</Text>
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 8, textAlign: 'center' }}>
            {t(STR.emptyBody)}
          </Text>
          <View style={{ marginTop: 20, width: '100%' }}>
            <AppButton label={t(STR.browse)} onPress={goMarketplace} />
          </View>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          <FlatList
            data={cart?.items ?? []}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ padding: 16, paddingTop: 8, paddingBottom: 16 }}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.fillBlue} />}
            renderItem={({ item }) => {
              const expired = isExpiredProduct(item);
              return (
              <View
                style={{
                  backgroundColor: c.blueTint, borderWidth: 1, borderColor: c.border,
                  borderRadius: 20, padding: 14,
                  marginBottom: 12, flexDirection: 'row', alignItems: 'center',
                  shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 6,
                  shadowOffset: { width: 0, height: 2 }, elevation: 1,
                }}
              >
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.text }} numberOfLines={2}>
                    {item.product_name}
                  </Text>
                  <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginTop: 2 }}>
                    {formatRs(item.unit_price)} {t(STR.per)}
                  </Text>
                  <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 16, color: c.greenText, marginTop: 4 }}>
                    {formatRs(item.line_total)}
                  </Text>
                  {expired ? (
                    <View style={{ alignSelf: 'flex-start', backgroundColor: c.redTint, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, marginTop: 6 }}>
                      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 11, color: c.redText }}>
                        {t(STR.expired)}
                      </Text>
                    </View>
                  ) : null}
                </View>
                {busyId === item.id ? (
                  <ActivityIndicator size="small" color={c.greenText} />
                ) : (
                  <QtyStepper small qty={item.quantity} onChange={(q) => changeQty(item, q)} colors={c} />
                )}
              </View>
              );
            }}
          />

          {/* Totals + checkout */}
          <View
            style={{
              backgroundColor: c.band, borderTopLeftRadius: 24, borderTopRightRadius: 24,
              padding: 20, paddingBottom: 28, borderWidth: 1, borderBottomWidth: 0, borderColor: c.border,
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
              <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted }}>{t(STR.subtotal)}</Text>
              <Text style={{ fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 14, color: c.text }}>
                {formatRs(cart?.total_amount ?? 0)}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 14 }}>
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 17, color: c.text }}>{t(STR.total)}</Text>
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 20, color: c.greenText }}>
                {formatRs(cart?.total_amount ?? 0)}
              </Text>
            </View>
            {hasExpired ? (
              <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.redText, marginBottom: 12, textAlign: 'center' }}>
                {t(STR.expiredNote)}
              </Text>
            ) : null}
            <AppButton label={t(STR.checkout)} onPress={goCheckout} disabled={hasExpired} />
          </View>
        </View>
      )}
      <ErrorPopup
        visible={!!error}
        message={error}
        onClose={() => setError(null)}
        onRetry={() => void load()}
      />
    </View>
  );
}
