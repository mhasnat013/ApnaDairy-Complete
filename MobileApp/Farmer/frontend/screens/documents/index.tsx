// REDESIGN v4 (2026-12-04): contrast rebuild — bordered progress + row
// cards, designed empty-state panel. Logic, routes, service calls unchanged.
// Documents tab — every verification document the farmer has uploaded
// (CNIC front/back, profile photo, farm photo), with a re-upload button
// on each so the farmer can replace a photo when the SuperAdmin asks.
// Real data + real uploads via documentsService.

import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Screen } from '@shared/components/common/Screen';
import { FarmerBanner } from '@farmer/components/FarmerBits';
import { Card } from '@shared/components/common/Card';
import { StatusBadge } from '@shared/components/common/StatusBadge';
import { ErrorRetry } from '@shared/components/common/ErrorRetry';
import { EmptyState } from '@shared/components/common/EmptyState';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import {
  DocumentInfo,
  DocumentKind,
  listDocuments,
  uploadDocument,
} from '@farmer/services/documentsService';

// GOOGLE THEME: blue progress card, document rows rotate blue/green/
// yellow/red tints, upload = fillBlue + white label, re-upload = blue
// outline + blueText. Done avatar green tint, todo yellow tint.

// User-visible strings (English + Urdu) for this screen.
const STR = {
  documents: { en: 'Documents', ur: 'دستاویزات' },
  subtitle: { en: 'Your verification documents. You can re-upload any photo if needed.', ur: 'آپ کی تصدیقی دستاویزات۔ ضرورت پڑنے پر کوئی بھی تصویر دوبارہ اپ لوڈ کر سکتے ہیں۔' },
  uploaded: { en: 'Uploaded', ur: 'اپ لوڈ ہو گئی' },
  notUploaded: { en: 'Not uploaded', ur: 'اپ لوڈ نہیں ہوئی' },
  upload: { en: 'Upload', ur: 'اپ لوڈ کریں' },
  reupload: { en: 'Re-upload', ur: 'دوبارہ اپ لوڈ کریں' },
  complete: { en: 'Complete', ur: 'مکمل' },
  allDocs: { en: 'All documents are in place.', ur: 'تمام دستاویزات موجود ہیں۔' },
  uploadEvery: { en: 'Upload every document to finish verification.', ur: 'تصدیق مکمل کرنے کے لیے ہر دستاویز اپ لوڈ کریں۔' },
  noDocs: { en: 'No documents', ur: 'کوئی دستاویز نہیں' },
  noDocsMsg: { en: 'Upload your documents to complete verification.', ur: 'تصدیق مکمل کرنے کے لیے اپنی دستاویزات اپ لوڈ کریں۔' },
  cnicFront: { en: 'CNIC — front side', ur: 'شناختی کارڈ — سامنے والا حصہ' },
  cnicFrontHint: { en: 'Front side of your national ID card', ur: 'اپنے قومی شناختی کارڈ کا سامنے والا حصہ' },
  cnicBack: { en: 'CNIC — back side', ur: 'شناختی کارڈ — پچھلا حصہ' },
  cnicBackHint: { en: 'Back side of your national ID card', ur: 'اپنے قومی شناختی کارڈ کا پچھلا حصہ' },
  profilePhoto: { en: 'Profile photo', ur: 'پروفائل تصویر' },
  profilePhotoHint: { en: 'A clear photo of your face', ur: 'اپنے چہرے کی واضح تصویر' },
  farmPhoto: { en: 'Farm photo', ur: 'فارم کی تصویر' },
  farmPhotoHint: { en: 'A photo of your farm or dairy', ur: 'اپنے فارم یا ڈیری کی تصویر' },
};

// Document slots accepted by the backend, in display order (labels are STR keys).
const SLOTS: { kind: DocumentKind; labelKey: 'cnicFront' | 'cnicBack' | 'profilePhoto' | 'farmPhoto'; hintKey: 'cnicFrontHint' | 'cnicBackHint' | 'profilePhotoHint' | 'farmPhotoHint'; mark: string }[] = [
  { kind: 'cnic_front', labelKey: 'cnicFront', hintKey: 'cnicFrontHint', mark: 'CF' },
  { kind: 'cnic_back', labelKey: 'cnicBack', hintKey: 'cnicBackHint', mark: 'CB' },
  { kind: 'profile_photo', labelKey: 'profilePhoto', hintKey: 'profilePhotoHint', mark: 'PP' },
  { kind: 'farm_photo', labelKey: 'farmPhoto', hintKey: 'farmPhotoHint', mark: 'FP' },
];

// Picks one photo from the gallery, uploads it, and refreshes the list.
async function pickAndUpload(kind: DocumentKind): Promise<void> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new Error('Photo access is needed to upload the document.');
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    allowsEditing: false,
    quality: 0.8,
  });
  if (result.canceled || !result.assets || result.assets.length === 0) {
    return; // The farmer cancelled the picker; nothing to upload.
  }
  const asset = result.assets[0];
  await uploadDocument(kind, asset.uri, asset.fileName ?? `${kind}.jpg`);
}

// Documents tab screen.
export default function DocumentsScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const [docs, setDocs] = useState<DocumentInfo[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState<DocumentKind | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Loads the farmer's uploaded documents.
  const load = useCallback(async () => {
    try {
      setError(null);
      setDocs(await listDocuments());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Documents could not be loaded. Please try again.');
    }
  }, []);

  // Initial load with a full-screen spinner.
  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  // Re-uploads one document slot, then refreshes the list.
  const reupload = useCallback(
    async (kind: DocumentKind) => {
      try {
        setUploadError(null);
        setUploading(kind);
        await pickAndUpload(kind);
        await load();
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
      } finally {
        setUploading(null);
      }
    },
    [load],
  );

  const byKind = new Map(docs.map((d) => [d.kind, d]));
  const uploadedCount = SLOTS.filter(({ kind }) => byKind.get(kind)?.path).length;

  if (loading) {
    return (
      <Screen title={t(STR.documents)}>
        <View style={S.center}>
          <ActivityIndicator size="large" color={c.success} />
        </View>
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen title={t(STR.documents)}>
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
    <Screen
      title={t(STR.documents)}
      subtitle={t(STR.subtitle)}
    >
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={S.list}>
        <FarmerBanner kind="farm" title={t(STR.documents)} subtitle={t(STR.subtitle)} height={120} />
        {uploadError ? (
          <View style={S.errorBanner}>
            <Text style={S.errorBannerText}>{uploadError}</Text>
          </View>
        ) : null}
        <Card style={[S.progressCard, { backgroundColor: c.blueTint, borderColor: c.gBlue }]}>
          <View style={S.progressRow}>
            <View style={S.progressText}>
              <Text style={[S.progressLabel, { color: c.blueText }]}>
                {uploadedCount} of {SLOTS.length} uploaded
              </Text>
              <Text style={S.progressHint}>
                {uploadedCount === SLOTS.length
                  ? 'All documents are in place.'
                  : 'Upload every document to finish verification.'}
              </Text>
            </View>
            {uploadedCount === SLOTS.length ? (
              <StatusBadge status="COMPLETED" label={t(STR.complete)} />
            ) : null}
          </View>
          <View style={S.progressTrack}>
            <View
              style={[
                S.progressFill,
                { width: `${(uploadedCount / SLOTS.length) * 100}%` },
              ]}
            />
          </View>
        </Card>
        {SLOTS.map(({ kind, labelKey, hintKey, mark }, i) => {
          const doc = byKind.get(kind);
          const uploaded = Boolean(doc && doc.path);
          const isUploading = uploading === kind;
          const rowTint = [c.blueTint, c.greenTint, c.yellowTint, c.redTint][i % 4];
          const rowHue = [c.gBlue, c.gGreen, c.gYellow, c.gRed][i % 4];
          return (
            <Card key={kind} style={[S.row, { backgroundColor: rowTint, borderColor: rowHue }]}>
              <View
                style={[
                  S.avatar,
                  uploaded ? S.avatarDone : S.avatarTodo,
                ]}
              >
                <Text
                  style={[
                    S.avatarMark,
                    uploaded ? S.avatarMarkDone : S.avatarMarkTodo,
                  ]}
                >
                  {mark}
                </Text>
              </View>
              <View style={S.rowText}>
                <Text style={S.label}>{t(STR[labelKey])}</Text>
                <Text style={S.hint}>{t(STR[hintKey])}</Text>
                <View style={S.badgeWrap}>
                  {uploaded ? (
                    <StatusBadge status="COMPLETED" label={t(STR.uploaded)} />
                  ) : (
                    <StatusBadge status="PENDING" label={t(STR.notUploaded)} />
                  )}
                </View>
              </View>
              {isUploading ? (
                <ActivityIndicator color={c.success} style={S.uploadSlot} />
              ) : (
                <Pressable
                  style={[S.uploadBtn, uploaded && S.uploadBtnRe]}
                  onPress={() => reupload(kind)}
                >
                  <Text style={[S.uploadBtnText, uploaded && S.uploadBtnTextRe]}>
                    {uploaded ? 'Re-upload' : 'Upload'}
                  </Text>
                </Pressable>
              )}
            </Card>
          );
        })}
        {docs.length === 0 && (
          <View style={[S.emptyPanel, { backgroundColor: c.blueTint }]}>
            <EmptyState title={t(STR.noDocs)} message={t(STR.noDocsMsg)} />
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 48 },
  list: { paddingBottom: 24 },
  errorBanner: {
    backgroundColor: c.redTint,
    borderRadius: 20,
    padding: 12,
    marginBottom: 12,
  },
  errorBannerText: {
    fontSize: 14,
    color: c.redText,
    fontFamily: 'BricolageGrotesque_600SemiBold',
  },
  progressCard: {
    marginBottom: 16, borderWidth: 1,
    shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 }, elevation: 2,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  progressText: { flex: 1, marginRight: 12 },
  progressLabel: {
    fontSize: 20,
    fontFamily: 'BricolageGrotesque_700Bold',
  },
  progressHint: {
    fontSize: 13,
    color: c.textMuted,
    marginTop: 4,
    fontFamily: 'BricolageGrotesque_500Medium',
  },
  progressTrack: {
    height: 12,
    borderRadius: 6,
    backgroundColor: c.band,
    overflow: 'hidden',
  },
  progressFill: { height: 12, borderRadius: 6, backgroundColor: c.fillBlue },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    paddingVertical: 16,
    borderWidth: 1,
  },
  emptyPanel: {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 20,
    paddingVertical: 8,
  },
  avatar: {
    width: 52,
    height: 56,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  avatarDone: { backgroundColor: c.greenTint, borderWidth: 1, borderColor: c.gGreen },
  avatarTodo: { backgroundColor: c.yellowTint, borderWidth: 1, borderColor: c.gYellow },
  avatarMark: {
    fontSize: 16,
    fontFamily: 'BricolageGrotesque_700Bold',
  },
  avatarMarkDone: { color: c.greenText },
  avatarMarkTodo: { color: c.yellowText },
  rowText: { flex: 1, marginRight: 10 },
  label: {
    fontSize: 17,
    color: c.text,
    fontFamily: 'BricolageGrotesque_700Bold',
  },
  hint: {
    fontSize: 13,
    color: c.textMuted,
    marginTop: 2,
    fontFamily: 'BricolageGrotesque_500Medium',
  },
  badgeWrap: { marginTop: 8, alignItems: 'flex-start' },
  uploadBtn: {
    backgroundColor: c.fillBlue,
    borderRadius: 16,
    paddingHorizontal: 24,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadBtnRe: {
    backgroundColor: 'transparent',
    borderWidth: 1.5,
    borderColor: c.fillBlue,
  },
  uploadBtnText: {
    color: c.white,
    fontSize: 15,
    fontFamily: 'BricolageGrotesque_700Bold',
  },
  uploadBtnTextRe: { color: c.blueText },
  uploadSlot: { width: 100 },
});
