// Customer verification: status + CNIC/profile-photo upload + submit.
import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator, Alert, TextInput } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Screen } from '../../../src/components/common/Screen';
import { Card } from '../../../src/components/common/Card';
import { AppButton } from '../../../src/components/common/AppButton';
import { useTheme } from '../../../src/theme/ThemeContext';
import { useLanguage, type LangEntry } from '../../../src/i18n/LanguageContext';
import { STR_COMMON } from '../../../src/i18n/common';
import { friendlyErrorMessage } from '../../../src/components/common/ErrorPopup';
import {
  verificationStatus, uploadVerificationDocument, submitVerification, getProfile,
  type VerificationStatus, type DocType,
} from '../../../src/services/customer/accountService';
import type { UploadFile } from '../../../src/api/b2cClient';
import { pickImage } from '../../../src/utils/imagePicker';
import { clearSession } from '../../../src/api/client';

// Ink label on yellow fills (Google yellow #FBBC04) — same in both modes;
// the palette contract has no ink token, so this local const is the label colour.
const INK = '#202124';


const STR: Record<string, LangEntry> = {
  title: { en: 'Verification', ur: 'تصدیق' },
  subtitle: { en: 'Account verification', ur: 'اکاؤنٹ کی تصدیق' },
  status: { en: 'Status', ur: 'حیثیت' },
  approved: { en: 'Verified — you can place orders.', ur: 'تصدیق شدہ — آپ آرڈر دے سکتے ہیں۔' },
  rejected: { en: 'Rejected — please submit again.', ur: 'مسترد — براہ کرم دوبارہ جمع کرائیں۔' },
  submitted: { en: 'Submitted — under review by the SuperAdmin.', ur: 'جمع کرا دیا گیا — سپر ایڈمن کے جائزے میں ہے۔' },
  inReview: { en: 'Under review — the SuperAdmin is checking your documents.', ur: 'جائزے میں ہے — سپر ایڈمن آپ کی دستاویزات چیک کر رہا ہے۔' },
  pending: { en: 'Pending — upload your documents and submit.', ur: 'باقی ہے — اپنی دستاویزات اپ لوڈ کریں اور جمع کرائیں۔' },
  reason: { en: 'Reason', ur: 'وجہ' },
  documents: { en: 'Documents', ur: 'دستاویزات' },
  details: { en: 'Details', ur: 'تفصیلات' },
  cnicFront: { en: 'CNIC front', ur: 'شناختی کارڈ (سامنے)' },
  cnicBack: { en: 'CNIC back', ur: 'شناختی کارڈ (پیچھے)' },
  profilePhoto: { en: 'Profile photo', ur: 'پروفائل تصویر' },
  upload: { en: 'Upload', ur: 'اپ لوڈ کریں' },
  uploaded: { en: 'Uploaded', ur: 'اپ لوڈ ہو گئی' },
  fullNamePh: { en: 'Full name', ur: 'پورا نام' },
  phonePh: { en: 'Phone', ur: 'فون' },
  addressPh: { en: 'Current address', ur: 'موجودہ پتہ' },
  submit: { en: 'Submit for verification', ur: 'تصدیق کے لیے جمع کرائیں' },
  submittedTitle: { en: 'Submitted', ur: 'جمع کرا دیا گیا' },
  submittedBody: { en: 'Your verification has been submitted to the SuperAdmin.', ur: 'آپ کی تصدیق سپر ایڈمن کو جمع کرا دی گئی ہے۔' },
  missing: { en: 'Missing', ur: 'نامکمل' },
  nameRequired: { en: 'Enter your full name.', ur: 'اپنا پورا نام لکھیں۔' },
  phoneRequired: { en: 'Enter your phone number.', ur: 'اپنا فون نمبر لکھیں۔' },
  addressRequired: { en: 'Enter your address.', ur: 'اپنا پتہ لکھیں۔' },
  cnicRequired: { en: 'Upload both the CNIC front and back.', ur: 'شناختی کارڈ کے دونوں رخ اپ لوڈ کریں۔' },
  photoUnavailable: { en: 'Photo', ur: 'تصویر' },
  photoUnavailableBody: { en: 'The photo picker is not available at the moment.', ur: 'تصویر منتخب کرنے والا اس وقت دستیاب نہیں ہے۔' },
  uploadFailed: { en: 'Upload failed', ur: 'اپ لوڈ ناکام ہو گیا' },
  photoTooLarge: { en: 'The photo is too large. Please choose a smaller photo and try again.', ur: 'تصویر بہت بڑی ہے۔ براہ کرم چھوٹی تصویر منتخب کریں اور دوبارہ کوشش کریں۔' },
  uploadTimeout: { en: 'The upload timed out. Please try again.', ur: 'اپ لوڈ کا وقت ختم ہو گیا۔ براہ کرم دوبارہ کوشش کریں۔' },
};

const DOCS: Array<{ type: DocType; label: LangEntry }> = [
  { type: 'cnic_front', label: STR.cnicFront },
  { type: 'cnic_back', label: STR.cnicBack },
  { type: 'profile_photo', label: STR.profilePhoto },
];

function statusEntry(s: string): LangEntry {
  switch (s) {
    case 'approved': return STR.approved;
    case 'rejected': return STR.rejected;
    case 'submitted': return STR.submitted;
    case 'in_review': return STR.inReview;
    default: return STR.pending;
  }
}

// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

// Map upload failures to specific guidance: the client already compresses
// images to 500 KB, so a 413 means compression could not shrink the file
// enough; a timeout is a retry case, not a generic network failure.
function uploadErrorMessage(e: unknown, t: (entry: LangEntry) => string): string {
  const msg = e instanceof Error ? e.message : '';
  if (/failed: 413\b/.test(msg)) return t(STR.photoTooLarge);
  if (/Request timeout/.test(msg)) return t(STR.uploadTimeout);
  return friendlyErrorMessage(e, t(STR.uploadFailed));
}

export default function VerificationScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [status, setStatus] = useState<VerificationStatus | null>(null);
  const [paths, setPaths] = useState<Record<DocType, string | null>>({ cnic_front: null, cnic_back: null, profile_photo: null });
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState<DocType | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const styles = makeStyles(c);

  const load = useCallback(async () => {
    try {
      const [s, p] = await Promise.all([verificationStatus(), getProfile().catch(() => null)]);
      setStatus(s);
      if (p) {
        setFullName([p.first_name, p.last_name].filter(Boolean).join(' '));
        setPhone(p.phone || '');
      }
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); } else { Alert.alert(t(STR_COMMON.error), friendlyErrorMessage(e)); }
    } finally {
      setLoading(false);
    }
  }, [t]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const upload = async (type: DocType) => {
    const file: UploadFile | null = await pickImage();
    if (!file) { Alert.alert(t(STR.photoUnavailable), t(STR.photoUnavailableBody)); return; }
    setUploading(type);
    try {
      const res = await uploadVerificationDocument(type, file);
      setPaths((prev) => ({ ...prev, [type]: res.path }));
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); } else { Alert.alert(t(STR.uploadFailed), uploadErrorMessage(e, t)); }
    } finally {
      setUploading(null);
    }
  };

  const submit = async () => {
    if (!fullName.trim()) { Alert.alert(t(STR.missing), t(STR.nameRequired)); return; }
    if (!phone.trim()) { Alert.alert(t(STR.missing), t(STR.phoneRequired)); return; }
    if (!address.trim()) { Alert.alert(t(STR.missing), t(STR.addressRequired)); return; }
    if (!paths.cnic_front || !paths.cnic_back) {
      Alert.alert(t(STR.missing), t(STR.cnicRequired));
      return;
    }
    setSubmitting(true);
    try {
      await submitVerification({
        full_name: fullName.trim(),
        phone: phone.trim(),
        address: address.trim(),
        cnic_front_path: paths.cnic_front,
        cnic_back_path: paths.cnic_back,
      });
      Alert.alert(t(STR.submittedTitle), t(STR.submittedBody));
      await load();
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); } else { Alert.alert(t(STR_COMMON.error), friendlyErrorMessage(e)); }
    } finally {
      setSubmitting(false);
    }
  };

  const readonly = status?.status === 'approved' || status?.status === 'in_review';

  return (
    <Screen title={t(STR.title)} subtitle={t(STR.subtitle)} backgroundColor={c.background}>
      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={c.greenText} /></View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          {/* Deep-blue status hero: white title + detail on the
              primaryDeep fill; rejection reason sits in a danger-tint box. */}
          <Card style={[styles.card, { backgroundColor: c.primaryDeep }]}>
            <Text style={styles.statusTitle}>{t(STR.status)}: {status?.status || 'pending'}</Text>
            <Text style={styles.statusText}>{t(statusEntry(status?.status || 'pending'))}</Text>
            {status?.status === 'rejected' && status.rejection_reason && (
              <View style={styles.rejectionBox}>
                <Text style={styles.rejection}>{t(STR.reason)}: {status.rejection_reason}</Text>
              </View>
            )}
          </Card>

          {!readonly && (
            <>
              <Text style={styles.section}>{t(STR.documents)}</Text>
              {DOCS.map((d) => (
                <Card key={d.type} style={[styles.card, { backgroundColor: c.blueTint }]}>
                  <View style={styles.docRow}>
                    <Text style={styles.docLabel}>{t(d.label)}</Text>
                    <Pressable
                      style={[styles.uploadBtn, paths[d.type] && styles.uploadedBtn]}
                      onPress={() => upload(d.type)}
                      disabled={uploading !== null}
                    >
                      {uploading === d.type ? (
                        <ActivityIndicator size="small" color={INK} />
                      ) : (
                        <Text style={paths[d.type] ? styles.uploadedText : styles.uploadText}>{paths[d.type] ? t(STR.uploaded) : t(STR.upload)}</Text>
                      )}
                    </Pressable>
                  </View>
                </Card>
              ))}

              <Text style={styles.section}>{t(STR.details)}</Text>
              <TextInput style={styles.input} placeholder={t(STR.fullNamePh)} placeholderTextColor={c.textMuted}
                value={fullName} onChangeText={setFullName} />
              <TextInput style={styles.input} placeholder={t(STR.phonePh)} placeholderTextColor={c.textMuted}
                value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
              <TextInput style={[styles.input, styles.multiline]} placeholder={t(STR.addressPh)}
                placeholderTextColor={c.textMuted} value={address} onChangeText={setAddress}
                multiline numberOfLines={3} textAlignVertical="top" />
              <AppButton label={t(STR.submit)} onPress={submit} loading={submitting} />
            </>
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    scroll: { paddingBottom: 32 },
    card: { marginBottom: 16, borderWidth: 1, borderColor: c.border },
    statusTitle: { fontSize: 16, color: c.white, fontFamily: 'BricolageGrotesque_700Bold', textTransform: 'capitalize' },
    statusText: { fontSize: 14, color: c.white, marginTop: 6, lineHeight: 20 },
    rejectionBox: { backgroundColor: c.redTint, borderRadius: 12, padding: 10, marginTop: 10 },
    rejection: { fontSize: 14, color: c.redText },
    section: { fontSize: 18, color: c.text, fontFamily: 'BricolageGrotesque_700Bold', marginTop: 16, marginBottom: 12 },
    docRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    docLabel: { fontSize: 16, fontWeight: '600', color: c.text },
    uploadBtn: { backgroundColor: c.fillYellow, borderRadius: 8, paddingHorizontal: 20, paddingVertical: 10 },
    // Uploaded state: yellow tint + yellowText label (both modes);
    // white text on the light-green success fill fails dark-mode contrast.
    uploadedBtn: { backgroundColor: c.yellowTint, borderWidth: 1.5, borderColor: c.gYellow },
    uploadText: { color: INK, fontSize: 14, fontWeight: '700' },
    uploadedText: { color: c.yellowText, fontSize: 14, fontWeight: '700' },
    input: {
      backgroundColor: c.greenTint, borderRadius: 16, padding: 14, marginBottom: 12,
      fontSize: 16, color: c.text, borderWidth: 1, borderColor: c.border,
    },
    multiline: { minHeight: 80 },
  });
}
