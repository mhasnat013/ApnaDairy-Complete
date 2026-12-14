// REDESIGN v4 (2026-12-04): contrast rebuild — tinted section bands,
// bordered cards, amber offer cards, designed empty-state panels.
// Logic, routes, service calls unchanged.
// Milk tab home: "My milk sales" list (sales/collections from the
// manager-driven daily flow) + "My offers" list (offers awaiting the farmer's
// decision). Tap a sale -> /milk/request-detail, tap an offer -> /milk/offer-detail.
// The offer row is a big one-tap target that opens the accept/refuse screen.
// Note: the daily sale is started by the area manager (v2 spec) — there is no
// farmer-initiated "new request" action in this build.
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { shouldRefetch } from '@shared/utils/focusCache';
import { Screen } from '@shared/components/common/Screen';
import { Card } from '@shared/components/common/Card';
import { AppButton } from '@shared/components/common/AppButton';
import { StatusBadge } from '@shared/components/common/StatusBadge';
import { EmptyState } from '@shared/components/common/EmptyState';
import { ErrorRetry } from '@shared/components/common/ErrorRetry';
import { FarmerBanner, FarmerThumb } from '@farmer/components/FarmerBits';
import { aiDecisionLabel } from '@farmer/components/AiDecision';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import type { MilkRequest } from '@farmer/types/farmerModels';
import * as milkService from '@farmer/services/milkService';
import { listSales, type SaleRecord } from '@farmer/services/salesService';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  milk: { en: 'Milk', ur: 'دودھ' },
  sellMilk: { en: 'Sell your milk', ur: 'اپنا دودھ بیچیں' },
  mySales: { en: 'My milk sales (collection history)', ur: 'میری دودھ کی فروخت (کلیکشن کی تاریخ)' },
  payments: { en: 'Payments / billing', ur: 'ادائیگیاں / بلنگ' },
  payment: { en: 'Payment', ur: 'ادائیگی' },
  myOffers: { en: 'My offers', ur: 'میری آفرز' },
  noSales: { en: 'No milk sales yet', ur: 'ابھی تک کوئی دودھ فروخت نہیں ہوا' },
  noSalesMsg: { en: 'Take your milk to your manager — they will test it and send you an offer here.', ur: 'اپنا دودھ اپنے مینیجر کے پاس لے جائیں — وہ اس کی جانچ کر کے یہاں آفر بھیجیں گے۔' },
  noOffers: { en: 'No offers waiting', ur: 'کوئی آفر منتظر نہیں' },
  noOffersMsg: { en: 'New price offers from your manager will appear here.', ur: 'آپ کے مینیجر کی نئی قیمت کی آفرز یہاں نظر آئیں گی۔' },
  viewAll: { en: 'View all offers', ur: 'تمام آفرز دیکھیں' },
  tapDetails: { en: 'Tap to view details', ur: 'تفصیل دیکھنے کے لیے تھپتھپائیں' },
  tapDecide: { en: 'Tap to accept or refuse', ur: 'قبول یا مسترد کرنے کے لیے تھپتھپائیں' },
  pricePending: { en: 'Price pending', ur: 'قیمت زیر التوا' },
  awaiting: { en: 'Awaiting decision', ur: 'فیصلے کا انتظار' },
  yourManager: { en: 'Your manager', ur: 'آپ کا مینیجر' },
  total: { en: 'Total', ur: 'کل' },
};


/** Formats an ISO date string into a short readable date. */
function formatDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-PK', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Formats a number as "Rs 3,700". */
function formatRs(n: number): string {
  return 'Rs ' + n.toLocaleString('en-PK', { maximumFractionDigits: 1 });
}

/** Display label for each milk request status. */
function requestStatusLabel(s: MilkRequest['status'], t: (e: { en: string; ur: string }) => string): string {
  const map: Record<MilkRequest['status'], { en: string; ur: string }> = {
    SENT: { en: 'Sent', ur: 'بھیج دی گئی' },
    VIEWED: { en: 'Viewed', ur: 'دیکھ لی گئی' },
    TESTING: { en: 'Testing', ur: 'جانچ جاری ہے' },
    OFFERED: { en: 'Offer received', ur: 'آفر موصول ہو گئی' },
    CLOSED: { en: 'Closed', ur: 'بند ہو گئی' },
  };
  return t(map[s]);
}

/** Milk tab home screen. */
export default function MilkTab() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const router = useRouter();
  const [requests, setRequests] = useState<MilkRequest[]>([]);
  const [offers, setOffers] = useState<SaleRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Loads the farmer's milk requests and the offers awaiting a decision.
  const load = useCallback(async () => {
    try {
      setError(null);
      const [reqs, sales] = await Promise.all([milkService.getRequests(), listSales()]);
      setRequests(reqs);
      // The tab preview shows only offers waiting for the farmer's decision.
      setOffers(sales.filter((s: SaleRecord) => s.status === 'offered'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Data could not be loaded. Please try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Reload when the tab gains focus (skipped if fetched <30s ago).
  useFocusEffect(useCallback(() => { if (shouldRefetch('milk')) load(); else setLoading(false); }, [load]));

  /** Pull-to-refresh handler (always reloads). */
  const onRefresh = () => {
    shouldRefetch('milk', true);
    setRefreshing(true);
    load();
  };

  if (loading) {
    return (
      <Screen hideBack title={t(STR.milk)} subtitle={t(STR.sellMilk)}>
        <View style={S.center}><ActivityIndicator size="large" color={c.success} /></View>
      </Screen>
    );
  }

  return (
    <Screen hideBack title={t(STR.milk)} subtitle={t(STR.sellMilk)}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={S.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[c.primary]} />}
      >
        <FarmerBanner kind="milk" title={t(STR.mySales)} subtitle={t(STR.sellMilk)} height={120} />
        {error ? (
          <ErrorRetry message={error} onRetry={load} />
        ) : (
          <>
            {/* GOOGLE THEME: sales = blue identity, offers = yellow deal. */}
            <View style={[S.sectionBand, { backgroundColor: c.blueTint, borderLeftColor: c.gBlue }]}>
              <Text style={[S.sectionTitle, { color: c.blueText }]}>{t(STR.mySales)}</Text>
            </View>
            {requests.length === 0 ? (
              <View style={[S.emptyPanel, { backgroundColor: c.blueTint }]}>
                <EmptyState
                  title={t(STR.noSales)}
                  message={t(STR.noSalesMsg)}
                />
              </View>
            ) : (
              requests.map((r, ri) => (
                <Pressable key={r.id} onPress={() => router.push(`/milk/request-detail?id=${r.id}`)}>
                  <Card style={[S.card, { backgroundColor: c.blueTint }]}>
                    <View style={S.thumbRow}><FarmerThumb kind="milk" size={56} seed={r.id} index={ri} /><View style={{flex:1}}>
                    <View style={S.rowTop}>
                      <Text style={S.litres}>{r.litres} L</Text>
                      <StatusBadge status={r.status} label={requestStatusLabel(r.status, t)} />
                    </View>
                    <Text style={S.sub}>{[r.managerName, formatDate(r.createdAt)].filter(Boolean).join(' · ')}</Text>
                    {r.aiDecision ? <Text style={[S.hint, { color: c.blueText }]}>{aiDecisionLabel(r.aiDecision, t)}</Text> : null}
                    {r.totalAmount != null ? <Text style={S.sub}>{t(STR.total)}: {formatRs(r.totalAmount)}{r.payment ? ` · ${t(STR.payment)}: ${r.payment}` : ''}</Text> : null}
                    <Text style={[S.hint, { color: c.blueText }]}>{t(STR.tapDetails)}</Text>
                    </View></View>
                  </Card>
                </Pressable>
              ))
            )}

            <View style={[S.sectionBand, { backgroundColor: c.yellowTint, borderLeftColor: c.gYellow }]}>
              <Text style={[S.sectionTitle, { color: c.yellowText }]}>{t(STR.myOffers)}</Text>
            </View>
            {offers.length === 0 ? (
              <View style={[S.emptyPanel, { backgroundColor: c.yellowTint }]}>
                <EmptyState
                  title={t(STR.noOffers)}
                  message={t(STR.noOffersMsg)}
                />
              </View>
            ) : (
              offers.map((o) => (
                <Pressable key={o.id} onPress={() => router.push(`/milk/offer-detail?id=${o.id}`)}>
                  {/* Awaiting offers: yellow tint + 2px pure-yellow border. */}
                  <Card style={[S.offerCard, { backgroundColor: c.yellowTint }]}>
                    <View style={S.rowTop}>
                      <Text style={S.litres}>
                        {o.quantity_l} L · {o.price_per_l != null ? `${formatRs(o.price_per_l)}/L` : t(STR.pricePending)}
                      </Text>
                      <StatusBadge status="OFFERED" label={t(STR.awaiting)} />
                    </View>
                    <Text style={S.sub}>
                      {o.manager_name ?? t(STR.yourManager)}
                      {o.freshness_score != null ? ` · AI score ${Math.round(o.freshness_score)}` : ''}
                    </Text>
                    {o.total_amount != null ? (
                      <Text style={S.total}>{t(STR.total)}: {formatRs(o.total_amount)}</Text>
                    ) : null}
                    <Text style={[S.hint, { color: c.yellowText }]}>{t(STR.tapDecide)}</Text>
                  </Card>
                </Pressable>
              ))
            )}
            <View style={S.allOffers}>
              <AppButton label={t(STR.viewAll)} variant="yellow" onPress={() => router.push('/milk/offers')} />
              <View style={{ height: 12 }} />
              <AppButton label={t(STR.payments)} variant="success" onPress={() => router.push('/payments')} />
            </View>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  list: { paddingBottom: 32, gap: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  sectionBand: {
    borderLeftWidth: 4,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 16,
  },
  sectionTitle: { fontSize: 20, fontFamily: 'BricolageGrotesque_700Bold' },
  emptyPanel: {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 20,
    paddingVertical: 8,
  },
  card: { borderWidth: 1, borderColor: c.gBlue },
  offerCard: { borderWidth: 2, borderColor: c.gYellow },
  thumbRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  litres: { fontSize: 26, color: c.text, fontFamily: 'BricolageGrotesque_800ExtraBold', flexShrink: 1 },
  sub: { fontSize: 14, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular', marginTop: 6 },
  total: { fontSize: 18, color: c.yellowText, fontFamily: 'BricolageGrotesque_800ExtraBold', marginTop: 8 },
  hint: { fontSize: 12, fontFamily: 'BricolageGrotesque_600SemiBold', marginTop: 10 },
  allOffers: { marginTop: 8 },
});
