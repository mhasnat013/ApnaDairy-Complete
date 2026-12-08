// REDESIGN v4 (2026-12-04): contrast rebuild — gradient hero band, amber
// secondary surfaces, tinted quick-action tiles. Logic, routes, service
// calls unchanged.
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
import { useGradient } from '../../../src/theme/gradient';
import { useLanguage } from '../../../src/i18n/LanguageContext';
import { ErrorPopup } from '../../../src/components/common/ErrorPopup';

// LOCAL TOKEN — hoisted: shared c.white token now lives in src/theme/colors.ts;
// as a shared `white` token: pure white text on coloured fills in BOTH
// modes. c.surface is white in light mode but deep green (#0f4d36) in dark
// mode, so it cannot be used as text on a green/amber fill (dark-mode
// contrast would be ~2:1). Everything below that sits on a coloured fill
// uses WHITE; text on a tint uses c.text / c.success / c.accentText.
const WHITE = '#ffffff'; // == c.white (theme token) — module-level StyleSheet cannot call useTheme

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

// Local colorful stat card: colored background, big number.
// `darkText` is for light fills (amber): dark-green text on amber is 6.0:1;
// white text on amber would be ~2.5:1 and must never be used.
function ColoredStatCard({
  label,
  value,
  sublines,
  backgroundColor,
  darkText = false,
}: {
  label: string;
  value: string;
  sublines: string[];
  backgroundColor: string;
  darkText?: boolean;
}): React.JSX.Element {
  const { colors: c } = useTheme();
  const S = makeStyles(c);
  const textColor = darkText ? c.primaryDeep : WHITE;
  return (
    <View style={[S.statCard, { backgroundColor }]}>
      <Text style={[S.statLabel, { color: textColor }]}>{label}</Text>
      <Text style={[S.statValue, { color: textColor }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{value}</Text>
      {sublines.map((line) => (
        <Text key={line} style={[S.statSub, { color: textColor }]}>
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
  const gradient = useGradient();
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
        <ActivityIndicator size="large" color={c.success} />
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

      {/* Greeting on a forest gradient band — the screen opens on colour,
          never on bare cream. White text on the gradient is 5.1:1+. */}
      <View style={[S.hero, gradient]}>
        <Text style={S.hello}>{t(STR.hello)}</Text>
        <Text style={S.name}>{farmerName || 'Farmer'}</Text>
      </View>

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
            backgroundColor={c.accent}
            darkText
          />
          <ColoredStatCard
            label={t(STR.moneyEarned)}
            value={formatRs(stats.money_earned)}
            sublines={['received', `pending ${formatRs(pendingRs)}`]}
            backgroundColor={c.primaryDeep}
          />
        </View>
      </View>

      {/* Quick actions — tinted tiles, not plain white: amber / sand /
          green-tint / sand, each with a visible border. */}
      <Text style={S.sectionTitle}>{t(STR.quickActions)}</Text>
      <View style={S.quickGrid}>
        {(
          [
            { key: 'startSale', route: '/sales', bg: c.amberTint },
            { key: 'myOffers', route: '/milk/offers', bg: c.successTint },
            { key: 'payments', route: '/payments', bg: c.surfaceAlt },
            { key: 'documents', route: '/documents', bg: c.surfaceAlt },
          ] as Array<{ key: 'startSale' | 'myOffers' | 'payments' | 'documents'; route: string; bg: string }>
        ).map((a) => (
          <Pressable
            key={a.key}
            style={[S.quickCard, { backgroundColor: a.bg }]}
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

      {/* Full-width AMBER button at the very end: pick a manager */}
      <View style={S.selectWrap}>
        <AppButton label={t(STR.selectManager)} onPress={goToManagers} variant="yellow" />
      </View>
    </ScrollView>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  page: { flex: 1, backgroundColor: c.background },
  content: { padding: 24, paddingBottom: 32 },
  center: { flex: 1, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' },
  loadingText: { fontSize: 14, color: c.textMuted, marginTop: 12, fontFamily: 'BricolageGrotesque_400Regular' },
  hero: {
    borderRadius: 24, paddingHorizontal: 20, paddingVertical: 18, marginBottom: 16,
    elevation: 3, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    // THEME 2026-12-09: light translucent gold border around the section card.
    borderWidth: 1, borderColor: c.sectionBorder,
  },
  hello: { fontSize: 14, color: c.chatTint, fontFamily: 'BricolageGrotesque_400Regular' },
  name: { fontSize: 28, color: WHITE, fontFamily: 'BricolageGrotesque_700Bold', marginTop: 2 },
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
    borderWidth: 1, borderColor: c.sectionBorder,
    shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  statLabel: { fontSize: 13, color: WHITE, fontFamily: 'BricolageGrotesque_400Regular' },
  statValue: {
    fontSize: 32,
    color: WHITE,
    fontFamily: 'BricolageGrotesque_800ExtraBold',
    marginTop: 6,
  },
  statSub: { fontSize: 12, color: WHITE, fontFamily: 'BricolageGrotesque_400Regular', marginTop: 4 },
  managerCard: { marginTop: 16, borderWidth: 1, borderColor: c.sectionBorder },
  managerAccent: {
    backgroundColor: c.accent,
    borderRadius: 4,
    height: 8,
    width: 64,
    marginBottom: 12,
  },
  // c.success reads on surface in both modes (5.1:1 light / 5.9:1 dark);
  // c.primary as text on the dark card is ~2:1 and must never be used.
  managerLabel: { fontSize: 13, color: c.success, fontFamily: 'BricolageGrotesque_600SemiBold' },
  managerShop: { fontSize: 22, color: c.text, fontFamily: 'BricolageGrotesque_700Bold', marginTop: 6 },
  managerLine: { fontSize: 16, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular', marginTop: 4 },
  callWrap: { marginTop: 16 },
  noManagerText: { fontSize: 14, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular', lineHeight: 22 },
  selectWrap: { marginTop: 20 },
  sectionTitle: { fontSize: 18, color: c.text, fontFamily: 'BricolageGrotesque_700Bold', marginTop: 20, marginBottom: 12 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  quickCard: {
    flexBasis: '47%', flexGrow: 1, backgroundColor: c.surface, borderRadius: 20,
    borderWidth: 1, borderColor: c.sectionBorder, paddingVertical: 18, paddingHorizontal: 16,
    alignItems: 'center', justifyContent: 'center',
  },
  quickLabel: { fontSize: 15, color: c.text, fontFamily: 'BricolageGrotesque_700Bold', textAlign: 'center' },
});
