// Rider onboarding step 1 — WhatsApp number + phone number (COMPULSORY).
// Both are required and validated (Pakistani 03XXXXXXXXX) before the rider
// can continue to profile details. Reached from signup when role=rider:
//   /(auth)/signup (role=rider) -> /(rider)/onboarding/splash -> here
//   -> /(rider)/onboarding/profile -> /(rider)/onboarding/documents
import React, { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '@shared/theme/ThemeContext';
import { BackButton } from '@shared/components/common/BackButton';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { AppButton } from '@shared/components/common/AppButton';
import { isPakistaniMobile, saveRiderProfile } from '@rider/services/riderService';

const STR = {
  title: { en: 'Your numbers', ur: 'آپ کے نمبر' },
  subtitle: { en: 'WhatsApp and phone are both required.', ur: 'واٹس ایپ اور فون دونوں ضروری ہیں۔' },
  whatsapp: { en: 'WhatsApp number', ur: 'واٹس ایپ نمبر' },
  phone: { en: 'Phone number', ur: 'فون نمبر' },
  whatsappHint: { en: 'Customers and managers will contact you on WhatsApp.', ur: 'گاہک اور مینیجرز آپ سے واٹس ایپ پر رابطہ کریں گے۔' },
  next: { en: 'Continue', ur: 'جاری رکھیں' },
  invalidWhatsapp: { en: 'Enter a valid WhatsApp number (03XXXXXXXXX).', ur: 'درست واٹس ایپ نمبر درج کریں (03XXXXXXXXX)۔' },
  invalidPhone: { en: 'Enter a valid phone number (03XXXXXXXXX).', ur: 'درست فون نمبر درج کریں (03XXXXXXXXX)۔' },
  failedSave: { en: 'Could not save your numbers. Please try again.', ur: 'آپ کے نمبر محفوظ نہیں ہو سکے۔ دوبارہ کوشش کریں۔' },
};

export default function RiderOnboardingNumbers() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const router = useRouter();
  const [whatsapp, setWhatsapp] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const next = async () => {
    if (!isPakistaniMobile(whatsapp)) { setError(t(STR.invalidWhatsapp)); return; }
    if (!isPakistaniMobile(phone)) { setError(t(STR.invalidPhone)); return; }
    setLoading(true);
    try {
      await saveRiderProfile({ whatsapp_number: whatsapp.trim(), phone: phone.trim() });
      router.push('/(rider)/onboarding/profile');
    } catch (e) {
      setError(e instanceof Error ? e.message : t(STR.failedSave));
    } finally {
      setLoading(false);
    }
  };

  const inputStyle = {
    backgroundColor: c.surface,
    borderColor: c.border,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 16,
    height: 56,
    fontSize: 16,
    color: c.text,
    fontFamily: 'BricolageGrotesque_400Regular',
  };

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
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.text, marginTop: 20, marginBottom: 8 }}>
        {t(STR.whatsapp)}
      </Text>
      <TextInput
        value={whatsapp}
        onChangeText={setWhatsapp}
        placeholder="03XXXXXXXXX"
        placeholderTextColor={c.textMuted}
        keyboardType="phone-pad"
        autoComplete="tel"
        style={inputStyle}
      />
      <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginTop: 8 }}>
        {t(STR.whatsappHint)}
      </Text>
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.text, marginTop: 20, marginBottom: 8 }}>
        {t(STR.phone)}
      </Text>
      <TextInput
        value={phone}
        onChangeText={setPhone}
        placeholder="03XXXXXXXXX"
        placeholderTextColor={c.textMuted}
        keyboardType="phone-pad"
        autoComplete="tel"
        style={inputStyle}
      />
      <View style={{ marginTop: 24 }}>
        <AppButton label={t(STR.next)} onPress={() => void next()} loading={loading} />
      </View>
    </ScrollView>
  );
}
