// REDESIGN v2 (2026-12-04): premium restyle — theme tokens via useTheme(),
// EN/UR strings via useLanguage(). Logic, routes, service calls unchanged.
// app/onboarding/personal/index.tsx
// Onboarding Step 1 of 2: farmer's personal details.
// Card 1 — full name, phone, email (read-only, from the account).
// Card 2 — CNIC number and village/address.
// Card 3 — photo slots: profile photo, CNIC front, CNIC back — real image
// picker, uploaded immediately through documentsService.uploadDocument()
// (real backend multipart upload).
// "Continue" saves name/phone via farmerService.updatePersonal() and moves
// to the farm step, carrying village + CNIC forward as route params.

import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Screen } from '@shared/components/common/Screen';
import { FarmerBanner } from '@farmer/components/FarmerBits';
import { Card } from '@shared/components/common/Card';
import { AppButton } from '@shared/components/common/AppButton';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { getFarmer } from '@farmer/services/verificationService';
import { getMe } from '@shared/services/authService';
import { updatePersonal } from '@farmer/services/farmerService';
import { uploadDocument, type DocumentKind } from '@farmer/services/documentsService';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  namePh: { en: 'E.g. Muhammad Ramzan', ur: 'مثلاً محمد رمضان' },
  villagePh: { en: 'E.g. Chak 44', ur: 'مثلاً چک 44' },
  title: { en: 'Your information', ur: 'آپ کی معلومات' },
  subtitle: { en: 'Step 1 of 2 — personal details', ur: 'مرحلہ 1 از 2 — ذاتی تفصیلات' },
  yourDetails: { en: 'Your details', ur: 'آپ کی تفصیلات' },
  identity: { en: 'Identity', ur: 'شناخت' },
  photos: { en: 'Photos', ur: 'تصاویر' },
  fullName: { en: 'Full name', ur: 'پورا نام' },
  mobile: { en: 'Mobile number', ur: 'موبائل نمبر' },
  email: { en: 'Email', ur: 'ای میل' },
  emailHelper: { en: 'This is the email from your account.', ur: 'یہ آپ کے اکاؤنٹ کی ای میل ہے۔' },
  cnic: { en: 'CNIC number', ur: 'شناختی کارڈ نمبر' },
  village: { en: 'Village / address', ur: 'گاؤں / پتہ' },
  profilePhoto: { en: 'Profile photo', ur: 'پروفائل تصویر' },
  cnicFront: { en: 'CNIC — front side', ur: 'شناختی کارڈ — سامنے والا حصہ' },
  cnicBack: { en: 'CNIC — back side', ur: 'شناختی کارڈ — پچھلا حصہ' },
  continue: { en: 'Continue', ur: 'جاری رکھیں' },
  attachPhoto: { en: 'Attach photo', ur: 'تصویر لگائیں' },
  photoAttached: { en: 'Photo attached', ur: 'تصویر لگ گئی' },
  sentVerification: { en: 'Sent for verification', ur: 'تصدیق کے لیے بھیج دی گئی' },
  openingGallery: { en: 'Opening gallery...', ur: 'گیلری کھل رہی ہے…' },
  uploading: { en: 'Uploading...', ur: 'اپ لوڈ ہو رہی ہے…' },
  step: { en: 'Step', ur: 'مرحلہ' },
  ofTwo: { en: 'of 2', ur: 'از 2' },
};


type SlotState = 'empty' | 'picking' | 'uploading' | 'done';

/** Two-segment progress indicator for the 2-step onboarding flow. */
function StepIndicator({ current }: { current: 1 | 2 }): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  return (
    <View style={S.stepWrap}>
      <Text style={S.stepText}>
        {t(STR.step)} <Text style={S.stepTextAccent}>{current}</Text> {t(STR.ofTwo)}
      </Text>
      <View style={S.stepBar}>
        <View style={[S.stepSegment, current >= 1 && S.stepSegmentDone]} />
        <View style={[S.stepSegment, current >= 2 && S.stepSegmentDone]} />
      </View>
    </View>
  );
}

// Big, obvious photo upload slot: tap to pick from the gallery, uploads for real.
function PhotoSlot({
  label,
  hint,
  kind,
  state,
  onPick,
}: {
  label: string;
  hint: string;
  kind: DocumentKind;
  state: SlotState;
  onPick: (kind: DocumentKind) => void;
}): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  return (
    <View style={S.slot}>
      <Text style={S.slotLabel}>{label}</Text>
      {state === 'done' ? (
        <View style={[S.photoBox, S.photoBoxDone]}>
          <Text style={S.photoDoneText}>{t(STR.photoAttached)}</Text>
          <Text style={S.photoDoneSub}>{t(STR.sentVerification)}</Text>
        </View>
      ) : state === 'picking' || state === 'uploading' ? (
        <View style={S.photoBox}>
          <ActivityIndicator color={c.greenText} size="large" />
          <Text style={S.photoBusyText}>
            {state === 'picking' ? 'Opening gallery...' : 'Uploading...'}
          </Text>
        </View>
      ) : (
        <Pressable style={S.photoBox} onPress={() => onPick(kind)}>
          <Text style={S.photoPlus}>+</Text>
          <Text style={S.photoLabel}>{t(STR.attachPhoto)}</Text>
          <Text style={S.photoHint}>{hint}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Farmer personal-details step (Step 1/2). */
export default function PersonalDetailsScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [cnic, setCnic] = useState('');
  const [village, setVillage] = useState('');
  const [slots, setSlots] = useState<Record<DocumentKind, SlotState>>({
    profile_photo: 'empty',
    cnic_front: 'empty',
    cnic_back: 'empty',
    farm_photo: 'empty',
  });
  const [error, setError] = useState('');

  // Prefill name/phone/email from the signed-up profile.
  useEffect(() => {
    (async () => {
      try {
        const [f, me] = await Promise.all([getFarmer(), getMe()]);
        setName(f.name ?? '');
        setPhone(f.phone ?? '');
        setEmail(me.email ?? '');
        setVillage(f.village ?? '');
      } catch {
        setError('Could not load data. Please try again.');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  function setSlot(kind: DocumentKind, state: SlotState): void {
    setSlots((prev) => ({ ...prev, [kind]: state }));
  }

  /** Pick a photo from the gallery and upload it for real. */
  async function pickAndUpload(kind: DocumentKind): Promise<void> {
    setError('');
    setSlot(kind, 'picking');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        quality: 0.7,
      });
      if (result.canceled || !result.assets?.length) {
        setSlot(kind, 'empty');
        return;
      }
      const uri = result.assets[0].uri;
      setSlot(kind, 'uploading');
      await uploadDocument(kind, uri);
      setSlot(kind, 'done');
    } catch (e) {
      setSlot(kind, 'empty');
      setError(e instanceof Error ? e.message : 'Photo upload failed. Please try again.');
    }
  }

  /** Validate, save name/phone, then continue to the farm step. */
  async function goNext(): Promise<void> {
    if (!name.trim()) {
      setError('Please enter your full name.');
      return;
    }
    const cnicDigits = cnic.replace(/\D/g, '');
    if (cnicDigits && cnicDigits.length !== 13) {
      setError('CNIC number must be 13 digits (e.g. 35202-1234567-8).');
      return;
    }
    if (slots.profile_photo !== 'done') {
      setError('Please attach your profile photo.');
      return;
    }
    if (slots.cnic_front !== 'done' || slots.cnic_back !== 'done') {
      setError('Please attach both CNIC photos (front and back).');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await updatePersonal({ name: name.trim(), phone: phone.trim() });
      router.push({
        pathname: '/onboarding/farm',
        params: { village: village.trim(), cnic: cnicDigits },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save. Please check your internet connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <Screen title={t(STR.title)}>
        <View style={S.center}>
          <ActivityIndicator size="large" color={c.greenText} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen title={t(STR.title)} subtitle={t(STR.subtitle)}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={S.scrollBody}>
        <FarmerBanner kind="farm" title={t(STR.title)} subtitle={t(STR.subtitle)} height={120} />
        <StepIndicator current={1} />

        <Card accent="secondary" style={S.card}>
          <Text style={S.cardTitle}>{t(STR.yourDetails)}</Text>
          <View style={S.field}>
            <Text style={S.label}>{t(STR.fullName)}</Text>
            <TextInput
              style={S.input}
              value={name}
              onChangeText={setName}
              placeholder={t(STR.namePh)}
              placeholderTextColor={c.textMuted}
              autoCapitalize="words"
            />
          </View>
          <View style={S.field}>
            <Text style={S.label}>{t(STR.mobile)}</Text>
            <TextInput
              style={S.input}
              value={phone}
              onChangeText={setPhone}
              placeholder="03xx-xxxxxxx"
              placeholderTextColor={c.textMuted}
              keyboardType="phone-pad"
            />
          </View>
          <View style={S.field}>
            <Text style={S.label}>{t(STR.email)}</Text>
            <TextInput style={[S.input, S.readonly]} value={email} editable={false} />
            <Text style={S.helper}>{t(STR.emailHelper)}</Text>
          </View>
        </Card>

        <Card style={S.card}>
          <Text style={S.cardTitle}>{t(STR.identity)}</Text>
          <View style={S.field}>
            <Text style={S.label}>{t(STR.cnic)}</Text>
            <TextInput
              style={S.input}
              value={cnic}
              onChangeText={setCnic}
              placeholder="35202-1234567-8"
              placeholderTextColor={c.textMuted}
              keyboardType="numeric"
            />
            <Text style={S.helper}>Enter all 13 digits, with or without dashes.</Text>
          </View>
          <View style={S.field}>
            <Text style={S.label}>{t(STR.village)}</Text>
            <TextInput
              style={S.input}
              value={village}
              onChangeText={setVillage}
              placeholder={t(STR.villagePh)}
              placeholderTextColor={c.textMuted}
            />
          </View>
        </Card>

        <Card style={S.card}>
          <Text style={S.cardTitle}>{t(STR.photos)}</Text>
          <PhotoSlot
            label={t(STR.profilePhoto)}
            hint="A clear photo of your face"
            kind="profile_photo"
            state={slots.profile_photo}
            onPick={pickAndUpload}
          />
          <PhotoSlot
            label={t(STR.cnicFront)}
            hint="Photo of the front of your CNIC"
            kind="cnic_front"
            state={slots.cnic_front}
            onPick={pickAndUpload}
          />
          <PhotoSlot
            label={t(STR.cnicBack)}
            hint="Photo of the back of your CNIC"
            kind="cnic_back"
            state={slots.cnic_back}
            onPick={pickAndUpload}
          />
        </Card>

        <ErrorPopup visible={!!error} message={error} onClose={() => setError('')} />

        <AppButton label={t(STR.continue)} onPress={goNext} loading={saving} />
      </ScrollView>
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrollBody: { paddingBottom: 32, gap: 12 },
  stepWrap: { marginBottom: 4 },
  stepText: { fontSize: 15, color: c.textMuted, fontFamily: 'BricolageGrotesque_600SemiBold', marginBottom: 8 },
  stepTextAccent: { color: c.greenText, fontFamily: 'BricolageGrotesque_700Bold' },
  stepBar: { flexDirection: 'row', gap: 8 },
  stepSegment: { flex: 1, height: 6, borderRadius: 3, backgroundColor: c.line },
  stepSegmentDone: { backgroundColor: c.fillGreen },
  card: { gap: 12 },
  cardTitle: { fontSize: 18, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
  field: {},
  label: { fontSize: 15, color: c.text, marginBottom: 8, fontFamily: 'BricolageGrotesque_600SemiBold' },
  input: {
    height: 60,
    backgroundColor: c.input,
    borderRadius: 16,
    paddingHorizontal: 16,
    fontSize: 17,
    color: c.text,
    borderWidth: 1,
    borderColor: c.line,
    fontFamily: 'BricolageGrotesque_400Regular',
  },
  readonly: { backgroundColor: c.surfaceAlt, color: c.textMuted },
  helper: { fontSize: 13, color: c.textMuted, marginTop: 6, fontFamily: 'BricolageGrotesque_400Regular' },
  slot: {},
  slotLabel: { fontSize: 15, color: c.text, marginBottom: 8, fontFamily: 'BricolageGrotesque_600SemiBold' },
  photoBox: {
    minHeight: 96,
    backgroundColor: c.input,
    borderRadius: 16,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: c.gYellow,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginTop: 12,
  },
  photoBoxDone: {
    borderStyle: 'solid',
    borderColor: c.fillGreen,
    backgroundColor: c.greenTint,
  },
  photoPlus: { fontSize: 32, color: c.yellowText, fontFamily: 'BricolageGrotesque_700Bold', lineHeight: 36 },
  photoLabel: { fontSize: 17, color: c.yellowText, fontFamily: 'BricolageGrotesque_700Bold', marginTop: 2 },
  photoHint: { fontSize: 13, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular', marginTop: 2, textAlign: 'center' },
  photoBusyText: { color: c.greenText, fontSize: 15, fontFamily: 'BricolageGrotesque_600SemiBold', marginTop: 8 },
  photoDoneText: { color: c.greenText, fontSize: 16, fontFamily: 'BricolageGrotesque_700Bold' },
  photoDoneSub: { color: c.greenText, fontSize: 13, fontFamily: 'BricolageGrotesque_400Regular', marginTop: 2 },
  error: { color: c.redText, backgroundColor: c.redTint, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, overflow: 'hidden', fontSize: 14, fontFamily: 'BricolageGrotesque_400Regular', textAlign: 'center' },
});
