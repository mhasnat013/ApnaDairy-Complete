// REDESIGN v2 (2026-12-04): premium restyle — theme tokens via useTheme(),
// EN/UR strings via useLanguage(). Logic, routes, service calls unchanged.
// app/onboarding/farm/index.tsx
// Onboarding Step 2 of 2: farm details.
// Card 1 — city (required by the backend and used for manager linking), farm
// name, farm location/address.
// Card 2 — number of animals (one big stepper) and maximum daily milk capacity.
// Card 3 — farm photo, uploaded for real through
// documentsService.uploadDocument().
// "Submit" calls onboardingService.submitOnboarding() and moves to the
// verification screen. Personal data (village, CNIC number) arrives as route
// params from Step 1.

import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Screen } from '@shared/components/common/Screen';
import { FarmerBanner } from '@farmer/components/FarmerBits';
import { Card } from '@shared/components/common/Card';
import { AppButton } from '@shared/components/common/AppButton';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { submitOnboarding } from '@farmer/services/onboardingService';
import { uploadDocument } from '@farmer/services/documentsService';

// User-visible strings (English + Urdu) for this screen.
// Ink label on fillYellow fills (theme contract; no ink token exists).
const ON_YELLOW = '#14231a';

const STR = {
  farmPhotoHint: { en: 'A clear photo of your farm', ur: 'اپنے فارم کی صاف تصویر' },
  cityPh: { en: 'E.g. Islamabad', ur: 'مثلاً اسلام آباد' },
  farmNamePh: { en: 'E.g. Ramzan Dairy Farm', ur: 'مثلاً رمضان ڈیری فارم' },
  farmWherePh: { en: 'Where is your farm?', ur: 'آپ کا فارم کہاں ہے؟' },
  title: { en: 'Farm information', ur: 'فارم کی معلومات' },
  subtitle: { en: 'Step 2 of 2 — farm details', ur: 'مرحلہ 2 از 2 — فارم کی تفصیلات' },
  farmDetails: { en: 'Farm details', ur: 'فارم کی تفصیلات' },
  animalsMilk: { en: 'Animals & milk', ur: 'جانور اور دودھ' },
  farmPhoto: { en: 'Farm photo', ur: 'فارم کی تصویر' },
  city: { en: 'City', ur: 'شہر' },
  farmName: { en: 'Farm name (optional)', ur: 'فارم کا نام (اختیاری)' },
  farmLocation: { en: 'Farm location', ur: 'فارم کی جگہ' },
  numAnimals: { en: 'Number of animals', ur: 'جانوروں کی تعداد' },
  maxMilk: { en: 'Maximum milk per day (litres)', ur: 'روزانہ زیادہ سے زیادہ دودھ (لیٹر)' },
  submit: { en: 'Submit', ur: 'جمع کرائیں' },
  attachFarm: { en: 'Attach farm photo', ur: 'فارم کی تصویر لگائیں' },
  photoAttached: { en: 'Photo attached', ur: 'تصویر لگ گئی' },
  sentVerification: { en: 'Sent for verification', ur: 'تصدیق کے لیے بھیج دی گئی' },
  openingGallery: { en: 'Opening gallery...', ur: 'گیلری کھل رہی ہے…' },
  uploading: { en: 'Uploading...', ur: 'اپ لوڈ ہو رہی ہے…' },
  step: { en: 'Step', ur: 'مرحلہ' },
  ofTwo: { en: 'of 2', ur: 'از 2' },
};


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

/** Big minus/plus stepper for the animal count (simple for low-literacy users). */
function Stepper({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}): React.JSX.Element {
  const { colors: c } = useTheme();
  const S = makeStyles(c);
  return (
    <View style={S.stepperRow}>
      <Text style={S.stepperLabel}>{label}</Text>
      <View style={S.stepperControls}>
        <Pressable
          accessibilityLabel={`Decrease ${label}`}
          style={S.stepperBtn}
          onPress={() => onChange(Math.max(0, value - 1))}
        >
          <Text style={S.stepperBtnText}>-</Text>
        </Pressable>
        <Text style={S.stepperValue}>{value}</Text>
        <Pressable
          accessibilityLabel={`Increase ${label}`}
          style={S.stepperBtn}
          onPress={() => onChange(value + 1)}
        >
          <Text style={S.stepperBtnText}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Farmer farm-details step (Step 2/2). */
export default function FarmDetailsScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const params = useLocalSearchParams<{ village?: string; cnic?: string }>();
  const village = typeof params.village === 'string' ? params.village : '';
  const cnic = typeof params.cnic === 'string' ? params.cnic : '';

  const [city, setCity] = useState('');
  const [farmName, setFarmName] = useState('');
  const [farmAddress, setFarmAddress] = useState('');
  const [animals, setAnimals] = useState(0);
  const [capacity, setCapacity] = useState('');
  const [photoState, setPhotoState] = useState<'empty' | 'picking' | 'uploading' | 'done'>('empty');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  /** Pick a farm photo from the gallery and upload it for real. */
  async function pickFarmPhoto(): Promise<void> {
    setError('');
    setPhotoState('picking');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        quality: 0.7,
      });
      if (result.canceled || !result.assets?.length) {
        setPhotoState('empty');
        return;
      }
      setPhotoState('uploading');
      await uploadDocument('farm_photo', result.assets[0].uri);
      setPhotoState('done');
    } catch (e) {
      setPhotoState('empty');
      setError(e instanceof Error ? e.message : 'Photo upload failed. Please try again.');
    }
  }

  /** Validate, submit the onboarding payload, then go to verification. */
  async function handleSubmit(): Promise<void> {
    if (!city.trim()) {
      setError('Please enter your city.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const notes = cnic ? `CNIC: ${cnic}` : '';
      await submitOnboarding({
        city: city.trim(),
        village: village || undefined,
        address: farmAddress.trim() || undefined,
        farm_name: farmName.trim() || undefined,
        cattle_count: animals,
        daily_litres: Number(capacity) || undefined,
        notes: notes || undefined,
      });
      router.replace('/verification');
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'Could not save. Please check your internet connection and try again.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen title={t(STR.title)} subtitle={t(STR.subtitle)}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={S.scrollBody}>
        <FarmerBanner kind="farm" title={t(STR.title)} subtitle={t(STR.subtitle)} height={120} />
        <StepIndicator current={2} />

        <Card accent="secondary" style={S.card}>
          <Text style={S.cardTitle}>{t(STR.farmDetails)}</Text>
          <View style={S.field}>
            <Text style={S.label}>{t(STR.city)}</Text>
            <TextInput
              style={S.input}
              value={city}
              onChangeText={setCity}
              placeholder={t(STR.cityPh)}
              placeholderTextColor={c.textMuted}
              autoCapitalize="words"
            />
          </View>
          <View style={S.field}>
            <Text style={S.label}>{t(STR.farmName)}</Text>
            <TextInput
              style={S.input}
              value={farmName}
              onChangeText={setFarmName}
              placeholder={t(STR.farmNamePh)}
              placeholderTextColor={c.textMuted}
            />
          </View>
          <View style={S.field}>
            <Text style={S.label}>{t(STR.farmLocation)}</Text>
            <TextInput
              style={S.input}
              value={farmAddress}
              onChangeText={setFarmAddress}
              placeholder={t(STR.farmWherePh)}
              placeholderTextColor={c.textMuted}
            />
          </View>
        </Card>

        <Card style={S.card}>
          <Text style={S.cardTitle}>{t(STR.animalsMilk)}</Text>
          <Stepper label={t(STR.numAnimals)} value={animals} onChange={setAnimals} />
          <View style={S.field}>
            <Text style={S.label}>{t(STR.maxMilk)}</Text>
            <TextInput
              style={S.input}
              value={capacity}
              onChangeText={setCapacity}
              keyboardType="numeric"
              placeholder="E.g. 40"
              placeholderTextColor={c.textMuted}
            />
          </View>
        </Card>

        <Card style={S.card}>
          <Text style={S.cardTitle}>{t(STR.farmPhoto)}</Text>
          {photoState === 'done' ? (
            <View style={[S.photoBox, S.photoBoxDone]}>
              <Text style={S.photoDoneText}>{t(STR.photoAttached)}</Text>
              <Text style={S.photoDoneSub}>{t(STR.sentVerification)}</Text>
            </View>
          ) : photoState === 'picking' || photoState === 'uploading' ? (
            <View style={S.photoBox}>
              <ActivityIndicator color={c.greenText} size="large" />
              <Text style={S.photoBusyText}>
                {photoState === 'picking' ? 'Opening gallery...' : 'Uploading...'}
              </Text>
            </View>
          ) : (
            <Pressable style={S.photoBox} onPress={pickFarmPhoto}>
              <Text style={S.photoPlus}>+</Text>
              <Text style={S.photoLabel}>{t(STR.attachFarm)}</Text>
              <Text style={S.photoHint}>{t(STR.farmPhotoHint)}</Text>
            </Pressable>
          )}
        </Card>

        <ErrorPopup visible={!!error} message={error} onClose={() => setError('')} />

        <AppButton label={t(STR.submit)} onPress={handleSubmit} loading={saving} />
      </ScrollView>
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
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
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: c.blueTint,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: c.line,
  },
  stepperLabel: { fontSize: 16, color: c.text, fontFamily: 'BricolageGrotesque_600SemiBold' },
  stepperControls: { flexDirection: 'row', alignItems: 'center' },
  stepperBtn: {
    width: 64,
    height: 64,
    borderRadius: 16,
    backgroundColor: c.fillYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnText: { color: ON_YELLOW, fontSize: 32, fontFamily: 'BricolageGrotesque_700Bold', lineHeight: 36 },
  stepperValue: {
    fontSize: 28,
    color: c.text,
    marginHorizontal: 16,
    minWidth: 44,
    textAlign: 'center',
    fontFamily: 'BricolageGrotesque_700Bold',
  },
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
