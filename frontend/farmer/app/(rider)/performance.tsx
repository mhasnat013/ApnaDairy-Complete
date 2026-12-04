// Rider Performance — orders collected vs remaining, from REAL backend data.
// Delivered order value is the sum of real order totals on delivered rides.
// It is NOT rider pay: no rider payout/commission rule exists yet, so no
// earnings figure is invented or shown as earnings.
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useTheme } from '../../src/theme/ThemeContext';
import { useLanguage } from '../../src/i18n/LanguageContext';
import { ErrorPopup } from '../../src/components/common/ErrorPopup';
import { EmptyState } from '../../src/components/common/EmptyState';
import { RideCard } from '../../src/components/rider/RideCard';
import {
  getRiderPerformance,
  listRides,
  type RiderPerformance,
  type RiderRide,
} from '../../src/services/riderService';
import { clearSession } from '../../src/api/client';

const STR = {
  title: { en: 'Performance', ur: 'کارکردگی' },
  subtitle: { en: 'Your deliveries, from real orders only', ur: 'آپ کی ڈیلیوریاں، صرف اصلی آرڈرز سے' },
  delivered: { en: 'Delivered', ur: 'ڈیلیور شدہ' },
  active: { en: 'Active', ur: 'جاری' },
  cancelled: { en: 'Cancelled', ur: 'منسوخ شدہ' },
  available: { en: 'Available now', ur: 'اب دستیاب' },
  orderValue: { en: 'Order value delivered', ur: 'ڈیلیور شدہ آرڈر کی مالیت' },
  orderValueNote: { en: 'Total value of orders you delivered. Rider pay is not set yet.', ur: 'آپ کے ڈیلیور کردہ آرڈرز کی کل مالیت۔ رائیڈر کی تنخواہ ابھی طے نہیں ہوئی۔' },
  history: { en: 'Ride history', ur: 'رائیڈ کی تاریخ' },
  noHistory: { en: 'No rides yet', ur: 'ابھی کوئی رائیڈ نہیں ہے' },
  noHistoryBody: { en: 'Your delivered and cancelled rides will appear here.', ur: 'آپ کی ڈیلیور اور منسوخ شدہ رائیڈز یہاں نظر آئیں گی۔' },
  failedLoad: { en: 'Performance could not be loaded.', ur: 'کارکردگی لوڈ نہیں ہو سکی۔' },
};

function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

function StatCard({ label, value, color }: { label: string; value: string; color: string }) {
  const { colors: c } = useTheme();
  return (
    <View
      style={{
        flex: 1, backgroundColor: c.surface, borderColor: c.border, borderWidth: 1,
        borderRadius: 20, padding: 14, alignItems: 'center',
      }}
    >
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 22, color }}>{value}</Text>
      <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginTop: 4, textAlign: 'center' }}>
        {label}
      </Text>
    </View>
  );
}

export default function RiderPerformanceScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [perf, setPerf] = useState<RiderPerformance | null>(null);
  const [history, setHistory] = useState<RiderRide[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const [p, rides] = await Promise.all([getRiderPerformance(), listRides()]);
      setPerf(p);
      setHistory(rides);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(e instanceof Error ? e.message : t(STR.failedLoad));
    }
  }, [t]);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={c.primary} />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.primary} />}
    >
      <ErrorPopup message={error} visible={!!error} onClose={() => setError(null)} />
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 24, color: c.text }}>
        {t(STR.title)}
      </Text>
      <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 2 }}>
        {t(STR.subtitle)}
      </Text>

      <View style={{ flexDirection: 'row', gap: 12, marginTop: 16 }}>
        <StatCard label={t(STR.delivered)} value={String(perf?.delivered_count ?? 0)} color={c.primary} />
        <StatCard label={t(STR.active)} value={String(perf?.active_count ?? 0)} color={c.accentText} />
      </View>
      <View style={{ flexDirection: 'row', gap: 12, marginTop: 12 }}>
        <StatCard label={t(STR.cancelled)} value={String(perf?.cancelled_count ?? 0)} color={c.danger} />
        <StatCard label={t(STR.available)} value={String(perf?.available_count ?? 0)} color={c.text} />
      </View>

      <View style={{ backgroundColor: c.surface, borderColor: c.border, borderWidth: 1, borderRadius: 20, padding: 16, marginTop: 12 }}>
        <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted }}>
          {t(STR.orderValue)}
        </Text>
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 24, color: c.text, marginTop: 4 }}>
          Rs {perf?.delivered_order_value ?? 0}
        </Text>
        <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginTop: 4 }}>
          {t(STR.orderValueNote)}
        </Text>
      </View>

      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 18, color: c.text, marginTop: 20, marginBottom: 10 }}>
        {t(STR.history)}
      </Text>
      {history.length === 0 ? (
        <EmptyState title={t(STR.noHistory)} message={t(STR.noHistoryBody)} />
      ) : (
        history.map((ride) => (
          <RideCard
            key={ride.id}
            item={ride}
            actionLabel="open"
            onAction={() => router.push({ pathname: '/(rider)/navigation', params: { rideId: ride.id } })}
          />
        ))
      )}
    </ScrollView>
  );
}
