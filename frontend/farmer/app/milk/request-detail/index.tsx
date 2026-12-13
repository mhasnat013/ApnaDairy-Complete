// REDESIGN v4 (2026-12-04): contrast rebuild — bordered cards, amber
// current-step dot already tinted. Logic, routes, service calls unchanged.
// Milk request detail — shows where the request stands in the process:
// a vertical timeline (sent -> viewed -> testing -> offer) plus request info.
// When the manager has sent an offer, a button jumps to the offer detail.
import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, ActivityIndicator, Pressable,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen } from '../../../src/components/common/Screen';
import { Card } from '../../../src/components/common/Card';
import { AppButton } from '../../../src/components/common/AppButton';
import { StatusBadge } from '../../../src/components/common/StatusBadge';
import { useTheme } from '../../../src/theme/ThemeContext';
import { useLanguage } from '../../../src/i18n/LanguageContext';
import { ErrorPopup } from '../../../src/components/common/ErrorPopup';
import { getRequest, getOfferForRequest } from '../../../src/services/milkService';
import type { MilkRequest, Offer } from '../../../src/types/farmerModels';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  requestDetails: { en: 'Request details', ur: 'درخواست کی تفصیل' },
  back: { en: '‹ Back', ur: '‹ واپس' },
  progress: { en: 'Request progress', ur: 'درخواست کی پیش رفت' },
  viewOffer: { en: 'View offer', ur: 'آفر دیکھیں' },
  sent: { en: 'Sent', ur: 'بھیج دی گئی' },
  viewed: { en: 'Viewed by manager', ur: 'مینجر نے دیکھ لی' },
  testing: { en: 'Testing in progress', ur: 'جانچ جاری ہے' },
  offerReceived: { en: 'Offer received', ur: 'آفر موصول ہو گئی' },
  offerPending: { en: 'Offer pending', ur: 'آفر زیر التوا' },
  closed: { en: 'Closed', ur: 'بند ہو گئی' },
};


/** One timeline step: label + visual state. */
interface Step {
  label: string;
  state: 'done' | 'current' | 'pending';
}

/** Build the 4 timeline steps from the request status. */
function buildSteps(req: MilkRequest, hasOffer: boolean, t: (e: { en: string; ur: string }) => string): Step[] {
  const order = ['SENT', 'VIEWED', 'TESTING', 'OFFERED'] as const;
  const idx = order.indexOf(req.status === 'CLOSED' ? 'OFFERED' : req.status);
  const labels = [t(STR.sent), t(STR.viewed), t(STR.testing), hasOffer ? t(STR.offerReceived) : t(STR.offerPending)];
  return labels.map((label, i) => ({
    label,
    state: i < idx ? 'done' : i === idx ? 'current' : 'pending',
  }));
}

/** Display label for each request status. */
function statusLabel(s: MilkRequest['status'], t: (e: { en: string; ur: string }) => string): string {
  const map: Record<MilkRequest['status'], { en: string; ur: string }> = {
    SENT: STR.sent, VIEWED: STR.viewed, TESTING: STR.testing,
    OFFERED: STR.offerReceived, CLOSED: STR.closed,
  };
  return t(map[s]);
}

export default function RequestDetailScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const router = useRouter();
  // Request id from route: /milk/request-detail?id=REQ-88
  const { id } = useLocalSearchParams<{ id: string }>();
  const [request, setRequest] = useState<MilkRequest | null>(null);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Load request and any linked offer together.
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (!id) throw new Error('No request was selected.');
      const reqId = id;
      const [req, linked] = await Promise.all([getRequest(reqId), getOfferForRequest(reqId)]);
      setRequest(req);
      setOffer(linked);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request could not be loaded');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  if (loading) {
    return (
      <Screen title={t(STR.requestDetails)}>
        <View style={S.center}><ActivityIndicator size="large" color={c.success} /></View>
      </Screen>
    );
  }

  if (error || !request) {
    return (
      <Screen title={t(STR.requestDetails)}>
        <ErrorPopup
          visible
          message={error ?? 'Request not found'}
          onClose={() => setError(null)}
          onRetry={load}
          dismissable={false}
        />
      </Screen>
    );
  }

  const steps = buildSteps(request, offer !== null, t);

  return (
    <Screen title={t(STR.requestDetails)} subtitle={`Request ${request.id}`}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={S.back}>{t(STR.back)}</Text>
        </Pressable>

        {/* Request info card (blue tint) */}
        <Card style={[S.cardBorder, { backgroundColor: c.blueTint, borderColor: c.gBlue }]}>
          <View style={S.rowBetween}>
            <View>
              <Text style={S.litres}>{request.litres} litre</Text>
              <Text style={S.sub}>{request.managerName} • {request.createdAt}</Text>
            </View>
            <StatusBadge status={request.status} label={statusLabel(request.status, t)} />
          </View>
        </Card>

        {/* Vertical timeline on green tint: done green, current yellow. */}
        <Card style={[S.timelineCard, { backgroundColor: c.greenTint, borderColor: c.gGreen }]}>
          <Text style={S.cardTitle}>{t(STR.progress)}</Text>
          {steps.map((step, i) => (
            <View key={step.label} style={S.stepRow}>
              <View style={S.dotCol}>
                <View style={[
                  S.dot,
                  step.state === 'done' && S.dotDone,
                  step.state === 'current' && S.dotCurrent,
                ]} />
                {i < steps.length - 1 && (
                  <View style={[S.line, step.state === 'done' && S.lineDone]} />
                )}
              </View>
              <Text style={[
                S.stepLabel,
                step.state === 'pending' && S.stepPending,
                step.state === 'current' && S.stepCurrent,
              ]}>
                {step.label}
              </Text>
            </View>
          ))}
        </Card>

        {/* Jump to the offer when one exists */}
        {offer && (
          <AppButton
            label={t(STR.viewOffer)}
            variant="yellow"
            onPress={() => router.push(`/milk/offer-detail?id=${offer.id}`)}
          />
        )}
        <View style={{ height: 24 }} />
      </ScrollView>
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  cardBorder: { borderWidth: 1, borderColor: c.border },
  timelineCard: { borderWidth: 1 },
  back: { fontSize: 16, color: c.blueText, fontWeight: '700', marginBottom: 12 },
  errorText: { fontSize: 15, color: c.redText, textAlign: 'center' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  litres: { fontSize: 24, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
  sub: { fontSize: 13, color: c.textMuted, marginTop: 4 },
  cardTitle: { fontSize: 16, color: c.text, fontFamily: 'BricolageGrotesque_700Bold', marginBottom: 16 },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start' },
  dotCol: { width: 24, alignItems: 'center' },
  dot: { width: 16, height: 16, borderRadius: 8, backgroundColor: c.line, borderWidth: 2, borderColor: c.textMuted },
  dotDone: { backgroundColor: c.fillGreen, borderColor: c.gGreen },
  dotCurrent: { backgroundColor: c.fillYellow, borderColor: c.gYellow },
  line: { width: 2, height: 28, backgroundColor: c.line, marginVertical: 2 },
  lineDone: { backgroundColor: c.gGreen },
  stepLabel: { fontSize: 15, color: c.text, fontWeight: '600', marginLeft: 12, paddingTop: 1 },
  stepPending: { color: c.textMuted, fontWeight: '400' },
  stepCurrent: { color: c.greenText, fontWeight: '700' },
});
