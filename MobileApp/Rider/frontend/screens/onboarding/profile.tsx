// Rider onboarding step 2 — profile details (name, bike, city).
// Saves to rider_profiles via PUT /rider-portal/profile.
import React, { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '@shared/theme/ThemeContext';
import { BackButton } from '@shared/components/common/BackButton';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { AppButton } from '@shared/components/common/AppButton';
import { saveRiderProfile } from '@rider/services/riderService';

const STR = {
  title: { en: 'Your profile', ur: 'آپ کا پروفائل' },
  subtitle: { en: 'Tell us about you and your bike.', ur: 'اپنے اور اپنی بائیک کے بارے میں بتائیں۔' },
  fullName: { en: 'Full name', ur: 'پورا نام' },
  bikeModel: { en: 'Bike model', ur: 'بائیک کا ماڈل' },
  bikePlate: { en: 'Bike number plate', ur: 'بائیک کی نمبر پلیٹ' },
  city: { en: 'City', ur: 'شہر' },
  next: { en: 'Continue', ur: 'جاری رکھیں' },
  nameRequired: { en: 'Please enter your full name.', ur: 'براہ کرم اپنا پورا نام درج کریں۔' },
  failedSave: { en: 'Could not save your profile. Please try again.', ur: 'آپ کا پروفائل محفوظ نہیں ہو سکا۔ دوبارہ کوشش کریں۔' },
};

export default function RiderOnboardingProfile() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [bikeModel, setBikeModel] = useState('');
  const [bikePlate, setBikePlate] = useState('');
  const [city, setCity] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const next = async () => {
    if (!fullName.trim()) { setError(t(STR.nameRequired)); return; }
    setLoading(true);
    try {
      await saveRiderProfile({
        full_name: fullName.trim(),
        bike_model: bikeModel.trim() || undefined,
        bike_plate: bikePlate.trim() || undefined,
        city: city.trim() || undefined,
      });
      router.push('/(rider)/onboarding/documents');
    } catch (e) {
      setError(e instanceof Error ? e.message : t(STR.failedSave));
    } finally {
      setLoading(false);
    }
  };

  const inputStyle = {
    backgroundColor: c.input,
    borderColor: c.border,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 16,
    height: 56,
    fontSize: 16,
    color: c.text,
    fontFamily: 'BricolageGrotesque_400Regular',
  };
  const labelStyle = {
    fontFamily: 'BricolageGrotesque_700Bold',
    fontSize: 15,
    color: c.text,
    marginTop: 20,
    marginBottom: 8,
  } as const;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ padding: 20, paddingBottom: 32 }}
      keyboardShouldPersistTaps="handled"
    >
      <ErrorPopup message={error} visible={!!error} onClose={() => setError(null)} />
      <View style={{ alignSelf: 'flex-start', marginBottom: 12 }}><BackButton fallback="/(rider)/home" /></View>
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 24, color: c.text }}>
        {t(STR.title)}
      </Text>
      <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 4 }}>
        {t(STR.subtitle)}
      </Text>
      {/* Amber accent bar — the form opens on the secondary colour. */}
      <View style={{ flexDirection: 'row', gap: 4, marginTop: 16 }}>
        {[c.gBlue, c.gRed, c.gYellow, c.gGreen].map((hue) => (
          <View key={hue} style={{ backgroundColor: hue, borderRadius: 4, height: 8, width: 16 }} />
        ))}
      </View>
      <Text style={labelStyle}>{t(STR.fullName)}</Text>
      <TextInput value={fullName} onChangeText={setFullName} placeholder={t(STR.fullName)} placeholderTextColor={c.textMuted} style={inputStyle} />
      <Text style={labelStyle}>{t(STR.bikeModel)}</Text>
      <TextInput value={bikeModel} onChangeText={setBikeModel} placeholder="e.g. Honda CD 70" placeholderTextColor={c.textMuted} style={inputStyle} />
      <Text style={labelStyle}>{t(STR.bikePlate)}</Text>
      <TextInput value={bikePlate} onChangeText={setBikePlate} placeholder="e.g. ICT-123" placeholderTextColor={c.textMuted} autoCapitalize="characters" style={inputStyle} />
      <Text style={labelStyle}>{t(STR.city)}</Text>
      <TextInput value={city} onChangeText={setCity} placeholder={t(STR.city)} placeholderTextColor={c.textMuted} style={inputStyle} />
      <View style={{ marginTop: 24 }}>
        <AppButton label={t(STR.next)} onPress={() => void next()} loading={loading} />
      </View>
    </ScrollView>
  );
}
