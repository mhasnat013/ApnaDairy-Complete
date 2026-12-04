// REDESIGN v2 (2026-12-04): premium restyle — theme tokens via useTheme(),
// EN/UR strings via useLanguage(). Logic, routes, service calls unchanged.
// app/(tabs)/home/index.tsx
// Farmer Home tab — dashboard cards only.
// Four colorful stat cards (forest, deep gold, muted olive-teal, deep forest)
// with big numbers and small sub-lines, a verification banner while the
// SuperAdmin review is pending, the registered manager card with a real
// "Call manager" action, and a full-width "Select manager" outline button at
// the end that opens the Managers tab. No graphs, no lists. Ultra-simple
// layout for low-literacy farmers.
// Data: dashboardService.getFarmerStats() + getDashboardSummary() — real
// FastAPI endpoints, no mocks. Sub-lines use only fields the backend
// returns; anything unavailable is omitted, never invented.

import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  getDashboardSummary,
  getFarmerStats,
  type FarmerStats,
  type DashboardManager,
} from '../../../src/services/dashboardService';
import { AppButton } from '../../../src/components/common/AppButton';
import { Card } from '../../../src/components/common/Card';
import { useTheme } from '../../../src/theme/ThemeContext';
import { useLanguage } from '../../../src/i18n/LanguageContext';
import { ErrorPopup } from '../../../src/components/common/ErrorPopup';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  hello: { en: 'Hello,', ur: 'ہیلو،' },
  totalMilk: { en: 'Total milk sold', ur: 'کل فروخت شدہ دودھ' },
  todaySale: { en: 'Today\'s sale', ur: 'آج کی فروخت' },
  totalRevenue: { en: 'Total revenue', ur: 'کل آمدنی' },
  moneyEarned: { en: 'Money earned', ur: 'وصول شدہ رقم' },
  registeredManager: { en: 'Registered manager', ur: 'رجسٹرڈ مینیجر' },
  noManager: { en: 'No manager assigned yet — please contact the SuperAdmin.', ur: 'ابھی کوئی مینیجر مقرر نہیں ہے — براہ کرم سپر ایڈمن سے رابطہ کریں۔' },
  callManager: { en: 'Call manager', ur: 'مینجر کو کال کریں' },
  selectManager: { en: 'Select manager', ur: 'مینجر منتخب کریں' },
  verifyBanner: { en: 'Verification in progress — the SuperAdmin is reviewing your details.', ur: 'تصدیق جاری ہے — سپر ایڈمن آپ کی تفصیلات کا جائزہ لے رہا ہے۔' },
  loading: { en: 'Loading...', ur: 'لوڈ ہو رہا ہے…' },
  quickActions: { en: 'Quick actions', ur: 'فوری کارروائیاں' },
  startSale: { en: "Today's sale", ur: 'آج کی فروخت' },
  myOffers: { en: 'My offers', ur: 'میری آفرز' },
  payments: { en: 'Payments', ur: 'ادائیگیاں' },
  documents: { en: 'Documents', ur: 'دستاویزات' },
};


// Formats a number with thousands separators for Rs values.
function formatRs(value: number | null | undefined): string {
  return `Rs ${(value ?? 0).toLocaleString('en-PK')}`;
}

// Local colorful stat card: colored background, surface text, big number.
// StatCard (shared) is the shared cream card, so the colored variants live
// here in the screen's own styles. All four backgrounds are theme tokens.
function ColoredStatCard({
  label,
  value,
  sublines,
  backgroundColor,
}: {
  label: string;
  value: string;
  sublines: string[];
  backgroundColor: string;
}): React.JSX.Element {
  const { colors: c } = useTheme();
  const S = makeStyles(c);
  return (
    <View style={[S.statCard, { backgroundColor }]}>
      <Text style={S.statLabel}>{label}</Text>
      <Text style={S.statValue}>{value}</Text>
      {sublines.map((line) => (
        <Text key={line} style={S.statSub}>
          {line}
        </Text>
      ))}
    </View>
  );
}

// Farmer Home dashboard screen.
export default function FarmerHomeScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const router = useRouter();
  const [stats, setStats] = useState<FarmerStats | null>(null);
  const [manager, setManager] = useState<DashboardManager | null>(null);
  const [farmerName, setFarmerName] = useState('');
  const [verificationPending, setVerificationPending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Loads stats (real backend) and the profile summary.
  const loadData = useCallback(async () => {
    try {
      setError(null);
      const [s, summary] = await Promise.all([getFarmerStats(), getDashboardSummary()]);
      // Guard every numeric stat: a missing field must render as 0, never
      // as "null L" or "Rs NaN" in the cards below.
      setStats({
        ...s,
        total_milk_l: s.total_milk_l ?? 0,
        today_milk_l: s.today_milk_l ?? 0,
        total_revenue: s.total_revenue ?? 0,
        money_earned: s.money_earned ?? 0,
        total_sales: s.total_sales ?? 0,
      });
      setManager(s.registered_manager ? summary.manager : null);
      setFarmerName(summary.farmerName);
      setVerificationPending(summary.verificationStatus !== 'APPROVED');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load data. Please try again.');
    }
  }, []);

  // Initial load with a full-screen spinner.
  useEffect(() => {
    loadData().finally(() => setLoading(false));
  }, [loadData]);

  // Pull-to-refresh handler.
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  }, [loadData]);

  // Opens the phone dialer with the manager's number (real action).
  const callManager = useCallback(() => {
    if (manager) {
      Linking.openURL(`tel:${manager.phone}`).catch(() => {
        setError('Could not open the phone dialer.');
      });
    }
  }, [manager]);

  // Opens the Managers tab where the farmer picks one manager.
  const goToManagers = useCallback(() => {
    router.push('/(tabs)/managers');
  }, [router]);

  if (loading) {
    return (
      <View style={S.center}>
        <ActivityIndicator size="large" color={c.primary} />
        <Text style={S.loadingText}>{t(STR.loading)}</Text>
      </View>
    );
  }

  // A failed load must show the error with a retry, never spin forever.
  if (!stats) {
    return (
      <ScrollView style={S.page} contentContainerStyle={S.content}>
        <ErrorPopup
          visible
          message={error ?? 'Could not load data. Please try again.'}
          onClose={() => setError(null)}
          onRetry={onRefresh}
          dismissable={false}
        />
      </ScrollView>
    );
  }

  // Pending money = all revenue minus what has been received (backend returns
  // only these two fields, so the split is derived from real fields only).
  const pendingRs = Math.max(0, stats.total_revenue - stats.money_earned);

  return (
    <ScrollView
      style={S.page}
      contentContainerStyle={S.content}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.primary} />
      }
    >
      <ErrorPopup
        visible={!!error}
        message={error}
        onClose={() => setError(null)}
        onRetry={onRefresh}
      />

      {/* Simple greeting */}
      <Text style={S.hello}>{t(STR.hello)}</Text>
      <Text style={S.name}>{farmerName || 'Farmer'}</Text>

      {/* Verification banner: shown until the SuperAdmin approves */}
      {verificationPending && (
        <View style={S.verifyBanner}>
          <Text style={S.verifyText}>
            Verification in progress — the SuperAdmin is reviewing your details.
          </Text>
        </View>
      )}

      {/* Dashboard stat cards: one color each, big numbers, small sub-lines */}
      <View style={S.grid}>
        <View style={S.row}>
          <ColoredStatCard
            label={t(STR.totalMilk)}
            value={`${stats.total_milk_l} L`}
            sublines={['all time', `${stats.total_sales} sales`]}
            backgroundColor={c.primary}
          />
          <ColoredStatCard
            label={t(STR.todaySale)}
            value={`${stats.today_milk_l} L`}
            sublines={['today']}
            backgroundColor={c.gradientStart}
          />
        </View>
        <View style={S.row}>
          <ColoredStatCard
            label={t(STR.totalRevenue)}
            value={formatRs(stats.total_revenue)}
            sublines={['all sales']}
            backgroundColor={c.amberDark}
          />
          <ColoredStatCard
            label={t(STR.moneyEarned)}
            value={formatRs(stats.money_earned)}
            sublines={['received', `pending ${formatRs(pendingRs)}`]}
            backgroundColor={c.primaryDeep}
          />
        </View>
      </View>

      {/* Quick actions */}
      <Text style={S.sectionTitle}>{t(STR.quickActions)}</Text>
      <View style={S.quickGrid}>
        {(
          [
            { key: 'startSale', route: '/sales' },
            { key: 'myOffers', route: '/milk/offers' },
            { key: 'payments', route: '/payments' },
            { key: 'documents', route: '/documents' },
          ] as Array<{ key: 'startSale' | 'myOffers' | 'payments' | 'documents'; route: string }>
        ).map((a) => (
          <Pressable
            key={a.key}
            style={S.quickCard}
            onPress={() => router.push(a.route as never)}
          >
            <Text style={S.quickLabel}>{t(STR[a.key])}</Text>
          </Pressable>
        ))}
      </View>

      {/* Registered manager card with a clear Call button */}
      {manager ? (
        <Card style={S.managerCard}>
          <View style={S.managerAccent} />
          <Text style={S.managerLabel}>{t(STR.registeredManager)}</Text>
          <Text style={S.managerShop}>{manager.shopName}</Text>
          <Text style={S.managerLine}>{manager.name}</Text>
          <Text style={S.managerLine}>{manager.phone}</Text>
          <View style={S.callWrap}>
            <AppButton label={t(STR.callManager)} onPress={callManager} />
          </View>
        </Card>
      ) : (
        <Card style={S.managerCard}>
          <Text style={S.noManagerText}>
            No manager assigned yet — please contact the SuperAdmin.
          </Text>
        </Card>
      )}

      {/* Full-width outline button at the very end: pick a manager */}
      <View style={S.selectWrap}>
        <AppButton label={t(STR.selectManager)} onPress={goToManagers} variant="outline" />
      </View>
    </ScrollView>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  page: { flex: 1, backgroundColor: c.background },
  content: { padding: 24, paddingBottom: 32 },
  center: { flex: 1, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' },
  loadingText: { fontSize: 14, color: c.textMuted, marginTop: 12, fontFamily: 'BricolageGrotesque_400Regular' },
  hello: { fontSize: 14, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular' },
  name: { fontSize: 28, color: c.text, fontFamily: 'BricolageGrotesque_700Bold', marginBottom: 20 },
  verifyBanner: {
    backgroundColor: c.amberTint,
    borderWidth: 1,
    borderColor: c.accent,
    borderRadius: 20,
    padding: 18,
    marginBottom: 16,
  },
  verifyText: { fontSize: 14, color: c.text, fontFamily: 'BricolageGrotesque_600SemiBold', lineHeight: 22 },
  errorBanner: {
    backgroundColor: c.dangerTint,
    borderRadius: 20,
    padding: 18,
    marginBottom: 16,
  },
  errorText: { fontSize: 14, color: c.text, fontFamily: 'BricolageGrotesque_600SemiBold', marginBottom: 12 },
  grid: { marginHorizontal: -6 },
  row: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  statCard: { flex: 1, margin: 6, borderRadius: 24, padding: 20, elevation: 3,
    shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  statLabel: { fontSize: 13, color: c.surface, opacity: 0.85, fontFamily: 'BricolageGrotesque_400Regular' },
  statValue: {
    fontSize: 32,
    color: c.surface,
    fontFamily: 'BricolageGrotesque_800ExtraBold',
    marginTop: 6,
  },
  statSub: { fontSize: 12, color: c.surface, opacity: 0.85, fontFamily: 'BricolageGrotesque_400Regular', marginTop: 4 },
  managerCard: { marginTop: 16, borderWidth: 2, borderColor: c.primary },
  managerAccent: {
    backgroundColor: c.crimson,
    borderRadius: 4,
    height: 8,
    width: 64,
    marginBottom: 12,
  },
  managerLabel: { fontSize: 13, color: c.primary, fontFamily: 'BricolageGrotesque_600SemiBold' },
  managerShop: { fontSize: 22, color: c.text, fontFamily: 'BricolageGrotesque_700Bold', marginTop: 6 },
  managerLine: { fontSize: 16, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular', marginTop: 4 },
  callWrap: { marginTop: 16 },
  noManagerText: { fontSize: 14, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular', lineHeight: 22 },
  selectWrap: { marginTop: 20 },
  sectionTitle: { fontSize: 18, color: c.text, fontFamily: 'BricolageGrotesque_700Bold', marginTop: 20, marginBottom: 12 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  quickCard: {
    flexBasis: '47%', flexGrow: 1, backgroundColor: c.surface, borderRadius: 20,
    borderWidth: 1, borderColor: c.border, paddingVertical: 18, paddingHorizontal: 16,
    alignItems: 'center', justifyContent: 'center',
  },
  quickLabel: { fontSize: 15, color: c.primary, fontFamily: 'BricolageGrotesque_700Bold', textAlign: 'center' },
});
