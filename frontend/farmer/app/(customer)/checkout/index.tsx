// Customer checkout: address selector, payment method, server-priced summary.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, Alert } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Screen } from '../../../src/components/common/Screen';
import { Card } from '../../../src/components/common/Card';
import { AppButton } from '../../../src/components/common/AppButton';
import { colors } from '../../../src/theme/colors';
import { gradientBackground } from '../../../src/theme/gradient';
import { ErrorPopup } from '../../../src/components/common/ErrorPopup';
import {
  listAddresses,
} from '../../../src/services/customer/addressService';
import { getCart } from '../../../src/services/customer/cartService';
import { getProduct } from '../../../src/services/customer/marketplaceService';
import { checkout } from '../../../src/services/customer/checkoutService';
import { newIdempotencyKey } from '../../../src/services/customer/orderService';
import { clearSession } from '../../../src/api/client';
import type {
  Address,
  Cart,
  PaymentMethod,
  Product,
} from '../../../src/types/customerModels';

const PAYMENT_OPTIONS: Array<{ value: PaymentMethod; label: string; hint: string }> = [
  { value: 'cod', label: 'Cash on Delivery', hint: 'Pay in cash when your order arrives' },
  { value: 'bank_transfer', label: 'Bank Transfer', hint: 'Upload the transfer screenshot after ordering' },
  { value: 'test_card', label: 'Card (Test Mode)', hint: 'Demo card payment — clearly marked as test' },
];

// Delivery options. The checkout API has no delivery-slot field — it only
// accepts `note` — so the choice is sent as a note on the order (see
// deliveryNote below). The backend stores it on the order for the shop.
type DeliveryOption = 'now' | 'fast' | 'schedule';

const DELIVERY_OPTIONS: Array<{ value: DeliveryOption; label: string; hint: string }> = [
  { value: 'now', label: 'Now', hint: 'Delivered as soon as possible' },
  { value: 'fast', label: 'Fast delivery', hint: 'Express delivery, priority handling' },
  { value: 'schedule', label: 'Schedule', hint: 'Pick a date and time slot' },
];

const TIME_SLOTS = ['9 AM – 12 PM', '12 PM – 3 PM', '3 PM – 6 PM', '6 PM – 9 PM'];

// Next 3 days as schedule dates (today excluded — scheduled delivery is
// for a later day).
function nextDays(count: number): Array<{ iso: string; label: string }> {
  const days: Array<{ iso: string; label: string }> = [];
  for (let i = 1; i <= count; i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
    days.push({ iso, label });
  }
  return days;
}


// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

export default function CheckoutScreen() {
  // Direct (Order Now) mode: ?direct=1&productId=…&quantity=… from the
  // product detail screen. The cart is never read or touched; the summary
  // shows the single product (display only — the server prices at place
  // time) and Place Order sends items instead of the cart.
  const params = useLocalSearchParams<{ direct?: string; productId?: string; quantity?: string }>();
  const direct = params.direct === '1' && typeof params.productId === 'string';
  const directProductId = direct ? (params.productId as string) : '';
  const directQty = Math.min(99, Math.max(1, Number(params.quantity) || 1));
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddress, setSelectedAddress] = useState<string | null>(null);
  const [payment, setPayment] = useState<PaymentMethod>('cod');
  const [delivery, setDelivery] = useState<DeliveryOption>('now');
  const scheduleDates = useMemo(() => nextDays(3), []);
  const [scheduleDate, setScheduleDate] = useState(scheduleDates[0]?.iso ?? '');
  const [scheduleSlot, setScheduleSlot] = useState(TIME_SLOTS[0]);
  const [cart, setCart] = useState<Cart | null>(null);
  const [directProduct, setDirectProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [placeError, setPlaceError] = useState<string | null>(null);
  // Idempotency key: generated ONCE per checkout session and reused across
  // retries. Only rotated after a SUCCESSFUL order, so a failed attempt
  // followed by a retry hits the same idempotency key server-side (no
  // duplicate orders on double-tap / network blips).
  const idempotencyKey = useRef(newIdempotencyKey());

  // Human-readable delivery choice, sent as the order note — the checkout
  // API accepts no delivery-slot field, so this is the only channel.
  const deliveryNote = useCallback((): string => {
    if (delivery === 'fast') return 'Delivery: Fast delivery (express)';
    if (delivery === 'schedule') {
      const dateLabel = scheduleDates.find((d) => d.iso === scheduleDate)?.label ?? scheduleDate;
      return `Delivery: Scheduled — ${dateLabel}, ${scheduleSlot}`;
    }
    return 'Delivery: Now (immediate)';
  }, [delivery, scheduleDate, scheduleSlot, scheduleDates]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let addrs: Address[];
      if (direct) {
        const [a, product] = await Promise.all([listAddresses(), getProduct(directProductId)]);
        addrs = a;
        setDirectProduct(product);
      } else {
        const [a, summary] = await Promise.all([listAddresses(), getCart()]);
        addrs = a;
        setCart(summary);
      }
      setAddresses(addrs);
      const def = addrs.find((a) => a.is_default) ?? addrs[0];
      setSelectedAddress(def ? def.id : null);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(e instanceof Error ? e.message : 'Failed to load checkout.');
    } finally {
      setLoading(false);
    }
  }, [direct, directProductId]);

  useEffect(() => {
    load();
  }, [load]);

  const onPlaceOrder = useCallback(async () => {
    if (!selectedAddress) {
      Alert.alert('Select address', 'Please select a delivery address first.');
      return;
    }
    if (direct) {
      if (!directProduct) {
        Alert.alert('Product unavailable', 'The product could not be loaded.');
        return;
      }
    } else if (!cart || cart.total_items === 0) {
      Alert.alert('Your cart is empty', 'Your cart is empty.');
      return;
    }
    setPlacing(true);
    try {
      const res = await checkout(
        direct
          ? { address_id: selectedAddress, payment_method: payment, note: deliveryNote(),
              items: [{ product_id: directProductId, quantity: directQty }] }
          : { address_id: selectedAddress, payment_method: payment, note: deliveryNote() },
        idempotencyKey.current,
      );
      const orders = res.orders ?? [];
      const first = orders[0];
      // Rotate the key now that the order is placed — the next checkout
      // session needs a fresh key.
      idempotencyKey.current = newIdempotencyKey();
      router.replace({
        pathname: '/(customer)/checkout/success' as never,
        params: {
          orderId: first ? first.id : '',
          orderNumber: first?.order_number != null ? String(first.order_number) : '',
          count: String(orders.length),
          total: String(orders.reduce((s, o) => s + (o.total_amount ?? 0), 0)),
        },
      });
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setPlaceError(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setPlacing(false);
    }
  }, [selectedAddress, payment, cart, direct, directProduct, directProductId, directQty, deliveryNote]);

  if (loading) {
    return (
      <Screen title="Checkout">
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.forest} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen title="Checkout" subtitle="Review and place your order">
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>

        <Text style={styles.sectionTitle}>Delivery address</Text>
        {addresses.length === 0 ? (
          <Card>
            <Text style={styles.muted}>No saved addresses. Add one from Profile first.</Text>
          </Card>
        ) : (
          addresses.map((a) => {
            const active = a.id === selectedAddress;
            return (
              <Pressable key={a.id} onPress={() => setSelectedAddress(a.id)}>
                <Card style={[styles.addrCard, active && styles.addrActive]}>
                  <View style={styles.row}>
                    <View style={[styles.radio, active && styles.radioActive]}>
                      {active ? <View style={styles.radioDot} /> : null}
                    </View>
                    <View style={styles.flex}>
                      <Text style={styles.addrLabel}>
                        {a.label}
                        {a.is_default ? ' (Default)' : ''}
                      </Text>
                      <Text style={styles.addrText}>
                        {a.recipient_name} — {a.phone}
                      </Text>
                      <Text style={styles.addrText}>
                        {a.address_line}, {a.city}
                      </Text>
                    </View>
                  </View>
                </Card>
              </Pressable>
            );
          })
        )}

        <Text style={styles.sectionTitle}>Delivery options</Text>
        {DELIVERY_OPTIONS.map((opt) => {
          const active = delivery === opt.value;
          const content = (
            <View style={styles.row}>
              <View style={[styles.radio, active && styles.radioActive, active && styles.radioOnGradient]}>
                {active ? <View style={[styles.radioDot, styles.radioDotOnGradient]} /> : null}
              </View>
              <View style={styles.flex}>
                <Text style={[styles.addrLabel, active && styles.optLabelActive]}>{opt.label}</Text>
                <Text style={[styles.muted, active && styles.optHintActive]}>{opt.hint}</Text>
              </View>
            </View>
          );
          return (
            <Pressable key={opt.value} onPress={() => setDelivery(opt.value)}>
              {active ? (
                <View style={[styles.addrCard, styles.optActive, gradientBackground]}>{content}</View>
              ) : (
                <Card style={styles.addrCard}>{content}</Card>
              )}
            </Pressable>
          );
        })}
        {delivery === 'schedule' ? (
          <Card>
            <Text style={styles.subLabel}>Date</Text>
            <View style={styles.chipRow}>
              {scheduleDates.map((d) => {
                const active = scheduleDate === d.iso;
                return (
                  <Pressable
                    key={d.iso}
                    onPress={() => setScheduleDate(d.iso)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{d.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.subLabel}>Time slot</Text>
            <View style={styles.chipRow}>
              {TIME_SLOTS.map((slot) => {
                const active = scheduleSlot === slot;
                return (
                  <Pressable
                    key={slot}
                    onPress={() => setScheduleSlot(slot)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{slot}</Text>
                  </Pressable>
                );
              })}
            </View>
          </Card>
        ) : null}

        <Text style={styles.sectionTitle}>Payment method</Text>
        {PAYMENT_OPTIONS.map((opt) => {
          const active = payment === opt.value;
          return (
            <Pressable key={opt.value} onPress={() => setPayment(opt.value)}>
              <Card style={[styles.addrCard, active && styles.addrActive]}>
                <View style={styles.row}>
                  <View style={[styles.radio, active && styles.radioActive]}>
                    {active ? <View style={styles.radioDot} /> : null}
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.addrLabel}>{opt.label}</Text>
                    <Text style={styles.muted}>{opt.hint}</Text>
                  </View>
                </View>
              </Card>
            </Pressable>
          );
        })}

        <Text style={styles.sectionTitle}>Order summary</Text>
        <Card>
          {direct ? (
            directProduct ? (
              <>
                <View style={styles.lineRow}>
                  <Text style={styles.lineName}>
                    {directProduct.name} × {directQty}
                  </Text>
                  <Text style={styles.lineAmount}>
                    Rs {(((directProduct.final_price ?? directProduct.price) ?? 0) * directQty).toFixed(2)}
                  </Text>
                </View>
                <View style={styles.divider} />
                <View style={styles.lineRow}>
                  <Text style={styles.totalLabel}>Total (server-calculated)</Text>
                  <Text style={styles.totalAmount}>
                    Rs {(((directProduct.final_price ?? directProduct.price) ?? 0) * directQty).toFixed(2)}
                  </Text>
                </View>
                <Text style={styles.muted}>Prices are calculated by the server — never edited on device.</Text>
              </>
            ) : null
          ) : (
            <>
              {(cart?.items ?? []).map((it, i) => (
                <View key={i} style={styles.lineRow}>
                  <Text style={styles.lineName}>
                    {it.product_name} × {it.quantity}
                  </Text>
                  <Text style={styles.lineAmount}>Rs {it.line_total.toFixed(2)}</Text>
                </View>
              ))}
              <View style={styles.divider} />
              <View style={styles.lineRow}>
                <Text style={styles.totalLabel}>Total (server-calculated)</Text>
                <Text style={styles.totalAmount}>Rs {(cart?.total_amount ?? 0).toFixed(2)}</Text>
              </View>
              <Text style={styles.muted}>Prices are calculated by the server — never edited on device.</Text>
            </>
          )}
        </Card>

        <View style={styles.cta}>
          <AppButton
            label={placing ? 'Placing order...' : 'Place Order'}
            onPress={onPlaceOrder}
            loading={placing}
            disabled={!selectedAddress || (direct ? !directProduct : (cart?.total_items ?? 0) === 0)}
          />
        </View>
        <ErrorPopup
          visible={!!error}
          message={error}
          onClose={() => setError(null)}
          onRetry={load}
        />
        <ErrorPopup
          visible={!!placeError}
          message={placeError}
          onClose={() => setPlaceError(null)}
        />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: 32 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  sectionTitle: {
    fontSize: 17, color: colors.ink,
    fontFamily: 'BricolageGrotesque_700Bold', marginTop: 20, marginBottom: 10 },
  addrCard: { marginBottom: 10 },
  addrActive: { borderWidth: 2, borderColor: colors.forest },
  optActive: { borderRadius: 12, padding: 16, marginBottom: 10 },
  optLabelActive: { color: colors.ivory },
  optHintActive: { color: colors.ivory },
  subLabel: { fontSize: 14, color: colors.ink, fontFamily: 'BricolageGrotesque_700Bold', marginTop: 8, marginBottom: 8 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  chip: {
    borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8,
    backgroundColor: colors.ivory, borderWidth: 1, borderColor: colors.line, minHeight: 36,
  },
  chipActive: { backgroundColor: colors.forest, borderColor: colors.forest },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.ink },
  chipTextActive: { color: colors.ivory },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  flex: { flex: 1 },
  radio: {
    width: 22, height: 22, borderRadius: 11, borderWidth: 2,
    borderColor: colors.sage, marginRight: 12, marginTop: 2,
    alignItems: 'center', justifyContent: 'center',
  },
  radioActive: { borderColor: colors.forest },
  radioOnGradient: { borderColor: colors.ivory },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.forest },
  radioDotOnGradient: { backgroundColor: colors.ivory },
  addrLabel: { fontSize: 16, color: colors.ink, fontFamily: 'BricolageGrotesque_700Bold' },
  addrText: { fontSize: 14, color: colors.ink, marginTop: 2 },
  muted: { fontSize: 13, color: colors.sage, marginTop: 4 },
  lineRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  lineName: { fontSize: 14, color: colors.ink, flex: 1 },
  lineAmount: { fontSize: 14, fontWeight: '600', color: colors.ink },
  divider: { height: 1, backgroundColor: colors.line, marginVertical: 10 },
  totalLabel: { fontSize: 16, color: colors.ink, fontFamily: 'BricolageGrotesque_700Bold' },
  totalAmount: { fontSize: 18, color: colors.forest, fontFamily: 'BricolageGrotesque_700Bold' },
  cta: { marginTop: 24 },
  errorCard: { borderWidth: 1, borderColor: colors.danger, marginBottom: 12 },
  errorText: { color: colors.danger, marginBottom: 12 },
});
