// REDESIGN v2 (2026-12-04): premium restyle — theme tokens via useTheme(),
// EN/UR strings via useLanguage(). Logic, routes, service calls unchanged.
// Sale screen — the farmer's daily-sale screen and most important page.
// Shows the current incoming offer from the manager: the milk quantity,
// the AI freshness score, and the AI price per litre. Two huge buttons:
// Accept and Refuse. The manager runs the IoT test; the farmer only
// sees the result and taps once.
// Real data via salesService (GET /api/v1/farmer/sales for the pending
// 'offered' sale, then POST .../accept or .../refuse).

import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { shouldRefetch } from '@shared/utils/focusCache';
import { Screen } from '@shared/components/common/Screen';
import { FarmerBanner } from '@farmer/components/FarmerBits';
import { Card } from '@shared/components/common/Card';
import { ErrorRetry } from '@shared/components/common/ErrorRetry';
import { EmptyState } from '@shared/components/common/EmptyState';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import {
  AcceptSaleResult,
  CurrentOffer,
  acceptOffer,
  getCurrentOffer,
  refuseOffer,
} from '@farmer/services/salesService';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  todaySale: { en: 'Today\'s sale', ur: 'آج کی فروخت' },
  saleCompleted: { en: 'Sale completed', ur: 'فروخت مکمل ہو گئی' },
  offerRefused: { en: 'Offer refused', ur: 'آفر مسترد کر دی گئی' },
  refusedHint: { en: 'The manager has been informed. You can talk to your manager about the price.', ur: 'مینجر کو اطلاع دے دی گئی ہے۔ آپ قیمت کے بارے میں اپنے مینیجر سے بات کر سکتے ہیں۔' },
  noOffer: { en: 'No offer right now', ur: 'ابھی کوئی آفر نہیں' },
  noOfferMsg: { en: 'When your manager tests your milk and sends an offer, it will appear here.', ur: 'جب آپ کا مینیجر آپ کے دودھ کی جانچ کر کے آفر بھیجے گا تو وہ یہاں نظر آئے گی۔' },
  offerHeading: { en: 'Your manager\'s offer', ur: 'آپ کے مینیجر کی آفر' },
  milk: { en: 'Milk', ur: 'دودھ' },
  aiScore: { en: 'AI freshness score', ur: 'اے آئی تازگی اسکور' },
  aiPriceL: { en: 'AI price per litre', ur: 'اے آئی قیمت فی لیٹر' },
  accept: { en: 'Accept', ur: 'قبول کریں' },
  refuse: { en: 'Refuse', ur: 'مسترد کریں' },
  receipt: { en: 'Receipt', ur: 'رسید' },
  total: { en: 'Total', ur: 'کل' },
  amountHint: { en: 'The amount will appear in your payments.', ur: 'یہ رقم آپ کی ادائیگیوں میں نظر آئے گی۔' },
};

// Formats a number with thousands separators for Rs values.
function formatRs(value: number | null | undefined): string {
  return (value ?? 0).toLocaleString('en-PK');
}

// One big number row inside the offer card.
function OfferRow({ label, value, valueColor }: { label: string; value: string; valueColor?: string }): React.JSX.Element {
  const { colors: c } = useTheme();
  const S = makeStyles(c);
  return (
    <View style={S.row}>
      <Text style={S.rowLabel}>{label}</Text>
      <Text style={[S.rowValue, valueColor ? { color: valueColor } : null]}>{value}</Text>
    </View>
  );
}

// Sale tab screen.
export default function FarmerSaleScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const [offer, setOffer] = useState<CurrentOffer | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [deciding, setDeciding] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<AcceptSaleResult | null>(null);
  const [refused, setRefused] = useState<boolean>(false);

  // Loads the current incoming offer from the manager.
  const load = useCallback(async () => {
    try {
      setError(null);
      setAccepted(null);
      setRefused(false);
      setActionError(null);
      setOffer(await getCurrentOffer());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The offer could not be loaded. Please try again.');
    }
  }, []);

  // Loads on focus — the manager may send a new offer at any time.
  // Skipped if fetched <30s ago; pull-to-refresh always reloads.
  useFocusEffect(useCallback(() => {
    if (shouldRefetch('sales')) load().finally(() => setLoading(false));
    else setLoading(false);
  }, [load]));

  // Pull-to-refresh handler (always reloads).
  const onRefresh = useCallback(async () => {
    shouldRefetch('sales', true);
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  // Accepts the offer: the sale completes and a receipt is created.
  const onAccept = useCallback(async () => {
    if (!offer || deciding) return;
    try {
      setActionError(null);
      setDeciding(true);
      setAccepted(await acceptOffer(offer.sale_id));
      setOffer(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'The sale could not be accepted. Please try again.');
    } finally {
      setDeciding(false);
    }
  }, [offer, deciding]);

  // Refuses the offer: the manager is informed.
  const onRefuse = useCallback(async () => {
    if (!offer || deciding) return;
    try {
      setActionError(null);
      setDeciding(true);
      await refuseOffer(offer.sale_id);
      setRefused(true);
      setOffer(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'The offer could not be refused. Please try again.');
    } finally {
      setDeciding(false);
    }
  }, [offer, deciding]);

  if (loading) {
    return (
      <Screen title={t(STR.todaySale)}>
        <View style={S.center}>
          <ActivityIndicator size="large" color={c.success} />
        </View>
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen title={t(STR.todaySale)}>
        <ErrorRetry
          message={error}
          onRetry={() => {
            setLoading(true);
            load().finally(() => setLoading(false));
          }}
        />
      </Screen>
    );
  }

  return (
    <Screen title={t(STR.todaySale)}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={S.list}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.primary} />
        }
      >
        <FarmerBanner kind="milk" title={t(STR.todaySale)} height={120} />
        {/* Accepted confirmation */}
        {accepted && (
          <Card style={[S.resultCard, { backgroundColor: c.greenTint, borderColor: c.gGreen }]}>
            <Text style={S.resultTitle}>{t(STR.saleCompleted)}</Text>
            <Text style={S.resultAmount}>Rs {formatRs(accepted.total_amount)}</Text>
            <Text style={S.resultSub}>{t(STR.receipt)} {accepted.receipt_no}</Text>
            <Text style={S.resultHint}>{t(STR.amountHint)}</Text>
          </Card>
        )}

        {/* Refused confirmation */}
        {refused && (
          <Card style={[S.resultCard, { backgroundColor: c.redTint, borderColor: c.gRed }]}>
            <Text style={[S.resultTitle, { color: c.redText }]}>{t(STR.offerRefused)}</Text>
            <Text style={S.resultHint}>{t(STR.refusedHint)}</Text>
          </Card>
        )}

        {/* No pending offer */}
        {!offer && !accepted && !refused && (
          <EmptyState
            title={t(STR.noOffer)}
            message={t(STR.noOfferMsg)}
          />
        )}

        {/* Current incoming offer */}
        {offer && (
          <>
            <Text style={S.offerHeading}>{t(STR.offerHeading)}</Text>
            <Card style={[S.offerCard, { backgroundColor: c.blueTint, borderColor: c.gBlue }]}>
              <OfferRow label={t(STR.milk)} value={`${offer.quantity_l} L`} valueColor={c.blueText} />
              <View style={S.divider} />
              <OfferRow
                label={t(STR.aiScore)}
                value={`${offer.freshness_score} / 100`}
                valueColor={offer.freshness_score >= 85 ? c.greenText : offer.freshness_score >= 70 ? c.blueText : c.yellowText}
              />
              <View style={S.divider} />
              <View style={[S.priceBlock, { backgroundColor: c.yellowTint, borderColor: c.gYellow }]}>
                <Text style={S.priceLabel}>{t(STR.aiPriceL)}</Text>
                <Text style={S.price}>Rs {formatRs(offer.price_per_l)}</Text>
                <Text style={S.total}>{t(STR.total)} Rs {formatRs(offer.total_amount)}</Text>
              </View>
            </Card>

            {actionError ? <Text style={S.actionError}>{actionError}</Text> : null}

            {/* Huge decision buttons */}
            <Pressable
              onPress={onAccept}
              disabled={deciding}
              style={[S.hugeBtn, S.acceptBtn, deciding && S.btnDim]}
            >
              {deciding ? (
                <ActivityIndicator color={c.white} />
              ) : (
                <Text style={S.hugeBtnText}>{t(STR.accept)}</Text>
              )}
            </Pressable>
            <Pressable
              onPress={onRefuse}
              disabled={deciding}
              style={[S.hugeBtn, S.refuseBtn, deciding && S.btnDim]}
            >
              <Text style={[S.hugeBtnText, S.refuseText]}>{t(STR.refuse)}</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 48 },
  list: { paddingBottom: 24 },
  resultCard: {
    marginBottom: 12, alignItems: 'center', paddingVertical: 24, borderWidth: 1,
    shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 }, elevation: 2,
  },
  resultTitle: {
    fontSize: 22,
    color: c.text,
    fontFamily: 'BricolageGrotesque_700Bold',
  },
  resultAmount: {
    fontSize: 40,
    color: c.greenText,
    fontFamily: 'BricolageGrotesque_800ExtraBold',
    marginTop: 8,
  },
  resultSub: {
    fontSize: 14,
    color: c.textMuted,
    fontFamily: 'BricolageGrotesque_600SemiBold',
    marginTop: 4,
  },
  resultHint: {
    fontSize: 14,
    color: c.textMuted,
    fontFamily: 'BricolageGrotesque_400Regular',
    marginTop: 8,
    textAlign: 'center',
  },
  offerHeading: {
    fontSize: 18,
    color: c.text,
    fontFamily: 'BricolageGrotesque_700Bold',
    marginBottom: 12,
  },
  offerCard: {
    marginBottom: 16, borderWidth: 1, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 }, elevation: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  rowLabel: { fontSize: 15, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular' },
  rowValue: { fontSize: 18, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
  divider: { height: 1, backgroundColor: c.line, marginVertical: 4 },
  priceBlock: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    marginTop: 12,
    alignItems: 'center',
  },
  priceLabel: { fontSize: 14, color: c.yellowText, fontFamily: 'BricolageGrotesque_400Regular' },
  price: {
    fontSize: 52,
    color: c.yellowText,
    fontFamily: 'BricolageGrotesque_800ExtraBold',
    marginTop: 4,
  },
  total: {
    fontSize: 17,
    color: c.text,
    fontFamily: 'BricolageGrotesque_700Bold',
    marginTop: 8,
  },
  actionError: {
    fontSize: 14,
    color: c.redText,
    fontFamily: 'BricolageGrotesque_600SemiBold',
    marginBottom: 12,
  },
  hugeBtn: {
    minHeight: 72,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  acceptBtn: { backgroundColor: c.fillGreen },
  refuseBtn: { backgroundColor: c.fillRed },
  hugeBtnText: {
    fontSize: 24,
    color: c.white,
    fontFamily: 'BricolageGrotesque_700Bold',
  },
  refuseText: { color: c.white },
  btnDim: { opacity: 0.5 },
});
