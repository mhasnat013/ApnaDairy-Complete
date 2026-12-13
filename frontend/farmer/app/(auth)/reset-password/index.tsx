// REDESIGN v2 (2026-12-04): premium restyle — theme tokens via useTheme(),
// EN/UR strings via useLanguage(). Logic, routes, service calls unchanged.
// Reset-password screen: set a new password after the forgot-password flow.
// REAL: uses the Supabase recovery session (the user tapped the email link
// and the app exchanged it for a session) and calls auth.updateUser().
// The farmer reset email is sent by the web Supabase project, so the web
// client is checked first, then the mobile-project client. Without a
// recovery session on either client, the screen explains the link expired
// instead of faking a success.
import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Screen } from '../../../src/components/common/Screen';
import { AppButton } from '../../../src/components/common/AppButton';
import { Card } from '../../../src/components/common/Card';
import { useTheme } from '../../../src/theme/ThemeContext';
import { useLanguage } from '../../../src/i18n/LanguageContext';
import { ErrorPopup } from '../../../src/components/common/ErrorPopup';
import { getSupabaseClient } from '../../../src/api/client';
import { getWebSupabaseClient } from '../../../src/services/authService';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  title: { en: 'New password', ur: 'نیا پاس ورڈ' },
  subtitle: { en: 'Choose a secure password', ur: 'محفوظ پاس ورڈ منتخب کریں' },
  newPw: { en: 'New password (min 8 characters)', ur: 'نیا پاس ورڈ (کم از کم 8 حروف)' },
  confirmPw: { en: 'Confirm your password', ur: 'اپنے پاس ورڈ کی تصدیق کریں' },
  savePw: { en: 'Save password', ur: 'پاس ورڈ محفوظ کریں' },
  linkExpired: { en: 'Link expired', ur: 'لنک ختم ہو گیا' },
  getNewLink: { en: 'Get a new link', ur: 'نیا لنک حاصل کریں' },
  pwChanged: { en: 'Password changed', ur: 'پاس ورڈ تبدیل ہو گیا' },
  loginNow: { en: 'Log in with your new password now.', ur: 'اب اپنے نئے پاس ورڈ سے لاگ ان کریں۔' },
  goLogin: { en: 'Go to login', ur: 'لاگ ان پر جائیں' },
  checking: { en: 'Checking link…', ur: 'لنک چیک ہو رہا ہے…' },
};


/** Return the Supabase client that currently holds a recovery session
 *  (web project first = farmer lane, then the mobile project), or null. */
async function findRecoveryClient(): Promise<SupabaseClient | null> {
  const clients: SupabaseClient[] = [];
  try {
    clients.push(getWebSupabaseClient());
  } catch {
    // Farmer auth not configured — skip the web client.
  }
  try {
    clients.push(getSupabaseClient());
  } catch {
    // Skip the mobile client too if it is unavailable.
  }
  for (const client of clients) {
    try {
      const { data } = await client.auth.getSession();
      if (data.session) return client;
    } catch {
      // Try the next client.
    }
  }
  return null;
}

/** Set a new password (min 8 chars, must match confirmation). */
export default function ResetPasswordScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recoveryClient, setRecoveryClient] = useState<SupabaseClient | null | undefined>(undefined);

  /** A recovery session must exist (user arrived via the email link). */
  useEffect(() => {
    let alive = true;
    (async () => {
      const client = await findRecoveryClient();
      if (alive) setRecoveryClient(client);
    })();
    return () => {
      alive = false;
    };
  }, []);

  /** Validate and set the new password via Supabase Auth. */
  const handleReset = async () => {
    if (!recoveryClient) {
      setError('The reset link is invalid or has expired. Please get a new link.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirm) {
      setError('Both passwords must match.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const { error: updateError } = await recoveryClient.auth.updateUser({
        password,
      });
      if (updateError) throw updateError;
      setDone(true);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Failed to save your password. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  if (recoveryClient === undefined) {
    return (
      <Screen title={t(STR.title)} subtitle={t(STR.subtitle)}>
        <Text style={S.checking}>{t(STR.checking)}</Text>
      </Screen>
    );
  }

  if (recoveryClient === null) {
    return (
      <Screen title={t(STR.title)} subtitle={t(STR.subtitle)}>
        <Card style={S.card}>
          <Text style={S.successTitle}>{t(STR.linkExpired)}</Text>
          <Text style={S.successText}>
            The reset link is invalid or has expired. Tap the link in your email, or get a new link.
          </Text>
          <View style={S.gap}>
            <AppButton
              label={t(STR.getNewLink)}
              onPress={() => router.replace('/(auth)/forgot-password')}
            />
          </View>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen title={t(STR.title)} subtitle={t(STR.subtitle)}>
      {!done ? (
        <View>
          <Text style={S.label}>{t(STR.newPw)}</Text>
          <TextInput
            style={S.input}
            value={password}
            onChangeText={setPassword}
            placeholder={t(STR.title)}
            placeholderTextColor={c.textMuted}
            secureTextEntry
          />
          <Text style={S.label}>{t(STR.confirmPw)}</Text>
          <TextInput
            style={S.input}
            value={confirm}
            onChangeText={setConfirm}
            placeholder="Confirm password"
            placeholderTextColor={c.textMuted}
            secureTextEntry
          />
          <ErrorPopup visible={!!error} message={error} onClose={() => setError(null)} />
          <View style={S.gap}>
            <AppButton label={t(STR.savePw)} onPress={handleReset} loading={saving} />
          </View>
        </View>
      ) : (
        <Card style={S.card}>
          <Text style={S.successTitle}>{t(STR.pwChanged)}</Text>
          <Text style={S.successText}>{t(STR.loginNow)}</Text>
          <View style={S.gap}>
            <AppButton label={t(STR.goLogin)} onPress={() => router.replace('/(auth)/login')} />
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
  checking: { fontSize: 15, color: c.textMuted, marginTop: 24, textAlign: 'center' },
});
