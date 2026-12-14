// REDESIGN v4 (2026-12-04): contrast rebuild — bordered cards, amber
// price hero, tinted receipt. Logic, routes, service calls unchanged.
// Offer detail — the farmer's price decision screen (v2, manager-driven sale
// flow). Shows the AI freshness score + AI price, and two big buttons:
// Accept or Decline, wired to salesService (POST /sales/{id}/accept|refuse).
import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, ActivityIndicator, Modal, Pressable,
} from 'react-native';
// GOOGLE THEME: blue header card, grade chip tint+*Text (Excellent green /
// Good blue / Fair yellow), yellow price card, green accept / red decline
// fills with white labels. AppButton has no green/red-filled variant for
// accept/decline, so those are local rectangular Pressables (radius 8).
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen } from '@shared/components/common/Screen';
import { FarmerBanner } from '@farmer/components/FarmerBits';
import { Card } from '@shared/components/common/Card';
import { AppButton } from '@shared/components/common/AppButton';
import { StatusBadge } from '@shared/components/common/StatusBadge';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { AiDecisionBanner } from '@farmer/components/AiDecision';
import type { AiDecision } from '@farmer/types/farmerModels';
import {
  acceptSale,
  getSaleOffer,
  listSales,
  refuseSale,
  requestRetest,
  type SaleOffer,
  type SaleRecord,
} from '@farmer/services/salesService';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  yourManager: { en: 'Your manager', ur: 'آپ کا مینیجر' },
  litresMilk: { en: 'litres of milk', ur: 'لیٹر دودھ' },
  aiDiscount: { en: 'AI discount: {pct}% below market price', ur: 'اے آئی رعایت: مارکیٹ قیمت سے {pct}% کم' },
  receipt: { en: 'Receipt', ur: 'رسید' },
  offerDetails: { en: 'Offer details', ur: 'آفر کی تفصیل' },
  offerNotFound: { en: 'Offer not found', ur: 'آفر نہیں ملی' },
  back: { en: '‹ Back', ur: '‹ واپس' },
  aiReport: { en: 'AI freshness report', ur: 'اے آئی تازگی رپورٹ' },
  freshness: { en: 'Freshness score', ur: 'تازگی کا اسکور' },
  aiPrice: { en: 'AI price', ur: 'اے آئی قیمت' },
  priceNotSet: { en: 'Price not set yet', ur: 'قیمت ابھی مقرر نہیں ہوئی' },
  saleRecorded: { en: 'Sale recorded', ur: 'فروخت درج ہو گئی' },
  accept: { en: 'Accept', ur: 'قبول کریں' },
  decline: { en: 'Decline', ur: 'مسترد کریں' },
  acceptOffer: { en: 'Accept the offer?', ur: 'آفر قبول کریں؟' },
  yesAccept: { en: 'Yes, accept', ur: 'جی ہاں، قبول کریں' },
  backBtn: { en: 'Back', ur: 'واپس' },
  declineReason: { en: 'Reason for declining', ur: 'مسترد کرنے کی وجہ' },
  confirmDecline: { en: 'Confirm decline', ur: 'مسترد کرنے کی تصدیق کریں' },
  excellent: { en: 'Excellent quality', ur: 'بہترین معیار' },
  average: { en: 'Average quality', ur: 'اوسط معیار' },
  belowAvg: { en: 'Below-average quality', ur: 'اوسط سے کم معیار' },
  scoreNA: { en: 'Score not available yet', ur: 'اسکور ابھی دستیاب نہیں' },
  awaiting: { en: 'Awaiting your decision', ur: 'آپ کے فیصلے کا انتظار' },
  accepted: { en: 'Accepted', ur: 'قبول کر لی گئی' },
  declined: { en: 'Declined', ur: 'مسترد کر دی گئی' },
  completed: { en: 'Completed', ur: 'مکمل ہو گئی' },
  acceptedMsg: { en: 'Offer accepted — the sale is recorded. The manager will arrange payment.', ur: 'آفر قبول کر لی گئی — فروخت درج ہو گئی۔ مینیجر ادائیگی کا انتظام کرے گا۔' },
  declinedMsg: { en: 'You have declined this offer.', ur: 'آپ نے یہ آفر مسترد کر دی ہے۔' },
  completedMsg: { en: 'This purchase is complete.', ur: 'یہ خریداری مکمل ہو گئی ہے۔' },
  reason1: { en: 'The price is too low', ur: 'قیمت بہت کم ہے' },
  reason2: { en: 'I do not have time', ur: 'میرے پاس وقت نہیں ہے' },
  reason3: { en: 'Another reason', ur: 'کوئی اور وجہ' },
  iotResult: { en: 'IoT test result', ur: 'آئی او ٹی جانچ کا نتیجہ' },
  temperature: { en: 'Temperature', ur: 'درجہ حرارت' },
  device: { en: 'Testing device', ur: 'جانچ کا آلہ' },
  quality: { en: 'Quality grade', ur: 'معیار کا درجہ' },
  adulteration: { en: 'Adulteration risk', ur: 'ملاوٹ کا خطرہ' },
  spoilage: { en: 'Spoilage risk', ur: 'خراب ہونے کا خطرہ' },
  staysFresh: { en: 'Stays fresh about', ur: 'تقریباً تازہ رہے گا' },
  hours: { en: 'hours', ur: 'گھنٹے' },
  notTested: { en: 'Not tested yet — your manager will run the IoT test.', ur: 'ابھی جانچ نہیں ہوئی — آپ کا مینیجر آئی او ٹی جانچ کرے گا۔' },
  requestRetest: { en: 'Request retest', ur: 'دوبارہ جانچ کی درخواست' },
  retestTitle: { en: 'Request a retest?', ur: 'دوبارہ جانچ کی درخواست کریں؟' },
  retestMsg: { en: 'Your manager will be notified to test this milk again. This offer stays open.', ur: 'آپ کے مینیجر کو اس دودھ کی دوبارہ جانچ کی اطلاع مل جائے گی۔ یہ آفر کھلی رہے گی۔' },
  retestSent: { en: 'Retest requested — your manager has been notified.', ur: 'دوبارہ جانچ کی درخواست بھیج دی گئی — مینیجر کو اطلاع مل گئی ہے۔' },
  yesRetest: { en: 'Yes, request retest', ur: 'جی ہاں، درخواست بھیجیں' },
};

/** The offer as shown on this screen (from the sales endpoints). */
interface OfferView {
  id: string;
  quantityL: number;
  freshnessScore: number | null;
  discountPct: number | null;
  pricePerL: number | null;
  total: number | null;
  status: string;
  managerName: string | null;
  receiptNo: string | null;
  aiDecision: AiDecision | null;
  temperatureC: number | null;
  ph: number | null;
  ecMs: number | null;
  tdsPpm: number | null;
  quality: string | null;
  adulterationRisk: string | null;
  spoilageRisk: string | null;
  freshnessHours: number | null;
  deviceSerial: string | null;
}

// Refusal reasons shown as chips on the decline dialog (STR keys).

/** Map the offer summary to the screen's view model. */
function fromOffer(o: SaleOffer): OfferView {
  return {
    id: o.sale_id,
    quantityL: o.quantity_l,
    freshnessScore: o.freshness_score,
    discountPct: o.discount_pct,
    pricePerL: o.price_per_l,
    total: o.total_amount,
    status: 'offered',
    managerName: null,
    receiptNo: null,
    aiDecision: null, temperatureC: null, ph: null, ecMs: null, tdsPpm: null,
    quality: null, adulterationRisk: null, spoilageRisk: null,
    freshnessHours: null, deviceSerial: null,
  };
}

/** Map a sale list row to the screen's view model (fallback read path). */
function fromSaleRow(s: SaleRecord): OfferView {
  return {
    id: s.id,
    quantityL: s.quantity_l,
    freshnessScore: s.freshness_score,
    discountPct: null,
    pricePerL: s.price_per_l,
    total: s.total_amount,
    status: s.status,
    managerName: s.manager_name,
    receiptNo: s.receipt_no,
    aiDecision: s.ai_decision ?? null,
    temperatureC: s.temperature_c ?? null,
    ph: s.ph ?? null,
    ecMs: s.ec_ms ?? null,
    tdsPpm: s.tds_ppm ?? null,
    quality: s.quality ?? null,
    adulterationRisk: s.adulteration_risk ?? null,
    spoilageRisk: s.spoilage_risk ?? null,
    freshnessHours: s.freshness_hours ?? null,
    deviceSerial: s.device_serial ?? null,
  };
}

/** Formats a number as "Rs 3,700". */
function formatRs(n: number): string {
  return 'Rs ' + n.toLocaleString('en-PK', { maximumFractionDigits: 1 });
}

/** Badge color key + display label for each sale status. */
function statusBadge(status: string, t: (e: { en: string; ur: string }) => string): { status: string; label: string } {
  switch (status) {
    case 'offered': return { status: 'OFFERED', label: t(STR.awaiting) };
    case 'accepted': return { status: 'ACCEPTED', label: t(STR.accepted) };
    case 'rejected': return { status: 'REFUSED', label: t(STR.declined) };
    case 'completed': return { status: 'COMPLETED', label: t(STR.completed) };
    default: return { status: status.toUpperCase(), label: status };
  }
}

/** Result message shown after the farmer decides. */
function decidedMessage(status: string, t: (e: { en: string; ur: string }) => string): string {
  switch (status) {
    case 'accepted': return t(STR.acceptedMsg);
    case 'rejected': return t(STR.declinedMsg);
    case 'completed': return t(STR.completedMsg);
    default: return '';
  }
}

/** Refusal reasons shown as chips on the decline dialog (STR keys). */
const REFUSE_REASON_KEYS = ['reason1', 'reason2', 'reason3'] as const;

export default function OfferDetailScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const router = useRouter();
  // Sale id comes from the route: /milk/offer-detail?id=<sale_id>
  const { id } = useLocalSearchParams<{ id: string }>();
  const [offer, setOffer] = useState<OfferView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [showRefuse, setShowRefuse] = useState(false);
  const [showRetest, setShowRetest] = useState(false);
  const [retestSent, setRetestSent] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const [acting, setActing] = useState(false);
  const [receipt, setReceipt] = useState<string | null>(null);

  // Load the offer: the offer endpoint first, the farmer's sales list as fallback.
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (!id) throw new Error('No offer was selected.');
      try {
        setOffer(fromOffer(await getSaleOffer(id)));
      } catch {
        const rows = await listSales();
        const row = rows.find((s) => s.id === id);
        if (!row) throw new Error('This offer could not be found.');
        setOffer(fromSaleRow(row));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The offer could not be loaded');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  // Accept after the farmer confirms in the dialog.
  async function handleAccept() {
    if (!offer) return;
    setActing(true);
    setError(null);
    try {
      const res = await acceptSale(offer.id);
      setReceipt(res.receipt_no);
      setOffer({ ...offer, status: 'accepted', total: res.total_amount });
      setShowConfirm(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The offer could not be accepted');
    } finally {
      setActing(false);
    }
  }

  // Decline with the selected reason chip (reason is optional).
  async function handleRefuse() {
    if (!offer) return;
    setActing(true);
    setError(null);
    try {
      await refuseSale(offer.id, reason ?? undefined);
      setOffer({ ...offer, status: 'rejected' });
      setShowRefuse(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The offer could not be declined');
    } finally {
      setActing(false);
    }
  }

  // Request a retest: manager is notified, the offer stays open.
  async function handleRetest() {
    if (!offer) return;
    setActing(true);
    setError(null);
    try {
      await requestRetest(offer.id);
      setRetestSent(true);
      setShowRetest(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The retest could not be requested');
    } finally {
      setActing(false);
    }
  }

  // Loading state: spinner on cream.
  if (loading) {
    return (
      <Screen title={t(STR.offerDetails)}>
        <View style={S.center}><ActivityIndicator size="large" color={c.success} /></View>
      </Screen>
    );
  }

  // Error state: message + retry.
  if (error && !offer) {
    return (
      <Screen title={t(STR.offerDetails)}>
        <ErrorPopup
          visible
          message={error}
          onClose={() => setError(null)}
          onRetry={load}
          dismissable={false}
        />
      </Screen>
    );
  }

  if (!offer) {
    return (
      <Screen title={t(STR.offerDetails)}>
        <Card><Text style={S.errorText}>{t(STR.offerNotFound)}</Text></Card>
      </Screen>
    );
  }

  const badge = statusBadge(offer.status, t);
  const isOffered = offer.status === 'offered';
  // Grade identity from the existing score bands (85+ / 70+ / below).
  const grade =
    offer.freshnessScore != null && offer.freshnessScore >= 85
      ? { tint: c.greenTint, fg: c.greenText, hue: c.gGreen }
      : offer.freshnessScore != null && offer.freshnessScore >= 70
        ? { tint: c.blueTint, fg: c.blueText, hue: c.gBlue }
        : offer.freshnessScore != null
          ? { tint: c.yellowTint, fg: c.yellowText, hue: c.gYellow }
          : { tint: c.surfaceAlt, fg: c.textMuted, hue: c.border };

  return (
    <Screen title={t(STR.offerDetails)} subtitle={`Offer ${offer.id}`}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={S.scroll}>
        <FarmerBanner kind="milk" title={t(STR.offerDetails)} height={120} />
        <ErrorPopup visible={!!error} message={error} onClose={() => setError(null)} onRetry={load} />

        {/* (a) Header card: manager, litres, status (blue tint) */}
        <Card style={[S.cardBorder, { backgroundColor: c.blueTint, borderColor: c.gBlue }]}>
          <View style={S.rowBetween}>
            <View>
              <Text style={S.manager}>{offer.managerName ?? t(STR.yourManager)}</Text>
              <Text style={S.sub}>{offer.quantityL} {t(STR.litresMilk)}</Text>
            </View>
            <StatusBadge status={badge.status} label={badge.label} />
          </View>
        </Card>

        {/* (b) AI freshness score — card + ring + grade chip share the
            grade tint identity. */}
        <Card style={[S.cardBorder, { backgroundColor: grade.tint, borderColor: grade.hue }]}>
          <Text style={S.cardTitle}>{t(STR.aiReport)}</Text>
          <View style={S.aiRow}>
            <View style={[S.ring, { borderColor: grade.hue, backgroundColor: grade.tint }]}>
              <Text style={[S.ringScore, { color: grade.fg }]}>
                {offer.freshnessScore != null ? Math.round(offer.freshnessScore) : '—'}
              </Text>
              <Text style={S.ringSub}>/ 100</Text>
            </View>
            <View style={S.aiInfo}>
              <Text style={S.aiLabel}>{t(STR.freshness)}</Text>
              <View style={[S.gradeChip, { backgroundColor: grade.tint, borderColor: grade.hue }]}>
              <Text style={[S.aiHint, { color: grade.fg }]}>
                {offer.freshnessScore != null && offer.freshnessScore >= 85
                  ? t(STR.excellent)
                  : offer.freshnessScore != null && offer.freshnessScore >= 70
                    ? t(STR.average)
                    : offer.freshnessScore != null
                      ? t(STR.belowAvg)
                      : t(STR.scoreNA)}
              </Text>
              </View>
            </View>
          </View>
        </Card>

        {/* Aqsa web parity: ONE AI decision for this tested sale */}
        <AiDecisionBanner decision={offer.aiDecision} />

        {/* Aqsa web parity: real IoT readings from the manager's device test */}
        <Card style={[S.cardBorder, { backgroundColor: c.surfaceAlt, borderColor: c.gBlue }]}>
          <Text style={S.cardTitle}>{t(STR.iotResult)}</Text>
          {offer.temperatureC == null && offer.ph == null && offer.ecMs == null && offer.tdsPpm == null ? (
            <Text style={S.sub}>{t(STR.notTested)}</Text>
          ) : (
            <>
              {offer.temperatureC != null ? <Text style={S.reading}>{t(STR.temperature)}: {offer.temperatureC} °C</Text> : null}
              {offer.ph != null ? <Text style={S.reading}>pH: {offer.ph}</Text> : null}
              {offer.ecMs != null ? <Text style={S.reading}>EC: {offer.ecMs} mS/cm</Text> : null}
              {offer.tdsPpm != null ? <Text style={S.reading}>TDS: {offer.tdsPpm} ppm</Text> : null}
              {offer.quality ? <Text style={S.reading}>{t(STR.quality)}: {offer.quality}</Text> : null}
              {offer.adulterationRisk ? <Text style={S.reading}>{t(STR.adulteration)}: {offer.adulterationRisk}</Text> : null}
              {offer.spoilageRisk ? <Text style={S.reading}>{t(STR.spoilage)}: {offer.spoilageRisk}</Text> : null}
              {offer.freshnessHours != null ? <Text style={S.reading}>{t(STR.staysFresh)} {offer.freshnessHours} {t(STR.hours)}</Text> : null}
              {offer.deviceSerial ? <Text style={S.reading}>{t(STR.device)}: {offer.deviceSerial}</Text> : null}
            </>
          )}
        </Card>

        {/* (c) AI price — yellow deal card: the number the farmer decides on */}
        <Card style={[S.priceCard, { backgroundColor: c.yellowTint, borderColor: c.gYellow }]}>
          <Text style={S.cardTitle}>{t(STR.aiPrice)}</Text>
          {offer.pricePerL != null ? (
            <Text style={S.rate}>
              {formatRs(offer.pricePerL)} <Text style={S.perLitre}>/ litre</Text>
            </Text>
          ) : (
            <Text style={S.rate}>{t(STR.priceNotSet)}</Text>
          )}
          {offer.total != null ? (
            <Text style={S.total}>
              {formatRs(offer.total)} <Text style={S.perLitre}>total ({offer.quantityL}L)</Text>
            </Text>
          ) : null}
          {offer.discountPct != null ? (
            <Text style={S.discount}>
              {t(STR.aiDiscount).replace('{pct}', String(offer.discountPct))}
            </Text>
          ) : null}
        </Card>

        {/* Receipt after acceptance */}
        {receipt ? (
          <Card style={[S.receiptCard, { backgroundColor: c.greenTint, borderColor: c.gGreen }]}>
            <Text style={S.cardTitle}>{t(STR.saleRecorded)}</Text>
            <Text style={S.receiptNo}>{t(STR.receipt)}: {receipt}</Text>
          </Card>
        ) : null}

        {/* (d) Decision buttons only while the offer is open */}
        {isOffered ? (
          <View style={S.actions}>
            <Pressable onPress={() => setShowConfirm(true)} style={[S.decisionBtn, { backgroundColor: c.fillGreen }]}>
              <Text style={S.decisionText}>{t(STR.accept)}</Text>
            </Pressable>
            <View style={{ height: 12 }} />
            <Pressable onPress={() => setShowRefuse(true)} style={S.declineBtn}>
              <Text style={S.declineText}>{t(STR.decline)}</Text>
            </Pressable>
            <View style={{ height: 12 }} />
            <Pressable onPress={() => setShowRetest(true)} disabled={retestSent} style={[S.decisionBtn, { backgroundColor: c.fillBlue }, retestSent && S.btnDim]}>
              <Text style={S.decisionText}>{retestSent ? t(STR.retestSent) : t(STR.requestRetest)}</Text>
            </Pressable>
          </View>
        ) : (
          decidedMessage(offer.status, t) ? (
            <Card style={[S.decidedCard, {
              backgroundColor: offer.status === 'accepted' ? c.greenTint : offer.status === 'rejected' ? c.redTint : c.blueTint,
              borderColor: offer.status === 'accepted' ? c.gGreen : offer.status === 'rejected' ? c.gRed : c.gBlue,
            }]}>
              <Text style={S.decidedTitle}>{decidedMessage(offer.status, t)}</Text>
            </Card>
          ) : null
        )}
        <View style={{ height: 24 }} />
      </ScrollView>

      {/* Accept confirmation dialog */}
      <Modal visible={showConfirm} transparent animationType="none" onRequestClose={() => setShowConfirm(false)}>
        <View style={S.overlay}>
          <View style={S.dialog}>
            <Text style={S.dialogTitle}>{t(STR.acceptOffer)}</Text>
            <Text style={S.dialogText}>
              Do you want to sell {offer.quantityL}L
              {offer.pricePerL != null ? ` at ${formatRs(offer.pricePerL)}/L` : ''}
              {offer.total != null ? `? Total: ${formatRs(offer.total)}.` : '?'}
            </Text>
            <Pressable onPress={handleAccept} disabled={acting} style={[S.decisionBtn, { backgroundColor: c.fillGreen }, acting && S.btnDim]}>
              {acting ? <ActivityIndicator color={c.white} /> : <Text style={S.decisionText}>{t(STR.yesAccept)}</Text>}
            </Pressable>
            <View style={{ height: 8 }} />
            <AppButton label={t(STR.backBtn)} variant="outline" onPress={() => setShowConfirm(false)} />
          </View>
        </View>
      </Modal>

      {/* Decline dialog with reason chips */}
      <Modal visible={showRefuse} transparent animationType="none" onRequestClose={() => setShowRefuse(false)}>
        <View style={S.overlay}>
          <View style={S.dialog}>
            <Text style={S.dialogTitle}>{t(STR.declineReason)}</Text>
            <View style={S.chips}>
              {REFUSE_REASON_KEYS.map((rk) => (
                <Pressable
                  key={rk}
                  onPress={() => setReason(t(STR[rk]))}
                  style={[S.chip, reason === t(STR[rk]) && S.chipActive]}
                >
                  <Text style={[S.chipText, reason === t(STR[rk]) && S.chipTextActive]}>{t(STR[rk])}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable onPress={handleRefuse} disabled={acting} style={[S.decisionBtn, { backgroundColor: c.fillRed }, acting && S.btnDim]}>
              {acting ? <ActivityIndicator color={c.white} /> : <Text style={S.decisionText}>{t(STR.confirmDecline)}</Text>}
            </Pressable>
            <View style={{ height: 8 }} />
            <AppButton label={t(STR.backBtn)} variant="outline" onPress={() => setShowRefuse(false)} />
          </View>
        </View>
      </Modal>
      {/* Retest confirmation dialog (no animation, per app rule) */}
      <Modal visible={showRetest} transparent animationType="none" onRequestClose={() => setShowRetest(false)}>
        <View style={S.overlay}>
          <View style={S.dialog}>
            <Text style={S.dialogTitle}>{t(STR.retestTitle)}</Text>
            <Text style={S.dialogText}>{t(STR.retestMsg)}</Text>
            <Pressable onPress={handleRetest} disabled={acting} style={[S.decisionBtn, { backgroundColor: c.fillBlue }, acting && S.btnDim]}>
              {acting ? <ActivityIndicator color={c.white} /> : <Text style={S.decisionText}>{t(STR.yesRetest)}</Text>}
            </Pressable>
            <View style={{ height: 8 }} />
            <AppButton label={t(STR.backBtn)} variant="outline" onPress={() => setShowRetest(false)} />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  scroll: { paddingBottom: 8 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  back: { fontSize: 16, color: c.blueText, fontWeight: '700', marginBottom: 12 },
  errorText: { fontSize: 15, color: c.redText, textAlign: 'center' },
  inlineError: { fontSize: 14, color: c.redText, marginBottom: 8 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  manager: { fontSize: 19, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
  sub: { fontSize: 14, color: c.textMuted, marginTop: 4 },
  cardTitle: { fontSize: 16, color: c.text, fontFamily: 'BricolageGrotesque_700Bold', marginBottom: 12 },
  aiRow: { flexDirection: 'row', alignItems: 'center' },
  ring: {
    width: 110, height: 110, borderRadius: 55, borderWidth: 10,
    alignItems: 'center', justifyContent: 'center',
  },
  ringScore: { fontSize: 34, fontFamily: 'BricolageGrotesque_700Bold' },
  ringSub: { fontSize: 12, color: c.textMuted },
  aiInfo: { marginLeft: 20, flex: 1 },
  aiLabel: { fontSize: 13, color: c.textMuted },
  gradeChip: {
    alignSelf: 'flex-start', borderWidth: 1, borderRadius: 999,
    paddingHorizontal: 12, paddingVertical: 6, marginTop: 6,
  },
  aiHint: { fontSize: 14, fontWeight: '700' },
  rate: { fontSize: 32, color: c.yellowText, fontFamily: 'BricolageGrotesque_700Bold' },
  perLitre: { fontSize: 15, fontWeight: '400', color: c.textMuted },
  total: { fontSize: 24, color: c.text, fontFamily: 'BricolageGrotesque_700Bold', marginTop: 6 },
  reading: { fontSize: 16, color: c.text, fontFamily: 'BricolageGrotesque_600SemiBold', marginTop: 6 },
  discount: { fontSize: 13, color: c.yellowText, marginTop: 8, fontWeight: '700' },
  receiptCard: { borderWidth: 1 },
  cardBorder: { borderWidth: 1, borderColor: c.border },
  priceCard: { borderWidth: 2 },
  decidedCard: { borderWidth: 1 },
  receiptNo: { fontSize: 17, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
  actions: { marginTop: 4 },
  decisionBtn: {
    height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 24,
  },
  decisionText: { fontSize: 17, color: c.white, fontFamily: 'BricolageGrotesque_700Bold' },
  btnDim: { opacity: 0.5 },
  declineBtn: {
    height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center',
    backgroundColor: c.fillRed,
  },
  declineText: { fontSize: 17, color: c.white, fontFamily: 'BricolageGrotesque_700Bold' },
  decidedTitle: { fontSize: 15, color: c.text, fontWeight: '600', textAlign: 'center', lineHeight: 22 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  dialog: { backgroundColor: c.surface, borderRadius: 20, padding: 20, width: '100%', borderWidth: 1, borderColor: c.border },
  dialogTitle: { fontSize: 19, color: c.text, fontFamily: 'BricolageGrotesque_700Bold', marginBottom: 8 },
  dialogText: { fontSize: 15, color: c.text, lineHeight: 22, marginBottom: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 16 },
  chip: { borderWidth: 1.5, borderColor: c.border, backgroundColor: c.surfaceAlt, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 10, marginRight: 8, marginBottom: 8 },
  chipActive: { borderColor: c.gRed, backgroundColor: c.redTint },
  chipText: { fontSize: 14, color: c.textMuted, fontWeight: '600' },
  chipTextActive: { color: c.redText },
});
