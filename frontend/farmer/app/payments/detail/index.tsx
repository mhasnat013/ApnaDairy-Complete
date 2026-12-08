// REDESIGN v4 (2026-12-04): contrast rebuild — bordered cards, tinted
// back button, bordered pending note. Logic, routes, service calls unchanged.
// Payment detail screen — one payment's full receipt: purchase ref,
// manager, date, litres, rate per litre, total amount, method, and a
// 3-step status timeline (Purchase > Payment in progress > Received).
// Real data via paymentService.getPayment(id).

import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Screen } from '../../../src/components/common/Screen';
import { Card } from '../../../src/components/common/Card';
import { StatusBadge } from '../../../src/components/common/StatusBadge';
import { ErrorRetry } from '../../../src/components/common/ErrorRetry';
import { useTheme } from '../../../src/theme/ThemeContext';
import { useLanguage } from '../../../src/i18n/LanguageContext';
import { PaymentRecord, getPayment } from '../../../src/services/paymentService';

// LOCAL TOKEN — hoisted: shared c.white token now lives in src/theme/colors.ts;
// as a shared `white` token: pure white text on coloured fills in BOTH
// modes. c.surface is white in light mode but deep green (#0f4d36) in dark
// mode, and c.background is near-white in light but deep green in dark,
// so neither can be used as text on a green fill.
const WHITE = '#ffffff'; // == c.white (theme token) — module-level StyleSheet cannot call useTheme

// User-visible strings (English + Urdu) for this screen.
const STR = {
  paymentDetail: { en: 'Payment detail', ur: 'ادائیگی کی تفصیل' },
  status: { en: 'Status', ur: 'صورتحال' },
  totalAmount: { en: 'Total amount', ur: 'کل رقم' },
  purchaseConfirmed: { en: 'Purchase confirmed', ur: 'خریداری کی تصدیق ہو گئی' },
  paymentProgress: { en: 'Payment in progress', ur: 'ادائیگی جاری ہے' },
  amountReceived: { en: 'Amount received', ur: 'رقم موصول ہو گئی' },
  pendingNote: { en: 'Payment will arrive soon — the manager has confirmed the purchase.', ur: 'ادائیگی جلد پہنچ جائے گی — مینیجر نے خریداری کی تصدیق کر دی ہے۔' },
  manager: { en: 'Manager', ur: 'مینجر' },
  date: { en: 'Date', ur: 'تاریخ' },
  milk: { en: 'Milk', ur: 'دودھ' },
  rate: { en: 'Rate', ur: 'قیمت' },
  method: { en: 'Method', ur: 'طریقہ' },
  received: { en: 'Received', ur: 'وصول شدہ' },
  pending: { en: 'Pending', ur: 'زیر التوا' },
  partial: { en: 'Partially received', ur: 'جزوی طور پر موصول ہوئی' },
};


// Formats a number with thousands separators for Rs values.
function formatRs(value: number): string {
  return value.toLocaleString('en-PK');
}

// Label for a payment status.
function statusLabel(status: PaymentRecord['status'], t: (e: { en: string; ur: string }) => string): string {
  if (status === 'PAID') return t(STR.received);
  if (status === 'PENDING') return t(STR.pending);
  return t(STR.partial);
}

// One row of the detail card: sage label, ink value.
function DetailRow({ label, value }: { label: string; value: string }): React.JSX.Element {
  const { colors: c } = useTheme();
  const S = makeStyles(c);
  return (
    <View style={S.row}>
      <Text style={S.label}>{label}</Text>
      <Text style={S.value}>{value}</Text>
    </View>
  );
}

// Timeline step visual state.
type StepState = 'done' | 'current' | 'todo';

// One step of the 3-step payment timeline.
function TimelineStep({
  label,
  state,
  isLast,
}: {
  label: string;
  state: StepState;
  isLast: boolean;
}): React.JSX.Element {
  const { colors: c } = useTheme();
  const S = makeStyles(c);
  const dotColor =
    state === 'done' ? c.primary : state === 'current' ? c.accent : c.line;
  return (
    <View style={S.step}>
      <View style={S.stepDotWrap}>
        <View style={[S.stepDot, { backgroundColor: dotColor }]}>
          {state === 'done' && <Text style={S.stepCheck}>✓</Text>}
        </View>
        {!isLast && <View style={S.stepLine} />}
      </View>
      <Text style={[S.stepLabel, state === 'todo' && S.stepLabelTodo]}>{label}</Text>
    </View>
  );
}

// Payment detail screen.
export default function PaymentDetailScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const { id } = useLocalSearchParams<{ id: string }>();
  const [payment, setPayment] = useState<PaymentRecord | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Loads the payment by the id passed in the route params.
  const load = useCallback(async () => {
    try {
      setError(null);
      setPayment(await getPayment(id ?? ''));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'This payment could not be loaded.');
    }
  }, [id]);

  // Initial load with a full-screen spinner.
  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  if (loading) {
    return (
      <Screen>
        <View style={S.center}>
          <ActivityIndicator size="large" color={c.success} />
        </View>
      </Screen>
    );
  }

  if (error || !payment) {
    return (
      <Screen>
        <ErrorRetry
          message={error ?? 'This payment was not found.'}
          onRetry={() => {
            setLoading(true);
            load().finally(() => setLoading(false));
          }}
        />
      </Screen>
    );
  }

  // Derives the 3-step timeline states from the payment status.
  const inProgressState: StepState = payment.status === 'PENDING' ? 'current' : 'done';
  const receivedState: StepState =
    payment.status === 'PAID' ? 'done' : payment.status === 'PARTIALLY_PAID' ? 'current' : 'todo';

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={S.list}>
        {/* Back + title */}
        <View style={S.headerRow}>
          <Pressable onPress={() => router.back()} style={S.backBtn}>
            <Text style={S.backArrow}>←</Text>
          </Pressable>
          <Text style={S.title}>{t(STR.paymentDetail)}</Text>
        </View>

        {/* Detail card */}
        <Card style={S.card}>
          <View style={S.refRow}>
            <Text style={S.ref}>{payment.purchaseRef}</Text>
            <StatusBadge status={payment.status} label={statusLabel(payment.status, t)} />
          </View>
          <DetailRow label={t(STR.manager)} value={payment.managerName} />
          <DetailRow label={t(STR.date)} value={payment.date} />
          <DetailRow label={t(STR.milk)} value={`${payment.litres} L`} />
          <DetailRow label={t(STR.rate)} value={`Rs ${payment.ratePerLitre} / L`} />
          <DetailRow label={t(STR.method)} value={payment.method} />
          <View style={S.divider} />
          <Text style={S.totalLabel}>{t(STR.totalAmount)}</Text>
          <Text style={S.total}>Rs {formatRs(payment.amount)}</Text>
        </Card>

        {/* Status timeline */}
        <Card style={S.card}>
          <Text style={S.cardTitle}>{t(STR.status)}</Text>
          <TimelineStep label={t(STR.purchaseConfirmed)} state="done" isLast={false} />
          <TimelineStep label={t(STR.paymentProgress)} state={inProgressState} isLast={false} />
          <TimelineStep label={t(STR.amountReceived)} state={receivedState} isLast={true} />
        </Card>

        {/* Pending note: reassurance while waiting */}
        {payment.status === 'PENDING' && (
          <View style={S.note}>
            <Text style={S.noteText}>
              Payment will arrive soon — the manager has confirmed the purchase.
            </Text>
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 48 },
  list: { paddingBottom: 24 },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.surfaceAlt,
    borderWidth: 1,
    borderColor: c.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backArrow: { fontSize: 22, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
  title: {
    fontSize: 22,
    color: c.text,
    fontFamily: 'BricolageGrotesque_700Bold',
    marginLeft: 4,
  },
  card: {
    marginBottom: 12, borderWidth: 1, borderColor: c.border,
    shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 }, elevation: 1,
  },
  refRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  ref: { fontSize: 18, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  label: { fontSize: 14, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular' },
  value: { fontSize: 15, color: c.text, fontFamily: 'BricolageGrotesque_600SemiBold' },
  divider: { height: 1, backgroundColor: c.line, marginVertical: 8 },
  totalLabel: { fontSize: 13, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular' },
  total: { fontSize: 40, color: c.success, fontFamily: 'BricolageGrotesque_800ExtraBold' },
  cardTitle: {
    fontSize: 17,
    color: c.text,
    fontFamily: 'BricolageGrotesque_700Bold',
    marginBottom: 16,
  },
  step: { flexDirection: 'row' },
  stepDotWrap: { alignItems: 'center', marginRight: 12 },
  stepDot: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  stepCheck: { fontSize: 14, color: WHITE, fontFamily: 'BricolageGrotesque_700Bold' },
  stepLine: { width: 3, flex: 1, backgroundColor: c.line, marginVertical: 4, borderRadius: 2 },
  stepLabel: {
    fontSize: 15,
    color: c.text,
    fontFamily: 'BricolageGrotesque_600SemiBold',
    paddingBottom: 18,
    paddingTop: 2,
  },
  stepLabelTodo: { color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular' },
  note: {
    backgroundColor: c.amberTint,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: c.border,
    borderLeftWidth: 4,
    borderLeftColor: c.accent,
  },
  noteText: { fontSize: 14, color: c.text, fontFamily: 'BricolageGrotesque_600SemiBold', lineHeight: 20 },
});
