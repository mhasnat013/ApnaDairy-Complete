// Rider onboarding step 3 — uploads (all 7 compulsory before submit).
// Bike front + back, bike copy (registration) front + back, CNIC front +
// back, and a selfie. Follows the customer verification upload pattern:
// pickImage() -> uploadRiderDocument() (multipart, compressed to 500 KB).
// Submit files the verification for SuperAdmin review; the rider can then
// wait on the profile verification page until approved.
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@shared/theme/ThemeContext';
import { BackButton } from '@shared/components/common/BackButton';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { AppButton } from '@shared/components/common/AppButton';
import { pickImage } from '@shared/utils/imagePicker';
import {
  RIDER_DOC_TYPES,
  listRiderDocuments,
  submitRiderVerification,
  uploadRiderDocument,
  type RiderDocType,
} from '@rider/services/riderService';

// Ink label on fillYellow fills (theme contract; no ink token exists).
const ON_YELLOW = '#14231a';

const STR = {
  title: { en: 'Your documents', ur: 'آپ کے دستاویزات' },
  subtitle: { en: 'Upload all 7 photos. They are checked once by our team.', ur: 'ساتوں تصاویر اپ لوڈ کریں۔ ہماری ٹیم انہیں ایک بار چیک کرتی ہے۔' },
  bike_front: { en: 'Bike photo — front', ur: 'بائیک کی تصویر — سامنے سے' },
  bike_back: { en: 'Bike photo — back', ur: 'بائیک کی تصویر — پیچھے سے' },
  bike_copy_front: { en: 'Bike registration copy — front', ur: 'بائیک کی رجسٹریشن کاپی — سامنے سے' },
  bike_copy_back: { en: 'Bike registration copy — back', ur: 'بائیک کی رجسٹریشن کاپی — پیچھے سے' },
  cnic_front: { en: 'CNIC — front', ur: 'شناختی کارڈ — سامنے سے' },
  cnic_back: { en: 'CNIC — back', ur: 'شناختی کارڈ — پیچھے سے' },
  selfie: { en: 'Selfie', ur: 'سیلفی' },
  uploaded: { en: 'Uploaded', ur: 'اپ لوڈ ہو گئی' },
  upload: { en: 'Upload photo', ur: 'تصویر اپ لوڈ کریں' },
  uploading: { en: 'Uploading…', ur: 'اپ لوڈ ہو رہی ہے…' },
  pickFailed: { en: 'Could not pick a photo. Please try again.', ur: 'تصویر منتخب نہیں ہو سکی۔ دوبارہ کوشش کریں۔' },
  submit: { en: 'Submit for verification', ur: 'تصدیق کے لیے جمع کروائیں' },
  missing: { en: 'Please upload all 7 photos first.', ur: 'براہ کرم پہلے ساتوں تصاویر اپ لوڈ کریں۔' },
  failedLoad: { en: 'Documents could not be loaded.', ur: 'دستاویزات لوڈ نہیں ہو سکیں۔' },
};

const LABELS: Record<RiderDocType, keyof typeof STR> = {
  bike_front: 'bike_front',
  bike_back: 'bike_back',
  bike_copy_front: 'bike_copy_front',
  bike_copy_back: 'bike_copy_back',
  cnic_front: 'cnic_front',
  cnic_back: 'cnic_back',
  selfie: 'selfie',
};

export default function RiderOnboardingDocuments() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const router = useRouter();
  const [uploaded, setUploaded] = useState<Record<string, boolean>>({});
  const [busyKind, setBusyKind] = useState<RiderDocType | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const docs = await listRiderDocuments();
      const map: Record<string, boolean> = {};
      for (const d of docs) if (d.path) map[d.doc_type] = true;
      setUploaded(map);
    } catch (e) {
      setError(e instanceof Error ? e.message : t(STR.failedLoad));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const pick = useCallback(async (kind: RiderDocType) => {
    setError(null);
    const file = await pickImage();
    if (!file) { setError(t(STR.pickFailed)); return; }
    setBusyKind(kind);
    try {
      await uploadRiderDocument(file.uri, file.name, file.mimeType, kind);
      setUploaded((prev) => ({ ...prev, [kind]: true }));
    } catch (e) {
      setError(e instanceof Error ? e.message : t(STR.failedLoad));
    } finally {
      setBusyKind(null);
    }
  }, [t]);

  const submit = useCallback(async () => {
    if (!RIDER_DOC_TYPES.every((k) => uploaded[k])) { setError(t(STR.missing)); return; }
    setSubmitting(true);
    try {
      await submitRiderVerification();
      router.replace('/(rider)/profile/verification');
    } catch (e) {
      setError(e instanceof Error ? e.message : t(STR.failedLoad));
    } finally {
      setSubmitting(false);
    }
  }, [uploaded, router, t]);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={c.blueText} />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ padding: 20, paddingBottom: 32 }}
    >
      <ErrorPopup message={error} visible={!!error} onClose={() => setError(null)} />
      <View style={{ alignSelf: 'flex-start', marginBottom: 12 }}><BackButton fallback="/(rider)/home" /></View>
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 24, color: c.text }}>
        {t(STR.title)}
      </Text>
      <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 4 }}>
        {t(STR.subtitle)}
      </Text>
      {RIDER_DOC_TYPES.map((kind, i) => {
        const done = !!uploaded[kind];
        const busy = busyKind === kind;
        return (
          <View
            key={kind}
            style={{
              flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
              backgroundColor: done ? c.greenTint : [c.blueTint, c.yellowTint, c.redTint, c.greenTint][i % 4], borderColor: c.border, borderWidth: 1,
              borderRadius: 20, padding: 16, marginTop: 12,
            }}
          >
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
              <Ionicons
                name={done ? 'checkmark-circle' : 'camera-outline'}
                size={26}
                color={done ? c.greenText : c.textMuted}
              />
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.text, marginLeft: 12, flex: 1 }}>
                {t(STR[LABELS[kind]])}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => void pick(kind)}
              disabled={busy}
              accessibilityRole="button"
              style={{
                height: 44, borderRadius: 999, paddingHorizontal: 16,
                backgroundColor: done ? c.fillGreen : c.fillYellow,
                alignItems: 'center', justifyContent: 'center', marginLeft: 12,
              }}
            >
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: done ? c.white : ON_YELLOW }}>
                {busy ? t(STR.uploading) : done ? t(STR.uploaded) : t(STR.upload)}
              </Text>
            </TouchableOpacity>
          </View>
        );
      })}
      <View style={{ marginTop: 24 }}>
        <AppButton label={t(STR.submit)} onPress={() => void submit()} loading={submitting} />
      </View>
    </ScrollView>
  );
}
