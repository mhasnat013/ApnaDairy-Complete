// REDESIGN v4 (2026-12-04): premium restyle — theme tokens via useTheme(),
// EN/UR strings via useLanguage(). Logic, routes, service calls unchanged.
// Change password: old, new (min 8 chars), confirm — validated, then sent to
// the farmer backend, which re-verifies the current password via Supabase Auth
// before changing it.
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, StyleSheet, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen } from '@shared/components/common/Screen';
import { FarmerBanner } from '@farmer/components/FarmerBits';
import { Card } from '@shared/components/common/Card';
import { AppButton } from '@shared/components/common/AppButton';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { changeFarmerPassword } from '@shared/services/authService';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  currentPh: { en: 'Enter your current password', ur: 'اپنا موجودہ پاس ورڈ درج کریں' },
  newPh: { en: 'Enter a new password', ur: 'نیا پاس ورڈ درج کریں' },
  repeatPh: { en: 'Repeat the new password', ur: 'نیا پاس ورڈ دوبارہ درج کریں' },
  title: { en: 'Change Password', ur: 'پاس ورڈ تبدیل کریں' },
  subtitle: { en: 'Keep your account secure', ur: 'اپنا اکاؤنٹ محفوظ رکھیں' },
  currentPw: { en: 'Current Password', ur: 'موجودہ پاس ورڈ' },
  newPw: { en: 'New Password', ur: 'نیا پاس ورڈ' },
  confirmPw: { en: 'Confirm New Password', ur: 'نئے پاس ورڈ کی تصدیق کریں' },
  savePw: { en: 'Save Password', ur: 'پاس ورڈ محفوظ کریں' },
  saved: { en: 'Password updated successfully.', ur: 'پاس ورڈ کامیابی سے اپ ڈیٹ ہو گیا۔' },
  helper: { en: 'At least 8 characters.', ur: 'کم از کم 8 حروف۔' },
};


/** Pull the server's own message out of the api client's error wrapper. */
function serverMessage(e: unknown): string {
  const msg = e instanceof Error ? e.message : 'Password change failed. Please try again.';
  const cut = msg.indexOf('—');
  return cut >= 0 ? msg.slice(cut + 1).trim() : msg;
}

/** Change password screen. */
export default function ChangePasswordScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const router = useRouter();
  const [oldPw, setOldPw] = useState<string>('');
  const [newPw, setNewPw] = useState<string>('');
  const [confirm, setConfirm] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<boolean>(false);

  /** Delayed-back timer: cleared on unmount so it never pops an unrelated screen. */
  const backTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (backTimer.current) clearTimeout(backTimer.current);
  }, []);

  /** Validate fields, then change the password via the real backend. */
  const onSave = async () => {
    if (!oldPw) { setError('Please enter your current password.'); return; }
    if (newPw.length < 8) { setError('The new password must be at least 8 characters long.'); return; }
    if (newPw !== confirm) { setError('The new password and the confirmation do not match.'); return; }
    setError(null);
    setSaving(true);
    try {
      await changeFarmerPassword(oldPw, newPw);
      setSaved(true);
      backTimer.current = setTimeout(() => router.back(), 900);
    } catch (e) {
      setError(serverMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen title={t(STR.title)} subtitle={t(STR.subtitle)}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={S.list}>
        <FarmerBanner kind="shop" title={t(STR.title)} subtitle={t(STR.subtitle)} height={120} />
        <Card accent="secondary" style={S.card}>
          {/* Amber accent bar — the form card opens on the secondary colour. */}
          <View style={S.accentBar} />
          <View>
            <Text style={S.label}>{t(STR.currentPw)}</Text>
            <TextInput
              style={S.input}
              value={oldPw}
              onChangeText={setOldPw}
              secureTextEntry
              placeholder={t(STR.currentPh)}
              placeholderTextColor={c.textMuted}
              autoCapitalize="none"
            />
          </View>
          <View>
            <Text style={S.label}>{t(STR.newPw)}</Text>
            <TextInput
              style={S.input}
              value={newPw}
              onChangeText={setNewPw}
              secureTextEntry
              placeholder={t(STR.newPh)}
              placeholderTextColor={c.textMuted}
              autoCapitalize="none"
            />
            <Text style={S.helper}>{t(STR.helper)}</Text>
          </View>
          <View>
            <Text style={S.label}>{t(STR.confirmPw)}</Text>
            <TextInput
              style={S.input}
              value={confirm}
              onChangeText={setConfirm}
              secureTextEntry
              placeholder={t(STR.repeatPh)}
              placeholderTextColor={c.textMuted}
              autoCapitalize="none"
            />
          </View>
        </Card>

        <ErrorPopup visible={!!error} message={error} onClose={() => setError(null)} />
        {saved ? <Text style={S.success}>{t(STR.saved)}</Text> : null}

        <AppButton label={t(STR.savePw)} onPress={onSave} loading={saving} />
      </ScrollView>
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  list: { paddingBottom: 32, gap: 16 },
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
