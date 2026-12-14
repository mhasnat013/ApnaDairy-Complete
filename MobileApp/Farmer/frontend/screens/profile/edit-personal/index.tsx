// REDESIGN v4 (2026-12-04): premium restyle — theme tokens via useTheme(),
// EN/UR strings via useLanguage(). Logic, routes, service calls unchanged.
// Edit personal details: name and phone.
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, StyleSheet, ActivityIndicator, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen } from '@shared/components/common/Screen';
import { FarmerBanner } from '@farmer/components/FarmerBits';
import { Card } from '@shared/components/common/Card';
import { AppButton } from '@shared/components/common/AppButton';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { getProfile, updatePersonal } from '@farmer/services/farmerService';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  personalDetails: { en: 'Personal Details', ur: 'ذاتی تفصیلات' },
  subtitle: { en: 'Update your personal information', ur: 'اپنی ذاتی معلومات اپ ڈیٹ کریں' },
  fullName: { en: 'Full Name', ur: 'پورا نام' },
  phone: { en: 'Phone Number', ur: 'فون نمبر' },
  helper: { en: 'Use the 0300-1234567 format.', ur: '0300-1234567 کی شکل استعمال کریں۔' },
  save: { en: 'Save', ur: 'محفوظ کریں' },
  saved: { en: 'Saved successfully.', ur: 'کامیابی سے محفوظ ہو گیا۔' },
};


/** Edit personal details screen. */
export default function EditPersonalScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const router = useRouter();
  const [name, setName] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<boolean>(false);

  /** Delayed-back timer: cleared on unmount so it never pops an unrelated screen. */
  const backTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (backTimer.current) clearTimeout(backTimer.current);
  }, []);

  /** Load current values into the form. */
  useEffect(() => {
    let alive = true;
    getProfile()
      .then((f) => { if (alive) { setName(f.name); setPhone(f.phone); } })
      .catch(() => { if (alive) setError('Details could not be loaded.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  /** Validate then save. */
  const onSave = async () => {
    if (!name.trim()) { setError('Please enter your full name.'); return; }
    if (!/^03\d{2}-\d{7}$/.test(phone.trim())) { setError('Please enter the phone number in the 0300-1234567 format.'); return; }
    setError(null);
    setSaving(true);
    try {
      await updatePersonal({ name: name.trim(), phone: phone.trim() });
      setSaved(true);
      backTimer.current = setTimeout(() => router.back(), 900);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <Screen title={t(STR.personalDetails)}><View style={S.center}><ActivityIndicator size="large" color={c.success} /></View></Screen>;
  }

  return (
    <Screen title={t(STR.personalDetails)} subtitle={t(STR.subtitle)}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={S.list}>
        <FarmerBanner kind="farm" title={t(STR.personalDetails)} subtitle={t(STR.subtitle)} height={120} />
        <Card accent="secondary" style={S.card}>
          {/* Amber accent bar — the form card opens on the secondary colour. */}
          <View style={S.accentBar} />
          <View>
            <Text style={S.label}>{t(STR.fullName)}</Text>
            <TextInput
              style={S.input}
              value={name}
              onChangeText={setName}
              placeholder="Muhammad Ramzan"
              placeholderTextColor={c.textMuted}
              autoCapitalize="words"
            />
          </View>
          <View>
            <Text style={S.label}>{t(STR.phone)}</Text>
            <TextInput
              style={S.input}
              value={phone}
              onChangeText={setPhone}
              placeholder="0300-1234567"
              placeholderTextColor={c.textMuted}
              keyboardType="phone-pad"
            />
            <Text style={S.helper}>{t(STR.helper)}</Text>
          </View>
        </Card>

        <ErrorPopup visible={!!error} message={error} onClose={() => setError(null)} />
        {saved ? <Text style={S.success}>{t(STR.saved)}</Text> : null}

        <AppButton label={t(STR.save)} onPress={onSave} loading={saving} />
      </ScrollView>
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  list: { paddingBottom: 32, gap: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: { gap: 16, borderWidth: 1, borderColor: c.border },
  accentBar: { backgroundColor: c.accent, borderRadius: 4, height: 8, width: 64 },
  label: { fontSize: 15, color: c.text, marginBottom: 8, fontFamily: 'BricolageGrotesque_600SemiBold' },
  input: {
    backgroundColor: c.surfaceAlt,
    borderRadius: 20,
    paddingHorizontal: 16,
    height: 60,
    fontSize: 17,
    color: c.text,
    borderWidth: 1,
    borderColor: c.line,
    fontFamily: 'BricolageGrotesque_400Regular',
  },
  helper: { fontSize: 13, color: c.textMuted, marginTop: 6, fontFamily: 'BricolageGrotesque_400Regular' },
  error: { color: c.danger, fontSize: 14, textAlign: 'center', fontFamily: 'BricolageGrotesque_400Regular' },
  success: { color: c.success, fontSize: 14, textAlign: 'center', fontFamily: 'BricolageGrotesque_600SemiBold' },
});
