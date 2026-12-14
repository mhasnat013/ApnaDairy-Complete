// REDESIGN v4 (2026-12-04): contrast rebuild — tinted summary band,
// tinted chips, bordered payment cards, designed empty-state panel.
// Logic, routes, service calls unchanged.
// Payments tab — total received + pending summary, filter chips
// (All / Received / Pending), and the payment history list.
// Tapping a payment opens its receipt detail screen.
// Real data via paymentService (GET /api/v1/farmer/payments).

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Screen } from '@shared/components/common/Screen';
import { FarmerBanner, FarmerThumb } from '@farmer/components/FarmerBits';
import { Card } from '@shared/components/common/Card';
import { StatCard } from '@shared/components/common/StatCard';
import { StatusBadge } from '@shared/components/common/StatusBadge';
import { ErrorRetry } from '@shared/components/common/ErrorRetry';
import { EmptyState } from '@shared/components/common/EmptyState';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import {
  PaymentRecord,
  PaymentSummary,
  getPayments,
  getSummary,
} from '@farmer/services/paymentService';

// Ink label on yellow fills (Google yellow #e2a93b) — same in both modes;
// the palette contract has no ink token, so this local const is the label colour.
const INK = '#14231a';


// User-visible strings (English + Urdu) for this screen.
const STR = {
  payments: { en: 'Payments', ur: 'ادائیگیاں' },
  totalReceived: { en: 'Total received', ur: 'کل وصول شدہ' },
  pending: { en: 'Pending', ur: 'زیر التوا' },
  history: { en: 'History', ur: 'تاریخ' },
  noPayments: { en: 'No payments', ur: 'کوئی ادائیگی نہیں' },
  noPaymentsMsg: { en: 'No payments found for this filter.', ur: 'اس فلٹر کے لیے کوئی ادائیگی نہیں ملی۔' },
  all: { en: 'All', ur: 'تمام' },
  received: { en: 'Received', ur: 'وصول شدہ' },
  partial: { en: 'Partially received', ur: 'جزوی طور پر موصول ہوئی' },
};

// Filter chip options on top of the history list (labels are STR keys).
type Filter = 'ALL' | 'PAID' | 'DUE';
const FILTERS: { key: Filter; labelKey: 'all' | 'received' | 'pending' }[] = [
  { key: 'ALL', labelKey: 'all' },
  { key: 'PAID', labelKey: 'received' },
  { key: 'DUE', labelKey: 'pending' },
];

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

// One payment card row: purchase ref, date, litres x rate, amount, status.
function PaymentCard({ payment }: { payment: PaymentRecord }): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  // Opens the receipt detail screen for this payment.
  const openDetail = useCallback(() => {
    router.push(`/payments/detail?id=${encodeURIComponent(payment.id)}`);
  }, [payment.id]);

  return (
    <Pressable onPress={openDetail} style={S.cardPress}>
      <Card style={S.card}>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 8 }}>
          <FarmerThumb kind="milk" size={52} seed={payment.id} />
          <Text style={[S.ref, { flex: 1 }]}>{payment.purchaseRef}</Text>
          <StatusBadge status={payment.status} label={statusLabel(payment.status, t)} />
        </View>
        <Text style={S.sub}>
          {payment.date} — {payment.managerName}
        </Text>
        <View style={S.rowDivider} />
        <View style={S.rowBetween}>
          <Text style={S.meta}>
            {payment.litres} L x Rs {payment.ratePerLitre}
            {payment.method ? ` — ${payment.method}` : ''}
          </Text>
          <Text style={S.amount}>Rs {formatRs(payment.amount)}</Text>
        </View>
      </Card>
    </Pressable>
  );
}

// Farmer Payments tab screen.
export default function FarmerPaymentsScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const [summary, setSummary] = useState<PaymentSummary | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Loads summary + history from the payment service.
  const load = useCallback(async () => {
    try {
      setError(null);
      const [s, list] = await Promise.all([getSummary(), getPayments()]);
      setSummary(s);
      setPayments(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Data could not be loaded. Please try again.');
    }
  }, []);

  // Initial load with a full-screen spinner.
  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  // Pull-to-refresh handler.
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  // Applies the selected filter chip to the history list.
  const filtered = useMemo(() => {
    if (filter === 'PAID') return payments.filter((p) => p.status === 'PAID');
    if (filter === 'DUE') return payments.filter((p) => p.status !== 'PAID');
    return payments;
  }, [payments, filter]);

  if (loading) {
    return (
      <Screen title={t(STR.payments)}>
        <View style={S.center}>
          <ActivityIndicator size="large" color={c.greenText} />
        </View>
      </Screen>
    );
  }

  if (error || !summary) {
    return (
      <Screen title={t(STR.payments)}>
        <ErrorRetry
          message={error ?? 'Data could not be loaded.'}
          onRetry={() => {
            setLoading(true);
            load().finally(() => setLoading(false));
          }}
        />
      </Screen>
    );
  }

  return (
    <Screen title={t(STR.payments)}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={S.list}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.fillBlue} />
        }
      >
        <FarmerBanner kind="shop" title={t(STR.payments)} height={120} />
        {/* Summary cards on a sand band: total received + pending */}
        <View style={S.summaryBand}>
          <View style={S.summaryRow}>
            <StatCard
              label={t(STR.totalReceived)}
              value={`Rs ${formatRs(summary.totalReceived)}`}
              caption="so far"
            />
            <StatCard
              label={t(STR.pending)}
              value={`Rs ${formatRs(summary.pending)}`}
              caption="still to be received"
            />
          </View>
        </View>

        {/* Filter chips */}
        <View style={S.chips}>
          {FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <Pressable
                key={f.key}
                onPress={() => setFilter(f.key)}
                style={[S.chip, active && S.chipActive]}
              >
                <Text style={[S.chipText, active && S.chipTextActive]}>{t(STR[f.labelKey])}</Text>
              </Pressable>
            );
          })}
        </View>

        {/* History section */}
        <View style={S.sectionBand}>
          <Text style={S.sectionTitle}>{t(STR.history)}</Text>
        </View>
        {filtered.length === 0 ? (
          <View style={S.emptyPanel}>
            <EmptyState title={t(STR.noPayments)} message={t(STR.noPaymentsMsg)} />
          </View>
        ) : (
          filtered.map((p) => <PaymentCard key={p.id} payment={p} />)
        )}
      </ScrollView>
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 48 },
  list: { paddingBottom: 24 },
  summaryBand: {
    backgroundColor: c.greenTint,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 20,
    padding: 6,
    marginBottom: 4,
  },
  summaryRow: { flexDirection: 'row', gap: 12, marginBottom: 4 },
  chips: { flexDirection: 'row', gap: 8, marginVertical: 12 },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 20,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.blueTint,
    borderWidth: 1,
    borderColor: c.line,
  },
  chipActive: { backgroundColor: c.fillYellow, borderColor: c.gYellow },
  chipText: { fontSize: 14, color: c.text, fontFamily: 'BricolageGrotesque_600SemiBold' },
  chipTextActive: { color: INK }, // ink on the yellow active chip
  // is 1.9:1 in dark mode; white on primary is 5.1:1 in both modes.
  sectionBand: {
    backgroundColor: c.yellowTint,
    borderLeftWidth: 4,
    borderLeftColor: c.gBlue,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 4,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 16,
    color: c.text,
    fontFamily: 'BricolageGrotesque_700Bold',
  },
  emptyPanel: {
    backgroundColor: c.blueTint,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 20,
    paddingVertical: 8,
  },
  card: { borderWidth: 1, borderColor: c.border },
  cardPress: { marginBottom: 12 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowDivider: { height: 1, backgroundColor: c.line, marginTop: 10, marginBottom: 10 },
  ref: { fontSize: 15, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
  sub: { fontSize: 12, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular', marginTop: 2 },
  meta: { fontSize: 13, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular' },
  amount: { fontSize: 20, color: c.greenText, fontFamily: 'BricolageGrotesque_800ExtraBold' },
});
