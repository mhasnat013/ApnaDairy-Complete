// Customer payments: outstanding dues banner + payment history.
import { showPopup } from '@shared/components/common/Popup';
import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, TouchableOpacity } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Screen } from '@shared/components/common/Screen';
import { EmptyState } from '@shared/components/common/EmptyState';
import { Card } from '@shared/components/common/Card';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage, type LangEntry } from '@shared/i18n/LanguageContext';
import { STR_COMMON } from '@shared/i18n/common';
import { friendlyErrorMessage } from '@shared/components/common/ErrorPopup';
import { paymentDues, paymentHistory, type Dues, type PaymentRecord } from '@customer/services/accountService';
import { createPayment } from '@customer/services/paymentService';
import { clearSession } from '@shared/api/client';
import { pickImage } from '@shared/utils/imagePicker';
import type { UploadFile } from '@shared/api/b2cClient';

// Ink label on yellow fills (Google yellow #e2a93b) — same in both modes;
// the palette contract has no ink token, so this local const is the label colour.
const INK = '#14231a';


const STR: Record<string, LangEntry> = {
  title: { en: 'Payments', ur: 'ادائیگیاں' },
  subtitle: { en: 'Payment history and outstanding dues', ur: 'ادائیگی کی تاریخ اور واجب الادا رقم' },
  duesTitle: { en: 'Outstanding dues', ur: 'واجب الادا رقم' },
  unpaidOrders: { en: 'unpaid orders', ur: 'غیر ادا شدہ آرڈرز' },
  unpaidOrder: { en: 'unpaid order', ur: 'غیر ادا شدہ آرڈر' },
  duesHintEnd: { en: 'Please clear your dues to place new orders.', ur: 'نئے آرڈر دینے کے لیے براہ کرم اپنی واجب الادا رقم ادا کریں۔' },
  order: { en: 'Order', ur: 'آرڈر' },
  payDues: { en: 'Pay dues', ur: 'واجب الادا رقم ادا کریں' },
  paying: { en: 'Paying...', ur: 'ادائیگی ہو رہی ہے…' },
  history: { en: 'Payment history', ur: 'ادائیگی کی تاریخ' },
  empty: { en: 'No payments yet.', ur: 'ابھی کوئی ادائیگی نہیں ہے۔' },
  payTitle: { en: 'Pay dues', ur: 'واجب الادا رقم ادا کریں' },
  cashOnDelivery: { en: 'Cash on Delivery', ur: 'کیش آن ڈیلیوری' },
  bankTransfer: { en: 'Bank Transfer', ur: 'بینک ٹرانسفر' },
  paymentRecorded: { en: 'Payment recorded', ur: 'ادائیگی درج ہو گئی' },
  paymentRecordedBody: { en: 'Your payment has been recorded and is awaiting verification.', ur: 'آپ کی ادائیگی درج کر لی گئی ہے اور تصدیق کا انتظار ہے۔' },
  paymentFailed: { en: 'Payment failed', ur: 'ادائیگی ناکام ہو گئی' },
  photoTooLarge: { en: 'The photo is too large. Please choose a smaller photo and try again.', ur: 'تصویر بہت بڑی ہے۔ براہ کرم چھوٹی تصویر منتخب کریں اور دوبارہ کوشش کریں۔' },
  uploadTimeout: { en: 'The upload timed out. Please try again.', ur: 'اپ لوڈ کا وقت ختم ہو گیا۔ براہ کرم دوبارہ کوشش کریں۔' },
};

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
function uploadErrorMessage(e: unknown, t: (entry: LangEntry) => string): string {
  const msg = e instanceof Error ? e.message : '';
  if (/failed: 413\b/.test(msg)) return t(STR.photoTooLarge);
  if (/Request timeout/.test(msg)) return t(STR.uploadTimeout);
  return friendlyErrorMessage(e, t(STR.paymentFailed));
}

export default function PaymentsScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [dues, setDues] = useState<Dues | null>(null);
  const [history, setHistory] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [payingId, setPayingId] = useState<string | null>(null);
  const styles = makeStyles(c);

  const load = useCallback(async () => {
    try {
      const [d, h] = await Promise.all([paymentDues(), paymentHistory()]);
      setDues(d);
      setHistory(h ?? []);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); } else { showPopup(t(STR_COMMON.error), friendlyErrorMessage(e)); }
    } finally {
      setLoading(false);
    }
  }, [t]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const payOrder = useCallback(async (orderId: string, method: 'cod' | 'bank_transfer', receipt?: UploadFile) => {
    setPayingId(orderId);
    try {
      await createPayment(orderId, method, receipt);
      showPopup(t(STR.paymentRecorded), t(STR.paymentRecordedBody));
      await load();
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); } else { showPopup(t(STR.paymentFailed), uploadErrorMessage(e, t)); }
    } finally {
      setPayingId(null);
    }
  }, [load, t]);

  const payWithReceipt = useCallback(async (orderId: string) => {
    const file = await pickImage();
    if (!file) return;
    await payOrder(orderId, 'bank_transfer', file);
  }, [payOrder]);

  const onPayPress = useCallback((orderId: string, amount: number) => {
    showPopup(
      t(STR.payTitle),
      `${t(STR.payTitle)} ${fmt(amount)}?`,
      [
        { text: t(STR.cashOnDelivery), onPress: () => { void payOrder(orderId, 'cod'); } },
        { text: t(STR.bankTransfer), onPress: () => { void payWithReceipt(orderId); } },
        { text: t(STR_COMMON.cancel), style: 'cancel' },
      ],
    );
  }, [payOrder, payWithReceipt, t]);

  return (
    <Screen title={t(STR.title)} subtitle={t(STR.subtitle)} backgroundColor={c.background}>
      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={c.greenText} /></View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          {dues && (dues.total_dues ?? 0) > 0 && (
            <Card style={[styles.card, { backgroundColor: c.accentTint }, styles.duesCard]}>
              <Text style={styles.duesTitle}>{t(STR.duesTitle)}</Text>
              <Text style={styles.duesAmount}>{fmt(dues.total_dues ?? 0)}</Text>
              <Text style={styles.duesHint}>
                {(dues.unpaid_orders ?? []).length} {(dues.unpaid_orders ?? []).length === 1 ? t(STR.unpaidOrder) : t(STR.unpaidOrders)}.
                {' '}{t(STR.duesHintEnd)}
              </Text>
              {(dues.unpaid_orders ?? []).map((o) => (
                <View key={o.order_id} style={styles.orderRow}>
                  <View style={styles.orderInfo}>
                    <Text style={styles.orderText}>{t(STR.order)} {String(o.order_id ?? '').slice(0, 8)}</Text>
                    <Text style={styles.orderDetail}>{fmt(o.total_amount ?? 0)} • {o.status}</Text>
                  </View>
                  <TouchableOpacity
                    style={[styles.payBtn, payingId === o.order_id && styles.payBtnDisabled]}
                    onPress={() => onPayPress(o.order_id, o.total_amount)}
                    disabled={payingId === o.order_id}
                  >
                    <Text style={styles.payBtnText}>{payingId === o.order_id ? t(STR.paying) : t(STR.payDues)}</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </Card>
          )}

          <Text style={styles.section}>{t(STR.history)}</Text>
          {history.map((p) => (
            <Card key={p.id} style={[styles.card, { backgroundColor: c.card }, styles.historyCard]}>
              <View style={styles.row}>
                <View style={styles.info}>
                  <Text style={styles.amount}>{fmt(p.amount ?? 0)}</Text>
                  <Text style={styles.detail}>{(p.method ?? '').replace('_', ' ').toUpperCase()} • {t(STR.order)} {String(p.order_id ?? '').slice(0, 8)}</Text>
                  <Text style={styles.detail}>{p.created_at ? new Date(p.created_at).toLocaleDateString('en-PK') : ''}</Text>
                </View>
                <Text style={[styles.status, { color: p.status === 'paid' || p.status === 'verified' ? c.greenText : c.yellowText }]}>
                  {p.status}
                </Text>
              </View>
            </Card>
          ))}
          {history.length === 0 && (
            <EmptyState title={t(STR.empty)} />
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    scroll: { paddingBottom: 32 },
    card: { marginBottom: 16, borderWidth: 1, borderColor: c.border },
    // History rows carry a green left edge over the green tint card.
    historyCard: { borderLeftWidth: 4, borderLeftColor: c.success },
    duesCard: { borderWidth: 2, borderColor: c.secondary },
    duesTitle: { fontSize: 15, fontWeight: '600', color: c.text },
    duesAmount: { fontSize: 32, color: c.redText, fontFamily: 'BricolageGrotesque_700Bold', marginTop: 4 },
    duesHint: { fontSize: 14, color: c.textMuted, marginTop: 8 },
    orderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.border },
    orderInfo: { flex: 1, marginRight: 12 },
    orderText: { fontSize: 15, fontWeight: '600', color: c.text },
    orderDetail: { fontSize: 13, color: c.textMuted, marginTop: 2 },
    // The Pay button is yellow with ink text (same
    // button language as everywhere); radius 8, never pill.
    payBtn: { backgroundColor: '#1a56c4', borderWidth: 2, borderColor: '#9db9ec', borderRadius: 12, paddingHorizontal: 18, paddingVertical: 10, minHeight: 44, justifyContent: 'center' },
    payBtnDisabled: { opacity: 0.6 },
    // Text on the filled yellow Pay button: ink; white on yellow
    // must never be used.
    payBtnText: { fontSize: 14, fontWeight: '800', color: '#ffffff' },
    section: { fontSize: 18, color: c.text, fontFamily: 'BricolageGrotesque_700Bold', marginTop: 16, marginBottom: 12 },
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    info: { flex: 1 },
    amount: { fontSize: 20, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
    detail: { fontSize: 13, color: c.textMuted, marginTop: 2 },
    status: { fontSize: 14, fontWeight: '700', textTransform: 'capitalize' },
    empty: { textAlign: 'center', color: c.textMuted, marginVertical: 24, fontSize: 15 },
  });
}
