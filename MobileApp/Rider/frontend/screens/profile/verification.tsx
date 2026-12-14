// Rider verification status — what the team has approved so far.
// pending: onboarding not submitted yet. submitted: under review.
// approved: the rider can go online. rejected: reason shown, re-upload.
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTheme } from '@shared/theme/ThemeContext';
import { BackButton } from '@shared/components/common/BackButton';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { AppButton } from '@shared/components/common/AppButton';
import { getRiderMe, type RiderMe } from '@rider/services/riderService';

// Ink label on fillYellow fills (theme contract; no ink token exists).
const ON_YELLOW = '#14231a';

const STR = {
  title: { en: 'Verification status', ur: 'تصدیق کی حالت' },
  pending: { en: 'Not submitted yet', ur: 'ابھی جمع نہیں کروایا گیا' },
  pendingBody: { en: 'Upload your 7 photos and submit them for review.', ur: 'اپنی 7 تصاویر اپ لوڈ کریں اور جائزے کے لیے جمع کروائیں۔' },
  submitted: { en: 'Under review', ur: 'جائزے میں ہے' },
  submittedBody: { en: 'Our team is checking your documents. You will be able to go online after approval.', ur: 'ہماری ٹیم آپ کے دستاویزات چیک کر رہی ہے۔ منظوری کے بعد آپ آن لائن جا سکیں گے۔' },
  approved: { en: 'Approved', ur: 'منظور شدہ' },
  approvedBody: { en: 'You are verified. Go online from Home to receive rides.', ur: 'آپ کی تصدیق ہو گئی ہے۔ رائیڈز حاصل کرنے کے لیے ہوم سے آن لائن جائیں۔' },
  rejected: { en: 'Needs changes', ur: 'تبدیلی درکار ہے' },
  rejectedBody: { en: 'Your documents need changes. Please check the reason below and re-upload.', ur: 'آپ کے دستاویزات میں تبدیلی درکار ہے۔ براہ کرم نیچے وجہ دیکھیں اور دوبارہ اپ لوڈ کریں۔' },
  reason: { en: 'Reason', ur: 'وجہ' },
  uploadDocs: { en: 'Upload documents', ur: 'دستاویزات اپ لوڈ کریں' },
  goHome: { en: 'Go to Home', ur: 'ہوم پر جائیں' },
  failedLoad: { en: 'Verification status could not be loaded.', ur: 'تصدیق کی حالت لوڈ نہیں ہو سکی۔' },
};

export default function RiderVerificationScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [me, setMe] = useState<RiderMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setMe(await getRiderMe());
    } catch (e) {
      setError(e instanceof Error ? e.message : t(STR.failedLoad));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={c.blueText} />
      </View>
    );
  }

  const status = me?.verification_status ?? 'pending';
  const title = status === 'approved' ? t(STR.approved)
    : status === 'submitted' ? t(STR.submitted)
    : status === 'rejected' ? t(STR.rejected)
    : t(STR.pending);
  const body = status === 'approved' ? t(STR.approvedBody)
    : status === 'submitted' ? t(STR.submittedBody)
    : status === 'rejected' ? t(STR.rejectedBody)
    : t(STR.pendingBody);
  const chipBg = status === 'approved' ? c.fillGreen : status === 'rejected' ? c.fillRed : c.fillYellow;
  // Chip label: white on green/red fills, ink on the yellow fill.
  const chipTextColor = status === 'approved' || status === 'rejected' ? c.white : ON_YELLOW;
  const cardTint = status === 'approved' ? c.greenTint : status === 'rejected' ? c.redTint : c.yellowTint;
  const cardHue = status === 'approved' ? c.gGreen : status === 'rejected' ? c.gRed : c.gYellow;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ padding: 20, paddingBottom: 32 }}>
      <ErrorPopup message={error} visible={!!error} onClose={() => setError(null)} />
      <View style={{ alignSelf: 'flex-start', marginBottom: 12 }}><BackButton fallback="/(rider)/home" /></View>
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 24, color: c.text }}>{t(STR.title)}</Text>
      <View style={{ backgroundColor: cardTint, borderColor: c.border, borderWidth: 1, borderLeftWidth: 4, borderLeftColor: cardHue, borderRadius: 20, padding: 16, marginTop: 16 }}>
        <View style={{ alignSelf: 'flex-start', backgroundColor: chipBg, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 13, color: chipTextColor }}>{title}</Text>
        </View>
        <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 15, color: c.text, marginTop: 12 }}>{body}</Text>
        {status === 'rejected' && me?.rider_profile?.rejection_reason ? (
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 8 }}>
            {t(STR.reason)}: {me.rider_profile.rejection_reason}
          </Text>
        ) : null}
      </View>
      <View style={{ marginTop: 20, gap: 12 }}>
        {status === 'pending' || status === 'rejected' ? (
          <AppButton label={t(STR.uploadDocs)} onPress={() => router.push('/(rider)/profile/documents')} />
        ) : null}
        {status === 'approved' ? (
          <AppButton label={t(STR.goHome)} onPress={() => router.replace('/(rider)/home')} />
        ) : null}
      </View>
    </ScrollView>
  );
}
