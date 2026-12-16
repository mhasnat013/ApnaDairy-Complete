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
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import {
  getDashboardSummary,
  getFarmerStats,
  type FarmerStats,
  type DashboardManager,
} from '@farmer/services/dashboardService';
import { AppButton } from '@shared/components/common/AppButton';
import { Card } from '@shared/components/common/Card';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { Logo } from '@shared/components/common/Logo';
import { FarmerBanner, FarmerIconDisc } from '@farmer/components/FarmerBits';
import { PictureImage } from '@shared/components/common/PictureImage';

// GOOGLE THEME: tinted cards (blue/green/yellow/red rotation), pure Google
// hues only as chips/borders, coloured text via *Text tokens on tints,
// c.white only on coloured fills (gradient hero). No white cards.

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
  farmer: { en: 'Farmer', ur: 'کسان' },
  notifications: { en: 'Notifications', ur: 'اطلاعات' },
  allTime: { en: 'all time', ur: 'کل عرصہ' },
  salesWord: { en: 'sales', ur: 'فروخت' },
  todayWord: { en: 'today', ur: 'آج' },
  allSales: { en: 'all sales', ur: 'تمام فروخت' },
  received: { en: 'received', ur: 'وصول شدہ' },
  pendingWord: { en: 'pending', ur: 'زیر التوا' },
};


// Formats a number with thousands separators for Rs values.
function formatRs(value: number | null | undefined): string {
  return `Rs ${(value ?? 0).toLocaleString('en-PK')}`;
}

// Local stat card: tinted background, pure-hue header chip, big number in
// the matching *Text token (never white text on a pure hue / tint).
function ColoredStatCard({
  label,
  value,
  sublines,
  backgroundColor,
  textColor,
  chipColor,
}: {
  label: string;
  value: string;
  sublines: string[];
  backgroundColor: string;
  textColor: string;
  chipColor: string;
}): React.JSX.Element {
  const { colors: c } = useTheme();
  const S = makeStyles(c);
  return (
    <View style={[S.statCard, { backgroundColor, borderColor: chipColor }]}>
      <View style={[S.statChip, { backgroundColor: chipColor }]} />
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
  const router = useRouter();
  const [stats, setStats] = useState<FarmerStats | null>(null);
  const [manager, setManager] = useState<DashboardManager | null>(null);
  const [farmerName, setFarmerName] = useState('');
  const [farmName, setFarmName] = useState('');
  const [verificationPending, setVerificationPending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Loads stats (real backend) and the profile summary.
  const loadData = useCallback(async () => {
    try {
      setError(null);
      const s = await getFarmerStats();
      const summary = await getDashboardSummary(s);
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
      setFarmName(summary.farmName);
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
      <SafeAreaView style={S.center}>
        <ActivityIndicator size="large" color={c.success} />
        <Text style={S.loadingText}>{t(STR.loading)}</Text>
      </SafeAreaView>
    );
  }

  // A failed load shows ONE dismissable error popup with retry; after
  // dismiss, a quiet inline retry stays — never a Try-again modal loop
  // (the old hardcoded-visible non-dismissable popup, 2026-12-16).
  if (!stats) {
    return (
      <ScrollView style={S.page} contentContainerStyle={S.content}>
        <ErrorPopup
          visible={!!error}
          message={error}
          onClose={() => setError(null)}
          onRetry={onRefresh}
        />
        {!error ? (
          <View style={S.center}>
            <Text style={S.loadingText}>Could not load data.</Text>
            <AppButton label="Try again" onPress={onRefresh} />
          </View>
        ) : null}
      </ScrollView>
    );
  }

  // Pending money = all revenue minus what has been received (backend returns
  // only these two fields, so the split is derived from real fields only).
  const pendingRs = Math.max(0, stats.total_revenue - stats.money_earned);

  return (
    <SafeAreaView style={S.page}>
    {/* Forest header: bottle logo + ApnaDairy + farm + bell (screenshot) */}
    <View style={S.header}>
      <Logo size={44} />
      <Text style={S.brand}>Apna<Text style={{ color: c.secondary }}>Dairy</Text></Text>
      <View style={S.headerLoc}>
        <Ionicons name="location" size={16} color={c.secondary} />
        <Text style={S.headerLocText} numberOfLines={1}>{farmName || t(STR.farmer)}</Text>
      </View>
      <Pressable onPress={() => router.push('/notifications' as never)} accessibilityRole="button" accessibilityLabel={t(STR.notifications)} hitSlop={8} style={S.bell}>
        <Ionicons name="notifications-outline" size={24} color={c.white} />
      </Pressable>
    </View>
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

      {/* Greeting on the blue gradient hero — white text on gradient blue. */}
      <FarmerBanner kind="farm" title={`${t(STR.hello)} ${farmerName || t(STR.farmer)}`} subtitle={farmName || undefined} height={168} />

      {/* Verification banner: shown until the SuperAdmin approves */}
      {verificationPending && (
        <View style={S.verifyBanner}>
          <Text style={S.verifyText}>{t(STR.verifyBanner)}</Text>
        </View>
      )}

      {/* Dashboard stat cards: one color each, big numbers, small sub-lines */}
      <View style={S.grid}>
        <View style={S.row}>
          <ColoredStatCard
            label={t(STR.totalMilk)}
            value={`${stats.total_milk_l} L`}
            sublines={[t(STR.allTime), `${stats.total_sales} ${t(STR.salesWord)}`]}
            backgroundColor={c.blueTint}
            textColor={c.blueText}
            chipColor={c.gBlue}
          />
          <ColoredStatCard
            label={t(STR.todaySale)}
            value={`${stats.today_milk_l} L`}
            sublines={[t(STR.todayWord)]}
            backgroundColor={c.greenTint}
            textColor={c.greenText}
            chipColor={c.gGreen}
          />
        </View>
        <View style={S.row}>
          <ColoredStatCard
            label={t(STR.totalRevenue)}
            value={formatRs(stats.total_revenue)}
            sublines={[t(STR.allSales)]}
            backgroundColor={c.yellowTint}
            textColor={c.yellowText}
            chipColor={c.gYellow}
          />
          <ColoredStatCard
            label={t(STR.moneyEarned)}
            value={formatRs(stats.money_earned)}
            sublines={[t(STR.received), `${t(STR.pendingWord)} ${formatRs(pendingRs)}`]}
            backgroundColor={c.greenTint}
            textColor={c.greenText}
            chipColor={c.gGreen}
          />
        </View>
      </View>

      {/* Quick actions — Google tint rotation: green sale / yellow offers /
          blue payments / red documents, pure-hue top edge, *Text labels. */}
      <Text style={S.sectionTitle}>{t(STR.quickActions)}</Text>
      <View style={S.quickGrid}>
        {(
          [
            { key: 'startSale', route: '/sales', bg: c.greenTint, fg: c.greenText, edge: c.gGreen, icon: 'water-outline' },
            { key: 'myOffers', route: '/milk/offers', bg: c.yellowTint, fg: c.yellowText, edge: c.gYellow, icon: 'pricetag-outline' },
            { key: 'payments', route: '/payments', bg: c.blueTint, fg: c.blueText, edge: c.gBlue, icon: 'wallet-outline' },
            { key: 'documents', route: '/documents', bg: c.redTint, fg: c.redText, edge: c.gRed, icon: 'document-text-outline' },
          ] as Array<{ key: 'startSale' | 'myOffers' | 'payments' | 'documents'; route: string; bg: string; fg: string; edge: string; icon: string }>
        ).map((a) => (
          <Pressable
            key={a.key}
            style={[S.quickCard, { backgroundColor: a.bg, borderTopColor: a.edge }]}
            onPress={() => router.push(a.route as never)}
          >
            <FarmerIconDisc name={a.icon} size={48} />
            <Text style={[S.quickLabel, { color: a.fg }]}>{t(STR[a.key])}</Text>
          </Pressable>
        ))}
      </View>

      {/* Registered manager card with a clear Call button */}
      {manager ? (
        <Card style={[S.managerCard, { backgroundColor: c.yellowTint }]}>
          <PictureImage uri={(manager as any).shop_photo_url ?? (manager as any).photo_url ?? (manager as any).image_url} kind="manager" seed={(manager as any).id ?? manager.shopName} label={manager.shopName} style={{ width: '100%', height: 140, borderRadius: 16, marginBottom: 12 }} />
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
        <Card style={[S.managerCard, { backgroundColor: c.redTint, borderColor: c.gRed }]}>
          <Text style={[S.noManagerText, { color: c.redText }]}>{t(STR.noManager)}</Text>
        </Card>
      )}

      {/* Full-width yellow deal button at the very end: pick a manager
          (AppButton yellow = fillYellow + ink label). */}
      <View style={S.selectWrap}>
        <AppButton label={t(STR.selectManager)} onPress={goToManagers} variant="yellow" />
      </View>
    </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  page: { flex: 1, backgroundColor: c.background },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.primaryDeep, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 3, borderBottomColor: c.secondary },
  brand: { fontSize: 22, color: c.white, fontFamily: 'BricolageGrotesque_800ExtraBold' },
  headerLoc: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4, justifyContent: 'center' },
  headerLocText: { fontSize: 14, color: c.white, fontFamily: 'BricolageGrotesque_600SemiBold', flexShrink: 1 },
  bell: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1.5, borderColor: c.secondary },
  content: { padding: 24, paddingBottom: 32 },
  center: { flex: 1, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' },
  loadingText: { fontSize: 14, color: c.textMuted, marginTop: 12, fontFamily: 'BricolageGrotesque_400Regular' },
  hero: {
    borderRadius: 24, paddingHorizontal: 20, paddingVertical: 18, marginBottom: 16,
    elevation: 3, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    borderWidth: 1, borderColor: c.gBlue,
  },
  hello: { fontSize: 14, color: c.white, fontFamily: 'BricolageGrotesque_400Regular' },
  name: { fontSize: 28, color: c.white, fontFamily: 'BricolageGrotesque_700Bold', marginTop: 2 },
  verifyBanner: {
    backgroundColor: c.yellowTint,
    borderWidth: 1,
    borderColor: c.gYellow,
    borderRadius: 20,
    padding: 18,
    marginBottom: 16,
  },
  verifyText: { fontSize: 14, color: c.text, fontFamily: 'BricolageGrotesque_600SemiBold', lineHeight: 22 },
  errorBanner: {
    backgroundColor: c.redTint,
    borderRadius: 20,
    padding: 18,
    marginBottom: 16,
  },
  errorText: { fontSize: 14, color: c.redText, fontFamily: 'BricolageGrotesque_600SemiBold', marginBottom: 12 },
  grid: { marginHorizontal: -6 },
  row: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  statCard: { flex: 1, margin: 6, borderRadius: 20, padding: 20, elevation: 3,
    borderWidth: 1,
    shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  statChip: { height: 8, width: 48, borderRadius: 4, marginBottom: 12 },
  statLabel: { fontSize: 13, fontFamily: 'BricolageGrotesque_600SemiBold' },
  statValue: {
    fontSize: 32,
    fontFamily: 'BricolageGrotesque_800ExtraBold',
    marginTop: 6,
  },
  statSub: { fontSize: 12, fontFamily: 'BricolageGrotesque_400Regular', marginTop: 4 },
  managerCard: { marginTop: 16, borderWidth: 1, borderColor: c.gYellow },
  managerAccent: {
    backgroundColor: c.gYellow,
    borderRadius: 4,
    height: 8,
    width: 64,
    marginBottom: 12,
  },
  managerLabel: { fontSize: 13, color: c.yellowText, fontFamily: 'BricolageGrotesque_600SemiBold' },
  managerShop: { fontSize: 22, color: c.text, fontFamily: 'BricolageGrotesque_700Bold', marginTop: 6 },
  managerLine: { fontSize: 16, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular', marginTop: 4 },
  callWrap: { marginTop: 16 },
  noManagerText: { fontSize: 14, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular', lineHeight: 22 },
  selectWrap: { marginTop: 20 },
  sectionTitle: { fontSize: 18, color: c.text, fontFamily: 'BricolageGrotesque_700Bold', marginTop: 20, marginBottom: 12 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  quickCard: {
    flexBasis: '47%', flexGrow: 1, borderRadius: 20,
    borderWidth: 1, borderColor: c.border, borderTopWidth: 4, paddingVertical: 18, paddingHorizontal: 16,
    alignItems: 'center', justifyContent: 'center', gap: 10,
  },
  quickLabel: { fontSize: 15, fontFamily: 'BricolageGrotesque_700Bold', textAlign: 'center' },
});
