// REDESIGN v4 (2026-12-04): premium restyle — theme tokens via useTheme(),
// EN/UR strings via useLanguage(). Logic, routes, service calls unchanged.
// My documents: the farmer's uploaded verification documents, from the backend.
import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { shouldRefetch } from '@shared/utils/focusCache';
import { Screen } from '@shared/components/common/Screen';
import { FarmerBanner, FarmerIconDisc } from '@farmer/components/FarmerBits';
import { Card } from '@shared/components/common/Card';
import { StatusBadge } from '@shared/components/common/StatusBadge';
import { EmptyState } from '@shared/components/common/EmptyState';
import { ErrorRetry } from '@shared/components/common/ErrorRetry';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { listDocuments, type DocumentInfo } from '@farmer/services/documentsService';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  hintText: { en: 'The SuperAdmin reviews your documents and approves your verification.', ur: 'سپر ایڈمن آپ کی دستاویزات کا جائزہ لے کر آپ کی تصدیق منظور کرتا ہے۔' },
  myDocuments: { en: 'My Documents', ur: 'میری دستاویزات' },
  subtitle: { en: 'Documents you uploaded for verification', ur: 'وہ دستاویزات جو آپ نے تصدیق کے لیے اپ لوڈ کیں' },
  noDocs: { en: 'No documents yet', ur: 'ابھی تک کوئی دستاویز نہیں' },
  noDocsMsg: { en: 'Your uploaded photos will appear here.', ur: 'آپ کی اپ لوڈ کردہ تصاویر یہاں نظر آئیں گی۔' },
  submitted: { en: 'Submitted', ur: 'جمع کر دی گئی' },
  hint: { en: 'The SuperAdmin reviews your documents and approves your verification.', ur: 'سپر ایڈمن آپ کی دستاویزات کا جائزہ لے کر آپ کی تصدیق منظور کرتا ہے۔' },
  cnicFront: { en: 'CNIC (Front)', ur: 'شناختی کارڈ (سامنے)' },
  cnicBack: { en: 'CNIC (Back)', ur: 'شناختی کارڈ (پیچھے)' },
  profilePhoto: { en: 'Profile Photo', ur: 'پروفائل تصویر' },
  farmPhoto: { en: 'Farm Photo', ur: 'فارم کی تصویر' },
};


/** Label per document kind (STR keys). */
const KIND_LABEL_KEY: Record<string, 'cnicFront' | 'cnicBack' | 'profilePhoto' | 'farmPhoto'> = {
  cnic_front: 'cnicFront',
  cnic_back: 'cnicBack',
  profile_photo: 'profilePhoto',
  farm_photo: 'farmPhoto',
};

/** Single document row. */
function DocRow({ doc }: { doc: DocumentInfo }) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  return (
    <Card style={S.docCard}>
      <View style={S.row}>
        <FarmerIconDisc name="document-text-outline" size={44} />
        <Text style={[S.label, { flex: 1 }]}>{KIND_LABEL_KEY[doc.kind] ? t(STR[KIND_LABEL_KEY[doc.kind]]) : doc.kind}</Text>
        <StatusBadge status="SUBMITTED" label={t(STR.submitted)} />
      </View>
    </Card>
  );
}

/** My documents screen. */
export default function MyDocumentsScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const [docs, setDocs] = useState<DocumentInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /** Load the uploaded documents. */
  const load = useCallback(async () => {
    try {
      setError(null);
      setLoading(true);
      setDocs(await listDocuments());
    } catch {
      setError('Could not load your documents. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (shouldRefetch('my-documents')) load(); // 30s cache: skip refetch spam
      else setLoading(false);
    }, [load]),
  );

  if (loading) {
    return (
      <Screen title={t(STR.myDocuments)}>
        <View style={S.center}><ActivityIndicator size="large" color={c.success} /></View>
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen title={t(STR.myDocuments)}>
        <ErrorRetry message={error} onRetry={load} />
      </Screen>
    );
  }

  return (
    <Screen title={t(STR.myDocuments)} subtitle={t(STR.subtitle)}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={S.list}>
        <FarmerBanner kind="farm" title={t(STR.myDocuments)} subtitle={t(STR.subtitle)} height={110} />
        {docs.length === 0 ? (
          <View style={S.emptyPanel}>
            <EmptyState
              title={t(STR.noDocs)}
              message={t(STR.noDocsMsg)}
            />
          </View>
        ) : (
          docs.map((doc) => <DocRow key={doc.kind} doc={doc} />)
        )}
        <Card style={S.hintCard}>
          <Text style={S.hint}>{t(STR.hintText)}</Text>
        </Card>
      </ScrollView>
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  list: { paddingBottom: 32, gap: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 48, gap: 12 },
  docCard: {
    paddingVertical: 16, borderWidth: 1, borderColor: c.border,
    shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 }, elevation: 1,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  label: { fontSize: 17, color: c.text, fontFamily: 'BricolageGrotesque_600SemiBold' },
  hintCard: { backgroundColor: c.amberTint, borderWidth: 1, borderColor: c.border },
  // v4 fix: amberDark on amberTint is 4.1:1; accentText is 6.6:1.
  hint: { fontSize: 14, color: c.accentText, textAlign: 'center', fontFamily: 'BricolageGrotesque_400Regular' },
  emptyPanel: {
    backgroundColor: c.surfaceAlt,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 20,
    paddingVertical: 8,
  },
});
