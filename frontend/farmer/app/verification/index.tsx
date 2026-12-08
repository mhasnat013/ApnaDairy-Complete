// REDESIGN v4 (2026-12-04): contrast rebuild — tracker sits on a sand
// band; status cards already tinted. Logic, routes, service calls unchanged.
// app/verification/index.tsx
// SuperAdmin verification status tracker.
// Reads the REAL status from verificationService.getVerificationStatus():
//   pending  -> amber "in progress" card + Refresh (real re-check)
//   verified -> green card + "Get started" to the home dashboard
//   rejected -> red card with the REAL backend rejection reason + "Resubmit"
//              back to onboarding Step 1 (Step 1 prefills saved data).
// No mock reasons, no dead buttons.

import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Screen } from '../../src/components/common/Screen';
import { AppButton } from '../../src/components/common/AppButton';
import { Card } from '../../src/components/common/Card';
import { StatusBadge } from '../../src/components/common/StatusBadge';
import { useTheme } from '../../src/theme/ThemeContext';
import { useLanguage } from '../../src/i18n/LanguageContext';
import { ErrorPopup } from '../../src/components/common/ErrorPopup';
import {
  getVerificationStatus,
  type VerificationResult,
} from '../../src/services/verificationService';

// LOCAL TOKEN — hoisted: shared c.white token now lives in src/theme/colors.ts;
// as a shared `white` token: pure white text on coloured fills in BOTH
// modes. c.surface is white in light mode but deep green (#0f4d36) in dark
// mode, so it cannot be used as text on a green dot.
const WHITE = '#ffffff'; // == c.white (theme token) — module-level StyleSheet cannot call useTheme

// User-visible strings (English + Urdu) for this screen.
const STR = {
  verificationStatus: { en: 'Verification status', ur: 'تصدیق کی صورتحال' },
  pleaseWait: { en: 'Please wait', ur: 'براہ کرم انتظار کریں' },
  waitText: { en: 'The SuperAdmin is reviewing your details. This may take 24-48 hours. You will be notified as soon as you are approved.', ur: 'سپر ایڈمن آپ کی تفصیلات کا جائزہ لے رہا ہے۔ اس میں 24 سے 48 گھنٹے لگ سکتے ہیں۔ منظوری ملتے ہی آپ کو اطلاع دی جائے گی۔' },
  congratulations: { en: 'Congratulations', ur: 'مبارک ہو' },
  verifiedText: { en: 'Your verification is complete. Now choose the area manager you will sell your milk to.', ur: 'آپ کی تصدیق مکمل ہو گئی۔ اب وہ ایریا مینیجر منتخب کریں جسے آپ دودھ بیچیں گے۔' },
  selectManager: { en: 'Select your manager', ur: 'اپنا مینیجر منتخب کریں' },
  getStarted: { en: 'Get started', ur: 'شروع کریں' },
  reason: { en: 'Reason', ur: 'وجہ' },
  resubmit: { en: 'Resubmit details', ur: 'تفصیلات دوبارہ جمع کرائیں' },
  refreshStatus: { en: 'Refresh status', ur: 'اسٹیٹس تازہ کریں' },
  approved: { en: 'Approved', ur: 'منظور شدہ' },
  rejected: { en: 'Rejected', ur: 'مسترد' },
  inProgress: { en: 'Verification in progress', ur: 'تصدیق جاری ہے' },
  stageDetails: { en: 'Details', ur: 'تفصیلات' },
  stageVerification: { en: 'Verification', ur: 'تصدیق' },
  stageApproval: { en: 'Approval', ur: 'منظوری' },
};

/** The three onboarding stages shown in the tracker (STR keys). */
const STAGES = ['stageDetails', 'stageVerification', 'stageApproval'] as const;

/** Map a backend verification state to the active tracker stage index. */
function stageIndexFor(status: VerificationResult['status']): number {
  switch (status) {
    case 'verified':
      return 2;
    case 'rejected':
      return 1;
    default:
      return 1;
  }
}

/** Horizontal 3-stage progress tracker: check marks for finished stages,
 *  an amber ring for the current stage, and center-to-center connectors. */
function StageTracker({ active }: { active: number }): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  return (
    <View style={S.tracker}>
      {STAGES.map((labelKey, i) => {
        const label = t(STR[labelKey]);
        const done = i < active;
        const current = i === active;
        return (
          <View key={label} style={S.stage}>
            {i < STAGES.length - 1 ? (
              <View style={[S.connector, done && S.connectorDone]} />
            ) : null}
            <View
              style={[
                S.dot,
                done && S.dotDone,
                current && S.dotCurrent,
              ]}
            >
              {done ? <Text style={S.dotCheck}>✓</Text> : null}
              {current ? <View style={S.dotInner} /> : null}
            </View>
            <Text style={[S.stageLabel, (done || current) && S.stageLabelOn]}>
              {label}
            </Text>
            {/* label is t(STR[labelKey]) from above */}
          </View>
        );
      })}
    </View>
  );
}

/** Verification status screen. */
export default function VerificationStatusScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  /** Load the real verification state from the backend. */
  const loadStatus = useCallback(async () => {
    setError('');
    const v = await getVerificationStatus();
    setResult(v);
  }, []);

  // Load once when the screen opens.
  useEffect(() => {
    loadStatus()
      .catch(() => setError('Status could not be loaded. Please try again.'))
      .finally(() => setLoading(false));
  }, [loadStatus]);

  /** Re-check the status (the SuperAdmin may have decided since). */
  async function refresh(): Promise<void> {
    setRefreshing(true);
    try {
      await loadStatus();
    } catch {
      setError('Refresh failed. Please try again.');
    } finally {
      setRefreshing(false);
    }
  }

  if (loading || !result) {
    return (
      <Screen title={t(STR.verificationStatus)}>
        <View style={S.center}>
          {error ? (
            <ErrorPopup
              visible
              message={error}
              onClose={() => setError('')}
              onRetry={() => {
                setLoading(true);
                loadStatus()
                  .catch(() => setError('Status could not be loaded. Please try again.'))
                  .finally(() => setLoading(false));
              }}
              dismissable={false}
            />
          ) : (
            <ActivityIndicator size="large" color={c.success} />
          )}
        </View>
      </Screen>
    );
  }

  const badgeStatus = result.status === 'verified' ? 'APPROVED' : result.status === 'rejected' ? 'REJECTED' : 'PENDING';
  const badgeLabel = result.status === 'verified' ? 'Approved' : result.status === 'rejected' ? 'Rejected' : 'Verification in progress';

  return (
    <Screen title={t(STR.verificationStatus)}>
      <View style={S.trackerBand}>
        <StageTracker active={stageIndexFor(result.status)} />
      </View>
      <View style={{ height: 20 }} />

      {result.status === 'pending' ? (
        <Card style={[S.statusCard, S.cardPending]}>
          <View style={S.badgeRow}>
            <StatusBadge status={badgeStatus} label={badgeLabel} />
          </View>
          <Text style={S.cardTitle}>{t(STR.pleaseWait)}</Text>
          <Text style={S.cardText}>
            The SuperAdmin is reviewing your details. This may take 24-48 hours.
            You will be notified as soon as you are approved.
          </Text>
          <View style={S.action}>
            <AppButton label={t(STR.refreshStatus)} onPress={refresh} loading={refreshing} variant="outline" />
          </View>
        </Card>
      ) : null}

      {result.status === 'verified' ? (
        <Card style={[S.statusCard, S.cardVerified]}>
          <View style={S.badgeRow}>
            <StatusBadge status={badgeStatus} label={badgeLabel} />
          </View>
          <Text style={S.cardTitle}>{t(STR.congratulations)}</Text>
          <Text style={S.cardText}>
            Your verification is complete. Now choose the area manager you will sell your milk to.
          </Text>
          <View style={S.action}>
            <AppButton label={t(STR.selectManager)} onPress={() => router.replace('/(tabs)/managers')} />
          </View>
          <View style={S.action}>
            <AppButton label={t(STR.getStarted)} onPress={() => router.replace('/(tabs)/home')} variant="outline" />
          </View>
        </Card>
      ) : null}

      {result.status === 'rejected' ? (
        <Card style={[S.statusCard, S.cardRejected]}>
          <View style={S.badgeRow}>
            <StatusBadge status={badgeStatus} label={badgeLabel} />
          </View>
          <Text style={S.cardTitle}>{t(STR.reason)}</Text>
          <Text style={S.cardText}>
            {result.rejection_reason?.trim()
              ? result.rejection_reason
              : 'Your details were not approved. Please check them and submit again.'}
          </Text>
          <View style={S.action}>
            <AppButton label={t(STR.resubmit)} onPress={() => router.push('/onboarding/personal')} />
          </View>
        </Card>
      ) : null}

      <ErrorPopup visible={!!error} message={error} onClose={() => setError('')} onRetry={() => void refresh()} />
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  trackerBand: {
    backgroundColor: c.surfaceAlt,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 14,
    marginTop: 8,
  },
  errorBox: { width: '100%', alignItems: 'center' },
  tracker: { flexDirection: 'row', marginTop: 8, marginBottom: 8 },
  stage: { flex: 1, alignItems: 'center' },
  connector: {
    position: 'absolute',
    top: 18,
    left: '50%',
    right: '-50%',
    height: 3,
    borderRadius: 2,
    backgroundColor: c.line,
  },
  connectorDone: { backgroundColor: c.primary },
  dot: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotDone: { backgroundColor: c.primary },
  dotCurrent: { backgroundColor: c.accent, borderWidth: 4, borderColor: c.amberTint },
  dotCheck: { color: WHITE, fontSize: 18, fontFamily: 'BricolageGrotesque_700Bold' },
  dotInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: c.primaryDeep },
  stageLabel: {
    fontSize: 13,
    color: c.textMuted,
    marginTop: 8,
    fontFamily: 'BricolageGrotesque_600SemiBold',
    textAlign: 'center',
  },
  stageLabelOn: { color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
  statusCard: { marginTop: 8, padding: 24 },
  cardPending: { borderWidth: 2, borderColor: c.accent, backgroundColor: c.amberTint },
  cardVerified: { borderWidth: 2, borderColor: c.success, backgroundColor: c.successTint },
  cardRejected: { borderWidth: 2, borderColor: c.danger, backgroundColor: c.dangerTint },
  badgeRow: { alignItems: 'flex-start', marginBottom: 4 },
  cardTitle: {
    fontSize: 28,
    color: c.text,
    marginTop: 12,
    fontFamily: 'BricolageGrotesque_700Bold',
  },
  cardText: {
    fontSize: 17,
    color: c.text,
    marginTop: 10,
    lineHeight: 26,
    fontFamily: 'BricolageGrotesque_400Regular',
  },
  action: { marginTop: 20 },
  error: { color: c.danger, fontSize: 14, marginTop: 12, textAlign: 'center', fontFamily: 'BricolageGrotesque_400Regular' },
});
