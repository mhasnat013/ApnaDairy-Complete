// REDESIGN v4 (2026-12-04): contrast rebuild — bordered cards, amber
// reply accent already tinted. Logic, routes, service calls unchanged.
// Complaint detail: full message, status timeline, admin reply card.
import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Screen } from '@shared/components/common/Screen';
import { FarmerBanner } from '@farmer/components/FarmerBits';
import { Card } from '@shared/components/common/Card';
import { StatusBadge } from '@shared/components/common/StatusBadge';
import { ErrorRetry } from '@shared/components/common/ErrorRetry';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import type { Complaint } from '@farmer/types/farmerModels';
import { getComplaint } from '@farmer/services/engagementService';

// LOCAL TOKEN — hoisted: shared c.white token now lives in src/theme/colors.ts;
// as a shared `white` token: pure white text on coloured fills in BOTH
// modes. c.surface is white in light mode but deep green (#0f4d36) in dark
// mode, so it cannot be used as text on a green dot.
const WHITE = '#ffffff'; // == c.white (theme token) — module-level StyleSheet cannot call useTheme

// User-visible strings (English + Urdu) for this screen.
const STR = {
  complaintDetails: { en: 'Complaint details', ur: 'شکایت کی تفصیل' },
  progress: { en: 'Progress', ur: 'پیش رفت' },
  adminResponse: { en: 'Admin response', ur: 'ایڈمن کا جواب' },
  open: { en: 'Open', ur: 'کھلی ہوئی' },
  inReview: { en: 'Under review', ur: 'زیر جائزہ' },
  resolved: { en: 'Resolved', ur: 'حل ہو گئی' },
  submitted: { en: 'Submitted', ur: 'جمع کر دی گئی' },
  review: { en: 'Review', ur: 'جائزہ' },
};


/** Label per complaint status. */
function statusLabel(status: Complaint['status'], t: (e: { en: string; ur: string }) => string): string {
  if (status === 'OPEN') return t(STR.open);
  if (status === 'IN_REVIEW') return t(STR.inReview);
  return t(STR.resolved);
}

/** Timeline step index for a complaint status. */
function stepIndex(status: Complaint['status']): number {
  if (status === 'OPEN') return 0;
  if (status === 'IN_REVIEW') return 1;
  return 2;
}

/** Three-step horizontal status timeline: Submitted > Review > Resolved. */
function Timeline({ status }: { status: Complaint['status'] }) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const steps = [t(STR.submitted), t(STR.review), t(STR.resolved)];
  const active = stepIndex(status);
  return (
    <View style={S.timeline}>
      {steps.map((label, i) => (
        <React.Fragment key={label}>
          <View style={S.step}>
            <View
              style={[
                S.dot,
                i < active && S.dotDone,
                i === active && S.dotActive,
              ]}
            >
              {i < active ? <Text style={S.dotCheck}>✓</Text> : null}
            </View>
            <Text style={[S.stepLabel, i <= active && S.stepLabelActive]}>{label}</Text>
          </View>
          {i < steps.length - 1 && (
            <View style={[S.connector, i < active && S.connectorDone]} />
          )}
        </React.Fragment>
      ))}
    </View>
  );
}

/** Complaint detail screen. */
export default function ComplaintDetailScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const { id } = useLocalSearchParams<{ id: string }>();
  const [complaint, setComplaint] = useState<Complaint | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /** Load the complaint by id. */
  const load = useCallback(async () => {
    try {
      setError(null);
      setLoading(true);
      setComplaint(await getComplaint(id ?? ''));
    } catch {
      setError('Could not load the complaint details.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  React.useEffect(() => { load(); }, [load]);

  if (loading) {
    return (
      <Screen title={t(STR.complaintDetails)}>
        <View style={S.center}><ActivityIndicator size="large" color={c.success} /></View>
      </Screen>
    );
  }

  if (error || !complaint) {
    return (
      <Screen title={t(STR.complaintDetails)}>
        <ErrorRetry message={error ?? 'Complaint not found.'} onRetry={load} />
      </Screen>
    );
  }

  return (
    <Screen title={t(STR.complaintDetails)}>
      <ScrollView contentContainerStyle={S.body}>
        <FarmerBanner kind="shop" title={t(STR.complaintDetails)} height={110} />
        <Card style={S.cardBorder}>
          <View style={S.rowTop}>
            <Text style={S.category}>{complaint.category}</Text>
            <StatusBadge status={complaint.status} label={statusLabel(complaint.status, t)} />
          </View>
          <Text style={S.message}>{complaint.message}</Text>
          <Text style={S.date}>{complaint.date}</Text>
        </Card>

        <Text style={S.section}>{t(STR.progress)}</Text>
        <Card style={S.cardBorder}>
          <Timeline status={complaint.status} />
        </Card>

        {complaint.adminReply && (
          <>
            <Text style={S.section}>{t(STR.adminResponse)}</Text>
            <Card style={S.replyCard}>
              <Text style={S.reply}>{complaint.adminReply}</Text>
            </Card>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 48 },
  body: { paddingBottom: 24 },
  cardBorder: { borderWidth: 1, borderColor: c.border },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  category: { fontSize: 13, color: c.textMuted, fontFamily: 'BricolageGrotesque_700Bold' },
  message: { fontSize: 16, color: c.text, lineHeight: 24, fontFamily: 'BricolageGrotesque_400Regular' },
  date: { fontSize: 12, color: c.textMuted, marginTop: 10, fontFamily: 'BricolageGrotesque_400Regular' },
  section: { fontSize: 18, color: c.text, marginTop: 20, marginBottom: 12, fontFamily: 'BricolageGrotesque_700Bold' },
  timeline: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 10 },
  step: { alignItems: 'center', width: 72 },
  dot: {
    width: 28,
    height: 28,
    borderRadius: 16,
    backgroundColor: c.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotDone: { backgroundColor: c.primary, borderWidth: 2, borderColor: c.accent },
  dotActive: { backgroundColor: c.accent, borderWidth: 4, borderColor: c.amberTint },
  dotCheck: { color: WHITE, fontSize: 15, fontFamily: 'BricolageGrotesque_700Bold' },
  stepLabel: { fontSize: 12, color: c.textMuted, marginTop: 8, fontFamily: 'BricolageGrotesque_600SemiBold' },
  stepLabelActive: { color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
  connector: { flex: 1, height: 3, borderRadius: 2, backgroundColor: c.line, marginTop: 13 },
  connectorDone: { backgroundColor: c.primary },
  replyCard: { borderWidth: 1, borderColor: c.border, borderLeftWidth: 4, borderLeftColor: c.accent },
  reply: { fontSize: 15, color: c.text, lineHeight: 23 },
});
