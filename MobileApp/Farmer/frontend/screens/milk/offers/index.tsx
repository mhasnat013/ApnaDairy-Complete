// REDESIGN v4 (2026-12-04): contrast rebuild — bordered cards, amber
// border on awaiting offers, designed empty-state panel.
// Logic, routes, service calls unchanged.
// Offers list — the manager-driven sales where the manager sent the farmer an
// offer (or the sale history). Newest first. Tapping a card opens the offer
// detail screen (/milk/offer-detail) where the farmer accepts or refuses.
import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, ActivityIndicator, Pressable, RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Screen } from '@shared/components/common/Screen';
import { Card } from '@shared/components/common/Card';
import { StatusBadge } from '@shared/components/common/StatusBadge';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { EmptyState } from '@shared/components/common/EmptyState';
import { FarmerBanner, FarmerThumb } from '@farmer/components/FarmerBits';
import { listSales, type SaleRecord } from '@farmer/services/salesService';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  myOffers: { en: 'My offers', ur: 'میری آفرز' },
  subtitle: { en: 'All your offers in one place', ur: 'آپ کی تمام آفرز ایک جگہ' },
  noOffers: { en: 'No offers received yet', ur: 'ابھی تک کوئی آفر موصول نہیں ہوئی' },
  viewDecide: { en: 'View and decide ›', ur: 'دیکھیں اور فیصلہ کریں ›' },
  viewDetails: { en: 'View details ›', ur: 'تفصیل دیکھیں ›' },
  awaiting: { en: 'Awaiting decision', ur: 'فیصلے کا انتظار' },
  accepted: { en: 'Accepted', ur: 'قبول کر لی گئی' },
  declined: { en: 'Declined', ur: 'مسترد کر دی گئی' },
  completed: { en: 'Completed', ur: 'مکمل ہو گئی' },
  yourManager: { en: 'Your manager', ur: 'آپ کا مینیجر' },
  noOffersMsg: { en: 'New price offers from your manager will appear here.', ur: 'آپ کے مینیجر کی نئی قیمت کی آفرز یہاں نظر آئیں گی۔' },
};


/** Formats a number as "Rs 3,700". */
function formatRs(n: number): string {
  return 'Rs ' + n.toLocaleString('en-PK', { maximumFractionDigits: 1 });
}

/** Formats an ISO date string into a short readable date. */
function formatDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-PK', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Badge color key + display label for each sale status. */
function saleBadge(s: SaleRecord, t: (e: { en: string; ur: string }) => string): { status: string; label: string } {
  switch (s.status) {
    case 'offered': return { status: 'OFFERED', label: t(STR.awaiting) };
    case 'accepted': return { status: 'ACCEPTED', label: t(STR.accepted) };
    case 'rejected': return { status: 'REFUSED', label: t(STR.declined) };
    case 'completed': return { status: 'COMPLETED', label: t(STR.completed) };
    default: return { status: s.status.toUpperCase(), label: s.status };
  }
}

export default function OffersScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const router = useRouter();
  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load all sales (offers) for this farmer.
  const load = useCallback(async () => {
    setError(null);
    try {
      const rows = await listSales();
      // Newest first.
      rows.sort((a, b) => (b.collected_at ?? '').localeCompare(a.collected_at ?? ''));
      setSales(rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Offers could not be loaded');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Pull-to-refresh handler.
  function onRefresh() {
    setRefreshing(true);
    load();
  }

  if (loading) {
    return (
      <Screen title={t(STR.myOffers)} subtitle={t(STR.subtitle)}>
        <View style={S.center}><ActivityIndicator size="large" color={c.success} /></View>
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen title={t(STR.myOffers)} subtitle={t(STR.subtitle)}>
        <ErrorPopup
          visible
          message={error}
          onClose={() => setError(null)}
          onRetry={load}
        />
      </Screen>
    );
  }

  return (
    <Screen title={t(STR.myOffers)} subtitle={t(STR.subtitle)}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.primary} />}
      >
        <FarmerBanner kind="milk" title={t(STR.myOffers)} subtitle={t(STR.subtitle)} height={120} />
        {sales.length === 0 ? (
          <EmptyState title={t(STR.noOffers)} message={t(STR.noOffersMsg)} />
        ) : (
          sales.map((s, si) => {
            const badge = saleBadge(s, t);
            // GOOGLE THEME status identity: offered yellow deal, accepted
            // green, declined red, completed/other blue.
            const idn =
              s.status === 'offered' ? { tint: c.yellowTint, fg: c.yellowText, hue: c.gYellow }
              : s.status === 'accepted' ? { tint: c.greenTint, fg: c.greenText, hue: c.gGreen }
              : s.status === 'rejected' ? { tint: c.redTint, fg: c.redText, hue: c.gRed }
              : { tint: c.blueTint, fg: c.blueText, hue: c.gBlue };
            return (
              <Pressable key={s.id} onPress={() => router.push(`/milk/offer-detail?id=${s.id}`)}>
                <Card style={[s.status === 'offered' ? S.offerCard : S.card, { backgroundColor: idn.tint, borderColor: idn.hue }]}>
                  <View style={S.rowBetween}>
                    <FarmerThumb kind="milk" size={56} seed={s.id} index={si} />
                    <View style={[S.left, { marginLeft: 12 }]}>
                      <Text style={S.manager}>{s.manager_name ?? t(STR.yourManager)}</Text>
                      <Text style={S.sub}>
                        {s.quantity_l} L
                        {s.price_per_l != null ? ` · ${formatRs(s.price_per_l)}/L` : ''}
                        {s.freshness_score != null ? ` · AI ${Math.round(s.freshness_score)}` : ''}
                        {formatDate(s.collected_at) ? ` · ${formatDate(s.collected_at)}` : ''}
                      </Text>
                      {s.total_amount != null ? (
                        <Text style={[S.total, { color: idn.fg }]}>{formatRs(s.total_amount)}</Text>
                      ) : null}
                    </View>
                    <StatusBadge status={badge.status} label={badge.label} />
                  </View>
                  {s.status === 'offered' ? (
                    <Text style={[S.tap, { color: idn.fg }]}>{t(STR.viewDecide)}</Text>
                  ) : (
                    <Text style={[S.tap, { color: idn.fg }]}>{t(STR.viewDetails)}</Text>
                  )}
                </Card>
              </Pressable>
            );
          })
        )}
        <View style={{ height: 24 }} />
      </ScrollView>
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  errorText: { fontSize: 15, color: c.redText, textAlign: 'center' },
  emptyPanel: {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 20,
    paddingVertical: 28,
    paddingHorizontal: 20,
  },
  empty: { fontSize: 15, textAlign: 'center' },
  card: {
    marginBottom: 12, borderWidth: 1,
    shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 }, elevation: 2,
  },
  offerCard: {
    marginBottom: 12, borderWidth: 2,
    shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 }, elevation: 2,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  left: { flex: 1, marginRight: 12 },
  manager: { fontSize: 17, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
  sub: { fontSize: 13, color: c.textMuted, marginTop: 4 },
  total: { fontSize: 20, fontFamily: 'BricolageGrotesque_700Bold', marginTop: 6 },
  tap: { fontSize: 13, fontWeight: '700', marginTop: 10 },
});
