// Customer KYC verification — status view + document upload + submission.
// Backend stores documents in the customer-documents bucket (private);
// SuperAdmin reviews the submission.
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useTheme } from '../../../src/theme/ThemeContext';
import { useLanguage } from '../../../src/i18n/LanguageContext';
import { clearSession } from '../../../src/api/client';
import { Screen } from '../../../src/components/common/Screen';
import { Card } from '../../../src/components/common/Card';
import { AppButton } from '../../../src/components/common/AppButton';
import { StatusBadge } from '../../../src/components/common/StatusBadge';
import { ErrorPopup, friendlyErrorMessage } from '../../../src/components/common/ErrorPopup';
import {
  getVerificationStatus,
  submitVerification,
  uploadDocument,
  type DocType,
  type VerificationStatus,
} from '../../../src/services/customer/verificationService';

// Ink label on yellow fills (Google yellow #FBBC04) — same in both modes;
// the palette contract has no ink token, so this local const is the label colour.
const INK = '#202124';


const STR = {
  verification: { en: 'Verification', ur: 'تصدیق' },
  cnicFront: { en: 'CNIC — front side', ur: 'شناختی کارڈ — سامنے والا حصہ' },
  cnicBack: { en: 'CNIC — back side', ur: 'شناختی کارڈ — پیچھے والا حصہ' },
  profilePhoto: { en: 'Profile photo (optional)', ur: 'پروفائل تصویر (اختیاری)' },
  accountVerified: { en: 'Account verified', ur: 'اکاؤنٹ کی تصدیق ہو گئی' },
  approvedBody: {
    en: 'Your documents were approved. You can now place orders and request a permanent subscription.',
    ur: 'آپ کی دستاویزات منظور ہو گئی ہیں۔ اب آپ آرڈر کر سکتے ہیں اور مستقل سبسکرپشن کی درخواست کر سکتے ہیں۔',
  },
  verificationRejected: { en: 'Verification rejected', ur: 'تصدیق مسترد کر دی گئی' },
  fixAndResubmit: {
    en: 'Please fix the issue and submit again.',
    ur: 'براہ کرم مسئلہ درست کریں اور دوبارہ جمع کروائیں۔',
  },
  submitAgain: { en: 'Submit again', ur: 'دوبارہ جمع کروائیں' },
  underReview: { en: 'Documents under review', ur: 'دستاویزات زیرِ جائزہ ہیں' },
  underReviewBody: {
    en: 'Your verification was submitted and is waiting for SuperAdmin approval. You can explore the app meanwhile; ordering unlocks after approval.',
    ur: 'آپ کی تصدیق جمع ہو گئی ہے اور سپر ایڈمن کی منظوری کا انتظار ہے۔ اس دوران آپ ایپ دیکھ سکتے ہیں؛ آرڈر منظوری کے بعد ممکن ہوگا۔',
  },
  verifyAccount: { en: 'Verify your account', ur: 'اپنے اکاؤنٹ کی تصدیق کریں' },
  verifyIntro: {
    en: 'Verification is required before ordering. Upload clear photos of your CNIC (front and back). A profile photo is optional.',
    ur: 'آرڈر کرنے سے پہلے تصدیق ضروری ہے۔ اپنے شناختی کارڈ (آگے اور پیچھے) کی واضح تصاویر اپ لوڈ کریں۔ پروفائل تصویر اختیاری ہے۔',
  },
  fullName: { en: 'Full name', ur: 'پورا نام' },
  phone: { en: 'Phone', ur: 'فون نمبر' },
  currentAddress: { en: 'Current address', ur: 'موجودہ پتہ' },
  documents: { en: 'Documents', ur: 'دستاویزات' },
  uploaded: { en: 'Uploaded', ur: 'اپ لوڈ ہو گئی' },
  upload: { en: 'Upload', ur: 'اپ لوڈ کریں' },
  change: { en: 'Change', ur: 'تبدیل کریں' },
  submitForVerification: { en: 'Submit for verification', ur: 'تصدیق کے لیے جمع کروائیں' },
  back: { en: 'Back', ur: 'واپس' },
  fillFields: {
    en: 'Please fill name, phone and address.',
    ur: 'براہ کرم نام، فون اور پتہ درج کریں۔',
  },
  reason: { en: 'Reason', ur: 'وجہ' },
  verified: { en: 'Verified', ur: 'تصدیق شدہ' },
  rejected: { en: 'Rejected', ur: 'مسترد' },
  pending: { en: 'Under review', ur: 'زیرِ جائزہ' },
};

const DOCS: { key: DocType; labelKey: 'cnicFront' | 'cnicBack' | 'profilePhoto'; required: boolean }[] = [
  { key: 'cnic_front', labelKey: 'cnicFront', required: true },
  { key: 'cnic_back', labelKey: 'cnicBack', required: true },
  { key: 'profile_photo', labelKey: 'profilePhoto', required: false },
];

// Docs the backend actually links on submit (VerificationSubmitIn has no
// profile_photo field, so the photo stays optional and is not sent).
const REQUIRED_DOCS: DocType[] = ['cnic_front', 'cnic_back'];

type DocState = Record<DocType, { path?: string; uploading: boolean; error?: string }>;

const emptyDocs = (): DocState => ({
  cnic_front: { uploading: false },
  cnic_back: { uploading: false },
  profile_photo: { uploading: false },
});


// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

// Map upload failures to specific guidance: the client already compresses
// images to 500 KB, so a 413 means compression could not shrink the file
// enough; a timeout is a retry case, not a generic network failure.
function uploadErrorMessage(e: unknown): string {
  const msg = e instanceof Error ? e.message : '';
  if (/failed: 413\b/.test(msg)) return 'The photo is too large. Please choose a smaller photo and try again.';
  if (/Request timeout/.test(msg)) return 'The upload timed out. Please try again.';
  return friendlyErrorMessage(e, 'Upload failed.');
}

type Palette = ReturnType<typeof useTheme>['colors'];
const makeStyles = (c: Palette) =>
  StyleSheet.create({
    list: { gap: 12, paddingBottom: 24 },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingTop: 60 },
    title: { fontSize: 20, color: c.text, fontFamily: 'BricolageGrotesque_700Bold', marginVertical: 8 },
    body: { fontSize: 15, color: c.textMuted, lineHeight: 22, marginBottom: 8 },
    label: { fontSize: 14, fontWeight: '600', color: c.text, marginTop: 10, marginBottom: 6 },
    input: {
      backgroundColor: c.input, borderRadius: 16, paddingHorizontal: 14, height: 48,
      fontSize: 16, color: c.text, borderWidth: 1, borderColor: c.border,
    },
    multiline: { height: 84, textAlignVertical: 'top', paddingTop: 12 },
    error: { color: c.redText, fontSize: 14, textAlign: 'center', marginVertical: 4 },
    docRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.line },
    docInfo: { flex: 1 },
    docLabel: { fontSize: 15, fontWeight: '600', color: c.text },
    docOk: { fontSize: 13, color: c.greenText, marginTop: 2 },
    pickBtn: { backgroundColor: c.fillYellow, borderRadius: 8, paddingHorizontal: 18, paddingVertical: 10 },
    pickText: { color: INK, fontSize: 14, fontWeight: '700' },
    dim: { opacity: 0.5 },
  });

export default function VerificationScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const styles = makeStyles(c);
  const [status, setStatus] = useState<VerificationStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [docs, setDocs] = useState<DocState>(emptyDocs);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setStatus(await getVerificationStatus());
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(e instanceof Error ? e.message : 'Failed to load status.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const pickAndUpload = async (docType: DocType) => {
    setDocs((d) => ({ ...d, [docType]: { ...d[docType], uploading: true, error: undefined } }));
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) throw new Error('Gallery permission denied.');
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.7,
      });
      if (res.canceled || !res.assets?.[0]) {
        setDocs((d) => ({ ...d, [docType]: { ...d[docType], uploading: false } }));
        return;
      }
      const asset = res.assets[0];
      const name = asset.fileName ?? `${docType}.jpg`;
      const mimeType = asset.mimeType ?? 'image/jpeg';
      const out = await uploadDocument(asset.uri, name, mimeType, docType);
      setDocs((d) => ({ ...d, [docType]: { path: out.path, uploading: false } }));
    } catch (e) {
      if (isUnauthorized(e)) {
        setDocs((d) => ({ ...d, [docType]: { ...d[docType], uploading: false } }));
        void clearSession();
        router.replace('/(auth)/login');
        return;
      }
      setDocs((d) => ({
        ...d,
        [docType]: { ...d[docType], uploading: false },
      }));
      const label = DOCS.find((d) => d.key === docType)?.labelKey ?? 'cnicFront';
      setUploadError(`${t(STR[label])} upload failed. ${uploadErrorMessage(e)}`);
    }
  };

  const onSubmit = async () => {
    setFormError(null);
    if (!fullName.trim() || !phone.trim() || !address.trim()) {
      setFormError(t(STR.fillFields));
      return;
    }
    const missing = DOCS.filter((d) => d.required && !docs[d.key].path);
    if (missing.length) {
      setFormError(`Please upload: ${missing.map((d) => t(STR[d.labelKey])).join(', ')}.`);
      return;
    }
    setSubmitting(true);
    try {
      await submitVerification({
        full_name: fullName.trim(),
        phone: phone.trim(),
        address: address.trim(),
        cnic_front_path: docs.cnic_front.path,
        cnic_back_path: docs.cnic_back.path,
      });
      await load();
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setFormError(e instanceof Error ? e.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const renderBody = () => {
    if (loading) {
      return (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={c.greenText} />
        </View>
      );
    }
    if (error || !status) {
      return (
        <View style={styles.center}>
          <ErrorPopup
            visible={!!error}
            message={error ?? 'Something went wrong.'}
            onClose={() => setError(null)}
            onRetry={() => void load()}
            dismissable={false}
          />
        </View>
      );
    }

    const s = (status.status || 'pending').toLowerCase();

    if (s === 'approved') {
      return (
        <Card style={{ backgroundColor: c.blueTint }}>
          <StatusBadge status="APPROVED" label={t(STR.verified)} />
          <Text style={styles.title}>{t(STR.accountVerified)}</Text>
          <Text style={styles.body}>
            {t(STR.approvedBody)}
          </Text>
          <AppButton label={t(STR.back)} onPress={() => router.back()} variant="outline" />
        </Card>
      );
    }

    if (s === 'rejected') {
      return (
        <Card style={{ backgroundColor: c.greenTint }}>
          <StatusBadge status="REJECTED" label={t(STR.rejected)} />
          <Text style={styles.title}>{t(STR.verificationRejected)}</Text>
          {status.rejection_reason ? (
            <Text style={styles.body}>{t(STR.reason)}: {status.rejection_reason}</Text>
          ) : null}
          <Text style={styles.body}>{t(STR.fixAndResubmit)}</Text>
          <AppButton
            label={t(STR.submitAgain)}
            onPress={() => {
              setDocs(emptyDocs());
              setStatus({ status: 'pending' });
            }}
          />
        </Card>
      );
    }

    // Submitted (or in review) without a timestamp is still under review;
    // the old code fell through to the form in that case.
    if (status.submitted_at || s === 'submitted' || s === 'in_review') {
      return (
        <Card style={{ backgroundColor: c.yellowTint }}>
          <StatusBadge status="PENDING" label={t(STR.pending)} />
          <Text style={styles.title}>{t(STR.underReview)}</Text>
          <Text style={styles.body}>
            {t(STR.underReviewBody)}
          </Text>
          <AppButton label={t(STR.back)} onPress={() => router.back()} variant="outline" />
        </Card>
      );
    }

    // No submission yet — show the form.
    return (
      <>
        <Card style={{ backgroundColor: c.redTint }}>
          <Text style={styles.title}>{t(STR.verifyAccount)}</Text>
          <Text style={styles.body}>
            {t(STR.verifyIntro)}
          </Text>
        </Card>

        <Card style={{ backgroundColor: c.blueTint }}>
          <Text style={styles.label}>{t(STR.fullName)}</Text>
          <TextInput style={styles.input} value={fullName} onChangeText={setFullName}
            placeholder="Muhammad Ali" placeholderTextColor={c.textMuted} />
          <Text style={styles.label}>{t(STR.phone)}</Text>
          <TextInput style={styles.input} value={phone} onChangeText={setPhone}
            placeholder="0300 1234567" placeholderTextColor={c.textMuted} keyboardType="phone-pad" />
          <Text style={styles.label}>{t(STR.currentAddress)}</Text>
          <TextInput style={[styles.input, styles.multiline]} value={address} onChangeText={setAddress}
            placeholder="House, street, area, city" placeholderTextColor={c.textMuted} multiline />
        </Card>

        <Card style={{ backgroundColor: c.greenTint }}>
          <Text style={styles.title}>{t(STR.documents)}</Text>
          {DOCS.map((d) => {
            const st = docs[d.key];
            return (
              <View key={d.key} style={styles.docRow}>
                <View style={styles.docInfo}>
                  <Text style={styles.docLabel}>{t(STR[d.labelKey])}</Text>
                  {st.path ? (
                    <Text style={styles.docOk}>{t(STR.uploaded)}</Text>
                  ) : null}
                </View>
                <Pressable
                  style={[styles.pickBtn, st.uploading && styles.dim]}
                  disabled={st.uploading}
                  onPress={() => void pickAndUpload(d.key)}
                >
                  {st.uploading ? (
                    <ActivityIndicator size="small" color={c.white} />
                  ) : (
                    <Text style={styles.pickText}>{st.path ? t(STR.change) : t(STR.upload)}</Text>
                  )}
                </Pressable>
              </View>
            );
          })}
        </Card>

        <AppButton label={t(STR.submitForVerification)} onPress={() => void onSubmit()} loading={submitting} />
      </>
    );
  };

  return (
    <Screen title={t(STR.verification)} subtitle="ApnaDairy" backgroundColor={c.background}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
        {renderBody()}
      </ScrollView>
      <ErrorPopup
        visible={!!formError}
        message={formError}
        onClose={() => setFormError(null)}
      />
      <ErrorPopup
        visible={!!uploadError}
        message={uploadError}
        onClose={() => setUploadError(null)}
      />
    </Screen>
  );
}
