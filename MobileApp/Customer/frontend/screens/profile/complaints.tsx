// Customer complaints: list + new complaint form (optional photo).
import { showPopup } from '@shared/components/common/Popup';
import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator, TextInput, Modal } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Screen } from '@shared/components/common/Screen';
import { EmptyState } from '@shared/components/common/EmptyState';
import { Card } from '@shared/components/common/Card';
import { AppButton } from '@shared/components/common/AppButton';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage, type LangEntry } from '@shared/i18n/LanguageContext';
import { STR_COMMON } from '@shared/i18n/common';
import { friendlyErrorMessage } from '@shared/components/common/ErrorPopup';
import {
  listComplaints, createComplaint,
  type Complaint, type ComplaintCategory,
} from '@customer/services/accountService';
import type { UploadFile } from '@shared/api/b2cClient';
import { pickImage } from '@shared/utils/imagePicker';
import { clearSession } from '@shared/api/client';

// Ink label on yellow fills (Google yellow #e2a93b) — same in both modes;
// the palette contract has no ink token, so this local const is the label colour.
const INK = '#14231a';


const CATEGORIES: ComplaintCategory[] = ['quality', 'rider', 'order', 'payment']; // DB enum customer_complaint_category

const STR: Record<string, LangEntry> = {
  title: { en: 'Complaints', ur: 'شکایات' },
  subtitle: { en: 'File a complaint', ur: 'شکایت درج کریں' },
  empty: { en: 'No complaints yet.', ur: 'ابھی کوئی شکایت نہیں ہے۔' },
  newComplaint: { en: 'New complaint', ur: 'نئی شکایت' },
  category: { en: 'Category', ur: 'زمرہ' },
  subject: { en: 'Subject', ur: 'موضوع' },
  detailsPh: { en: 'Enter details (min 10 characters)', ur: 'تفصیل لکھیں (کم از کم 10 حروف)' },
  orderIdPh: { en: 'Order ID (optional)', ur: 'آرڈر نمبر (اختیاری)' },
  attachPhoto: { en: 'Attach photo (optional)', ur: 'تصویر منسلک کریں (اختیاری)' },
  photoPicked: { en: 'Photo', ur: 'تصویر' },
  photoUnavailable: { en: 'Photo', ur: 'تصویر' },
  photoUnavailableBody: { en: 'The photo picker is not available at the moment.', ur: 'تصویر منتخب کرنے والا اس وقت دستیاب نہیں ہے۔' },
  missing: { en: 'Missing', ur: 'نامکمل' },
  subjectRequired: { en: 'Enter a subject.', ur: 'موضوع لکھیں۔' },
  detailsRequired: { en: 'Enter details of at least 10 characters.', ur: 'کم از کم 10 حروف کی تفصیل لکھیں۔' },
  uploadFailed: { en: 'Upload failed', ur: 'اپ لوڈ ناکام ہو گیا' },
  photoTooLarge: { en: 'The photo is too large. Please choose a smaller photo and try again.', ur: 'تصویر بہت بڑی ہے۔ براہ کرم چھوٹی تصویر منتخب کریں اور دوبارہ کوشش کریں۔' },
  uploadTimeout: { en: 'The upload timed out. Please try again.', ur: 'اپ لوڈ کا وقت ختم ہو گیا۔ براہ کرم دوبارہ کوشش کریں۔' },
  quality: { en: 'Quality', ur: 'معیار' },
  rider: { en: 'Rider', ur: 'رائیڈر' },
  order: { en: 'Order', ur: 'آرڈر' },
  payment: { en: 'Payment', ur: 'ادائیگی' },
};

function categoryEntry(c: string): LangEntry {
  switch (c) {
    case 'quality': return STR.quality;
    case 'rider': return STR.rider;
    case 'order': return STR.order;
    case 'payment': return STR.payment;
    default: return { en: c, ur: c };
  }
}

function statusColor(s: string, c: ReturnType<typeof useTheme>['colors']): string {
  if (s === 'resolved') return c.greenText;
  if (s === 'rejected') return c.redText;
  // Open statuses: yellowText on tint, never raw yellow as text.
  return c.yellowText;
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

export default function ComplaintsScreen() {
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalVisible, setModalVisible] = useState(false);
  const [category, setCategory] = useState<ComplaintCategory>('quality');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [orderId, setOrderId] = useState('');
  const [photo, setPhoto] = useState<UploadFile | null>(null);
  const [saving, setSaving] = useState(false);
  const styles = makeStyles(c);

  const load = useCallback(async () => {
    try {
      setComplaints((await listComplaints()) ?? []);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); } else { showPopup(t(STR_COMMON.error), friendlyErrorMessage(e)); }
    } finally {
      setLoading(false);
    }
  }, [t]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const attachPhoto = async () => {
    const f = await pickImage();
    if (f) setPhoto(f);
    else showPopup(t(STR.photoUnavailable), t(STR.photoUnavailableBody));
  };

  const submit = async () => {
    if (subject.trim().length < 3) { showPopup(t(STR.missing), t(STR.subjectRequired)); return; }
    if (description.trim().length < 10) { showPopup(t(STR.missing), t(STR.detailsRequired)); return; }
    setSaving(true);
    try {
      await createComplaint(
        {
          order_id: orderId.trim() || undefined,
          category,
          subject: subject.trim(),
          description: description.trim(),
        },
        photo || undefined,
      );
      setModalVisible(false);
      setSubject(''); setDescription(''); setOrderId(''); setPhoto(null); setCategory('quality');
      await load();
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); } else { showPopup(t(STR_COMMON.error), uploadErrorMessage(e, t)); }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen title={t(STR.title)} subtitle={t(STR.subtitle)} backgroundColor={c.background}>
      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={c.greenText} /></View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          {complaints.map((cmp) => (
            <Pressable key={cmp.id} onPress={() => router.push(`/(customer)/profile/complaints/${cmp.id}` as never)}>
              <Card style={[styles.card, { backgroundColor: c.redTint }]}>
                <View style={styles.row}>
                  <View style={styles.info}>
                    <Text style={styles.subject}>{cmp.subject}</Text>
                    <Text style={styles.detail}>{t(categoryEntry(cmp.category))} • {cmp.created_at ? new Date(cmp.created_at).toLocaleDateString('en-PK') : ''}</Text>
                  </View>
                  <Text style={[styles.status, { color: statusColor(cmp.status, c) }]}>{(cmp.status ?? '').replace('_', ' ')}</Text>
                </View>
              </Card>
            </Pressable>
          ))}
          {complaints.length === 0 && (
            <EmptyState title={t(STR.empty)} />
          )}
          <AppButton label={t(STR.newComplaint)} onPress={() => setModalVisible(true)} />
        </ScrollView>
      )}

      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.overlay}>
          <View style={[styles.sheet, { backgroundColor: c.band }]}>
            <Text style={styles.sheetTitle}>{t(STR.newComplaint)}</Text>
            <Text style={styles.label}>{t(STR.category)}</Text>
            <View style={styles.chips}>
              {CATEGORIES.map((cat) => (
                <Pressable
                  key={cat}
                  style={[styles.chip, category === cat && styles.chipActive]}
                  onPress={() => setCategory(cat)}
                >
                  <Text style={[styles.chipText, category === cat && styles.chipTextActive]}>{t(categoryEntry(cat))}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput style={styles.input} placeholder={t(STR.subject)} placeholderTextColor={c.textMuted}
              value={subject} onChangeText={setSubject} />
            <TextInput style={[styles.input, styles.multiline]} placeholder={t(STR.detailsPh)}
              placeholderTextColor={c.textMuted} value={description} onChangeText={setDescription}
              multiline numberOfLines={4} textAlignVertical="top" />
            <TextInput style={styles.input} placeholder={t(STR.orderIdPh)} placeholderTextColor={c.textMuted}
              value={orderId} onChangeText={setOrderId} />
            <Pressable style={styles.photoBtn} onPress={attachPhoto}>
              <Text style={styles.photoText}>{photo ? `${t(STR.photoPicked)}: ${photo.name}` : t(STR.attachPhoto)}</Text>
            </Pressable>
            <AppButton label={t(STR_COMMON.save)} onPress={submit} loading={saving} />
            <Pressable style={styles.cancel} onPress={() => setModalVisible(false)}>
              <Text style={styles.cancelText}>{t(STR_COMMON.cancel)}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    scroll: { paddingBottom: 32 },
    card: { marginBottom: 16, borderWidth: 1, borderColor: c.border },
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    info: { flex: 1 },
    subject: { fontSize: 16, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
    detail: { fontSize: 13, color: c.textMuted, marginTop: 4, textTransform: 'capitalize' },
    status: { fontSize: 14, fontWeight: '700', textTransform: 'capitalize' },
    empty: { textAlign: 'center', color: c.textMuted, marginVertical: 24, fontSize: 15 },
    overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
    sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 32, maxHeight: '90%', borderWidth: 1, borderBottomWidth: 0, borderColor: c.border },
    sheetTitle: { fontSize: 20, color: c.text, fontFamily: 'BricolageGrotesque_700Bold', marginBottom: 12 },
    label: { fontSize: 14, fontWeight: '600', color: c.text, marginBottom: 8 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
    chip: { borderWidth: 1.5, borderColor: c.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8 },
    // Selected category: yellow fill, ink label (both modes).
    chipActive: { backgroundColor: c.fillYellow, borderColor: c.secondary },
    chipText: { fontSize: 14, color: c.textMuted, textTransform: 'capitalize' },
    chipTextActive: { color: INK, fontWeight: '700' },
    input: {
      backgroundColor: c.accentTint, borderRadius: 16, padding: 14, marginBottom: 10,
      fontSize: 16, color: c.text, borderWidth: 1, borderColor: c.border,
    },
    multiline: { minHeight: 100 },
    photoBtn: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.secondary, borderRadius: 12, padding: 14, marginBottom: 12, alignItems: 'center', backgroundColor: c.accentTint },
    photoText: { fontSize: 14, color: c.yellowText, fontWeight: '700' },
    cancel: { alignItems: 'center', marginTop: 12 },
    cancelText: { fontSize: 15, color: c.textMuted, fontWeight: '600' },
  });
}
