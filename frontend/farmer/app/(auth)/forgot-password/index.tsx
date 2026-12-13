// REDESIGN v2 (2026-12-04): premium restyle — theme tokens via useTheme(),
// EN/UR strings via useLanguage(). Logic, routes, service calls unchanged.
// Forgot-password screen: enter email -> reset link sent.
// Farmer role calls the real farmer auth service (the web Supabase project
// sends the reset email). Customer is not part of this farmer build.
import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Screen } from '../../../src/components/common/Screen';
import { AppButton } from '../../../src/components/common/AppButton';
import { Card } from '../../../src/components/common/Card';
import { useTheme } from '../../../src/theme/ThemeContext';
import { useLanguage } from '../../../src/i18n/LanguageContext';
import { ErrorPopup } from '../../../src/components/common/ErrorPopup';
import { forgotPasswordFarmer } from '../../../src/services/authService';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  title: { en: 'Forgot password?', ur: 'پاس ورڈ بھول گئے؟' },
  subtitle: { en: 'Get a reset link', ur: 'ری سیٹ لنک حاصل کریں' },
  email: { en: 'Email', ur: 'ای میل' },
  sendLink: { en: 'Send reset link', ur: 'ری سیٹ لنک بھیجیں' },
  linkSent: { en: 'Link sent', ur: 'لنک بھیج دیا گیا' },
  setNewPw: { en: 'Set a new password', ur: 'نیا پاس ورڈ سیٹ کریں' },
  goLogin: { en: 'Go to login', ur: 'لاگ ان پر جائیں' },
};


/** Request a password reset link; shows a success card when "sent". */
export default function ForgotPasswordScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const router = useRouter();
  const params = useLocalSearchParams<{ role?: string }>();
  const isCustomer = params.role === 'customer';
  const [identifier, setIdentifier] = useState('');
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Send the reset link via the real farmer auth service. */
  const handleSend = async () => {
    if (isCustomer) {
      setError('Password reset for customers is not available in this farmer app.');
      return;
    }
    if (!identifier.trim()) {
      setError('Enter your email.');
      return;
    }
    setError(null);
    setSending(true);
    try {
      await forgotPasswordFarmer(identifier.trim());
      setSent(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <Screen title={t(STR.title)} subtitle={t(STR.subtitle)}>
      {!sent ? (
        <View>
          <Text style={S.label}>{t(STR.email)}</Text>
          <TextInput
            style={S.input}
            value={identifier}
            onChangeText={setIdentifier}
            placeholder="you@email.com"
            placeholderTextColor={c.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
          />
          <ErrorPopup visible={!!error} message={error} onClose={() => setError(null)} />
          <View style={S.gap}>
            <AppButton label={t(STR.sendLink)} onPress={handleSend} loading={sending} />
          </View>
        </View>
      ) : (
        <Card style={S.card}>
          <Text style={S.successTitle}>{t(STR.linkSent)}</Text>
          <Text style={S.successText}>
            {`A password reset link has been sent to ${identifier.trim()}. Open the link in your email to set a new password, then log in.`}
          </Text>
          <View style={S.gap}>
            <AppButton
              label={t(STR.setNewPw)}
              onPress={() => router.push({ pathname: '/(auth)/reset-password', params: { identifier: identifier.trim() } })}
            />
          </View>
          <View style={S.gap}>
            <AppButton label={t(STR.goLogin)} variant="outline" onPress={() => router.replace('/(auth)/login')} />
          </View>
        </Card>
      )}
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  label: { fontSize: 15, fontWeight: '700', color: c.text, marginTop: 16, marginBottom: 8 },
  input: {
    height: 56, backgroundColor: c.input, borderRadius: 20, paddingHorizontal: 16,
    fontSize: 16, color: c.text, borderWidth: 1, borderColor: c.line,
  },
  error: { color: c.redText, backgroundColor: c.redTint, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, overflow: 'hidden', fontSize: 14, marginTop: 12, fontWeight: '600' },
  gap: { marginTop: 12 },
  card: { marginTop: 16 },
  successTitle: { fontSize: 20, fontWeight: '700', color: c.greenText },
  successText: { fontSize: 15, color: c.text, marginTop: 8, lineHeight: 22 },
});
