// Customer payments: outstanding dues banner + payment history.
import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, Alert, TouchableOpacity } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Screen } from '../../../src/components/common/Screen';
import { Card } from '../../../src/components/common/Card';
import { colors } from '../../../src/theme/colors';
import { friendlyErrorMessage } from '../../../src/components/common/ErrorPopup';
import { paymentDues, paymentHistory, type Dues, type PaymentRecord } from '../../../src/services/customer/accountService';
import { createPayment } from '../../../src/services/customer/paymentService';
import { clearSession } from '../../../src/api/client';
import { pickImage } from '../../../src/utils/imagePicker';
import type { UploadFile } from '../../../src/api/b2cClient';

function fmt(n: number): string {
  return `Rs ${n.toLocaleString('en-PK', { maximumFractionDigits: 2 })}`;
}


// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

// Map upload failures to specific guidance: the client already compresses
// images to 500 KB, so a 413 means compression could not shrink the file
// enough; a timeout is a retry case, not a generic network failure.
function uploadErrorMessage(e: unknown): string {
  const msg = e instanceof Error ? e.message : '';
  if (/failed: 413\b/.test(msg)) return 'The photo is too large. Please choose a smaller photo and try again.';
  if (/Request timeout/.test(msg)) return 'The upload timed out. Please try again.';
  return friendlyErrorMessage(e, 'Upload failed.');
}

export default function PaymentsScreen() {
  const [dues, setDues] = useState<Dues | null>(null);
  const [history, setHistory] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [payingId, setPayingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [d, h] = await Promise.all([paymentDues(), paymentHistory()]);
      setDues(d);
      setHistory(h ?? []);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); } else { Alert.alert('Error', friendlyErrorMessage(e)); }
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const payOrder = useCallback(async (orderId: string, method: 'cod' | 'bank_transfer', receipt?: UploadFile) => {
    setPayingId(orderId);
    try {
      await createPayment(orderId, method, receipt);
      Alert.alert('Payment recorded', 'Your payment has been recorded and is awaiting verification.');
      await load();
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); } else { Alert.alert('Payment failed', uploadErrorMessage(e)); }
    } finally {
      setPayingId(null);
    }
  }, [load]);

  const payWithReceipt = useCallback(async (orderId: string) => {
    const file = await pickImage();
    if (!file) return;
    await payOrder(orderId, 'bank_transfer', file);
  }, [payOrder]);

  const onPayPress = useCallback((orderId: string, amount: number) => {
    Alert.alert(
      'Pay dues',
      `Pay ${fmt(amount)} for this order?`,
      [
        { text: 'Cash on Delivery', onPress: () => { void payOrder(orderId, 'cod'); } },
        { text: 'Bank Transfer', onPress: () => { void payWithReceipt(orderId); } },
        { text: 'Cancel', style: 'cancel' },
      ],
    );
  }, [payOrder, payWithReceipt]);

  return (
    <Screen title="Payments" subtitle="Payment history and outstanding dues">
      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={colors.forest} /></View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          {dues && (dues.total_dues ?? 0) > 0 && (
            <Card style={[styles.card, styles.duesCard]}>
              <Text style={styles.duesTitle}>Outstanding dues</Text>
              <Text style={styles.duesAmount}>{fmt(dues.total_dues ?? 0)}</Text>
              <Text style={styles.duesHint}>
                {(dues.unpaid_orders ?? []).length} unpaid order{(dues.unpaid_orders ?? []).length === 1 ? '' : 's'}.
                Please clear your dues to place new orders.
              </Text>
              {(dues.unpaid_orders ?? []).map((o) => (
                <View key={o.order_id} style={styles.orderRow}>
                  <View style={styles.orderInfo}>
                    <Text style={styles.orderText}>Order {String(o.order_id ?? '').slice(0, 8)}</Text>
                    <Text style={styles.orderDetail}>{fmt(o.total_amount ?? 0)} • {o.status}</Text>
                  </View>
                  <TouchableOpacity
                    style={[styles.payBtn, payingId === o.order_id && styles.payBtnDisabled]}
                    onPress={() => onPayPress(o.order_id, o.total_amount)}
                    disabled={payingId === o.order_id}
                  >
                    <Text style={styles.payBtnText}>{payingId === o.order_id ? 'Paying...' : 'Pay dues'}</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </Card>
          )}

          <Text style={styles.section}>Payment history</Text>
          {history.map((p) => (
            <Card key={p.id} style={styles.card}>
              <View style={styles.row}>
                <View style={styles.info}>
                  <Text style={styles.amount}>{fmt(p.amount ?? 0)}</Text>
                  <Text style={styles.detail}>{(p.method ?? '').replace('_', ' ').toUpperCase()} • Order {String(p.order_id ?? '').slice(0, 8)}</Text>
                  <Text style={styles.detail}>{p.created_at ? new Date(p.created_at).toLocaleDateString('en-PK') : ''}</Text>
                </View>
                <Text style={[styles.status, { color: p.status === 'paid' || p.status === 'verified' ? colors.success : colors.amber }]}>
                  {p.status}
                </Text>
              </View>
            </Card>
          ))}
          {history.length === 0 && (
            <Text style={styles.empty}>No payments yet.</Text>
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingBottom: 32 },
  card: { marginBottom: 12 },
  duesCard: { borderWidth: 2, borderColor: colors.amber },
  duesTitle: { fontSize: 15, fontWeight: '600', color: colors.ink },
  duesAmount: { fontSize: 32, color: colors.danger, fontFamily: 'BricolageGrotesque_700Bold', marginTop: 4 },
  duesHint: { fontSize: 14, color: colors.sage, marginTop: 8 },
  orderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line },
  orderInfo: { flex: 1, marginRight: 12 },
  orderText: { fontSize: 15, fontWeight: '600', color: colors.ink },
  orderDetail: { fontSize: 13, color: colors.sage, marginTop: 2 },
  payBtn: { backgroundColor: colors.forest, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 10, minHeight: 44, justifyContent: 'center' },
  payBtnDisabled: { opacity: 0.6 },
  payBtnText: { fontSize: 14, fontWeight: '700', color: colors.cream },
  section: { fontSize: 18, color: colors.ink, fontFamily: 'BricolageGrotesque_700Bold', marginTop: 8, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  info: { flex: 1 },
  amount: { fontSize: 18, color: colors.ink, fontFamily: 'BricolageGrotesque_700Bold' },
  detail: { fontSize: 13, color: colors.sage, marginTop: 2 },
  status: { fontSize: 14, fontWeight: '700', textTransform: 'capitalize' },
  empty: { textAlign: 'center', color: colors.sage, marginVertical: 24, fontSize: 15 },
});
