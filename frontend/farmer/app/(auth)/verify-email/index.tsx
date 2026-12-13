// REDESIGN v2 (2026-12-04): premium restyle — theme tokens via useTheme(),
// EN/UR strings via useLanguage(). Logic, routes, service calls unchanged.
// Email verification screen (REAL Supabase email verification on the web
// project, the same approach the web app uses — not a mock).
// The user types the 6-digit code Supabase emailed them, OR taps the
// verification link in the same email — both verify email ownership ONLY
// (never SuperAdmin approval). Code success -> session saved -> onboarding.
// Link success -> the callback returns the user to login (verified=1).
// Resend has a 60s cooldown. Wrong/expired codes show readable errors.
import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  NativeSyntheticEvent,
  TextInputKeyPressEventData,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Screen } from '../../../src/components/common/Screen';
import { AppButton } from '../../../src/components/common/AppButton';
import { Card } from '../../../src/components/common/Card';
import { useTheme } from '../../../src/theme/ThemeContext';
import { useLanguage } from '../../../src/i18n/LanguageContext';
import { ErrorPopup } from '../../../src/components/common/ErrorPopup';
import { getWebSupabaseClient } from '../../../src/services/authService';
import { saveSession, getAuthCallbackUrl } from '../../../src/api/client';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  title: { en: 'Email Verification', ur: 'ای میل کی تصدیق' },
  verifyEmail: { en: 'Verify email', ur: 'ای میل تصدیق کریں' },
  resendCode: { en: 'Resend code', ur: 'کوڈ دوبارہ بھیجیں' },
  sending: { en: 'Sending...', ur: 'بھیج رہا ہے…' },
  divider: { en: 'Or verify with a link', ur: 'یا لنک سے تصدیق کریں' },
  sendLink: { en: 'Send verification link', ur: 'تصدیق کا لنک بھیجیں' },
  backLogin: { en: 'Back to login', ur: 'لاگ ان پر واپس جائیں' },
  hint: { en: 'If you cannot find the code in your inbox, please check your spam folder.', ur: 'اگر آپ کو ان باکس میں کوڈ نہ ملے تو براہ کرم اپنا اسپیم فولڈر چیک کریں۔' },
  linkSentInfo: { en: 'Link sent. Open it from your email — no code needed. After the link opens, log in with your password.', ur: 'لنک بھیج دیا گیا۔ اپنے ای میل سے اسے کھولیں — کوڈ کی ضرورت نہیں۔ لنک کھلنے کے بعد اپنے پاس ورڈ سے لاگ ان کریں۔' },
};


const CODE_LENGTH = 6;
const RESEND_SECONDS = 60;

/** Read a single param that expo-router may give as string | string[]. */
function asString(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? '') : (v ?? '');
}

/** 6-box email-OTP entry with auto-advance and a real resend call. */
export default function VerifyEmailScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const email = asString(params.email);

  const [digits, setDigits] = useState<string[]>(Array(CODE_LENGTH).fill(''));
  const [timer, setTimer] = useState(RESEND_SECONDS);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [linkSent, setLinkSent] = useState(false);
  const [linkSending, setLinkSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const inputs = useRef<Array<TextInput | null>>([]);

  /** Countdown for the resend button. */
  useEffect(() => {
    if (timer <= 0) return;
    const id = setInterval(() => setTimer((t) => t - 1), 1000);
    return () => clearInterval(id);
  }, [timer]);

  /** Keep only the last typed digit; jump to the next box. */
  const handleChange = (text: string, index: number) => {
    const d = text.replace(/\D/g, '').slice(-1);
    const next = [...digits];
    next[index] = d;
    setDigits(next);
    setError(null);
    if (d && index < CODE_LENGTH - 1) inputs.current[index + 1]?.focus();
  };

  /** Backspace on an empty box moves focus to the previous box. */
  const handleKeyPress = (e: NativeSyntheticEvent<TextInputKeyPressEventData>, index: number) => {
    if (e.nativeEvent.key === 'Backspace' && !digits[index] && index > 0) {
      inputs.current[index - 1]?.focus();
    }
  };

  /** Verify the code with Supabase Auth -> save session -> onboarding. */
  const handleVerify = async () => {
    const code = digits.join('');
    if (code.length < CODE_LENGTH) {
      setError('Please enter the complete 6-digit code.');
      return;
    }
    if (!email) {
      setError('Email is missing. Please sign up again.');
      return;
    }
    setError(null);
    setInfo(null);
    setVerifying(true);
    try {
      const { data, error: otpError } = await getWebSupabaseClient().auth.verifyOtp({
        email,
        token: code,
        type: 'signup',
      });
      if (otpError) throw otpError;
      const token = data.session?.access_token;
      if (!token) throw new Error('Verification incomplete. Please try again.');
      await saveSession(token, 'farmer', data.session?.refresh_token ?? undefined);
      router.replace('/onboarding/personal');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Verification failed.';
      if (/already been verified|already confirmed/i.test(msg)) {
        // Verified but no session issued — go log in with the password.
        setInfo(msg);
        router.replace({ pathname: '/(auth)/login', params: { role: 'farmer', verified: '1' } });
      } else {
        setError(msg);
      }
    } finally {
      setVerifying(false);
    }
  };

  /** Real resend via Supabase Auth; restarts the 60s cooldown. */
  const handleResend = async () => {
    if (!email || resending) return;
    setError(null);
    setInfo(null);
    setResending(true);
    try {
      const { error: resendError } = await getWebSupabaseClient().auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: getAuthCallbackUrl() },
      });
      if (resendError) throw resendError;
      setTimer(RESEND_SECONDS);
      setDigits(Array(CODE_LENGTH).fill(''));
      setInfo('A new code has been sent. Please check your inbox or spam folder.');
      inputs.current[0]?.focus();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'There was a problem sending the code.');
    } finally {
      setResending(false);
    }
  };

  /** Send the verification LINK instead of a code. Same Supabase resend
   *  call as the code path — the email template decides link vs code
   *  (Track 2). The link verifies email ownership ONLY; it never grants
   *  SuperAdmin approval. The 6-digit code path above keeps working. */
  const handleSendLink = async () => {
    if (!email || linkSending) return;
    setError(null);
    setInfo(null);
    setLinkSending(true);
    try {
      const { error: linkError } = await getWebSupabaseClient().auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: getAuthCallbackUrl() },
      });
      if (linkError) throw linkError;
      setTimer(RESEND_SECONDS);
      setLinkSent(true);
      setInfo('Verification link sent — check your email and tap the link. Your account will be verified automatically, then log in.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the link. Please try again.');
    } finally {
      setLinkSending(false);
    }
  };

  return (
    <Screen
      title={t(STR.title)}
      subtitle={email ? `Enter the 6-digit code sent to ${email}` : 'Enter the code sent to your email'}
    >
      <Card style={S.card}>
        <View style={S.boxes}>
          {digits.map((d, i) => (
            <TextInput
              key={i}
              ref={(r) => { inputs.current[i] = r; }}
              style={S.box}
              value={d}
              onChangeText={(t) => handleChange(t, i)}
              onKeyPress={(e) => handleKeyPress(e, i)}
              keyboardType="number-pad"
              maxLength={1}
              selectTextOnFocus
              editable={!verifying}
            />
          ))}
        </View>
        <Text style={S.hint}>{t(STR.hint)}</Text>
      </Card>

      <ErrorPopup visible={!!error} message={error} onClose={() => setError(null)} />
      {info ? <Text style={S.info}>{info}</Text> : null}

      <View style={S.gap}>
        <AppButton label={t(STR.verifyEmail)} onPress={handleVerify} loading={verifying} />
      </View>

      <View style={S.resendRow}>
        {timer > 0 ? (
          <Text style={S.timer}>Resend ({timer}s)</Text>
        ) : (
          <Pressable onPress={handleResend} disabled={resending}>
            <Text style={[S.link, resending && S.linkDisabled]}>
              {resending ? 'Sending...' : 'Resend code'}
            </Text>
          </Pressable>
        )}
      </View>

      <Text style={S.divider}>{t(STR.divider)}</Text>
      <View style={S.gap}>
        <AppButton label={t(STR.sendLink)} variant="outline" onPress={handleSendLink} loading={linkSending} />
      </View>
      {linkSent ? (
        <Text style={S.info}>{t(STR.linkSentInfo)}</Text>
      ) : null}
      <Pressable
        onPress={() => router.replace({ pathname: '/(auth)/login', params: { role: 'farmer' } })}
        style={S.resendRow}
      >
        <Text style={S.link}>{t(STR.backLogin)}</Text>
      </Pressable>
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  card: { marginTop: 16 },
  boxes: { flexDirection: 'row', justifyContent: 'space-between' },
  box: {
    width: 48, height: 56, backgroundColor: c.input, borderRadius: 20,
    borderWidth: 1, borderColor: c.line, textAlign: 'center',
    fontSize: 22, fontFamily: 'BricolageGrotesque_700Bold', color: c.text,
  },
  hint: { fontSize: 13, fontFamily: 'BricolageGrotesque_400Regular', color: c.textMuted, marginTop: 12, textAlign: 'center' },
  error: { color: c.redText, backgroundColor: c.redTint, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, overflow: 'hidden', fontSize: 14, fontFamily: 'BricolageGrotesque_600SemiBold', marginTop: 12, textAlign: 'center' },
  info: { color: c.greenText, backgroundColor: c.greenTint, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, overflow: 'hidden', fontSize: 14, fontFamily: 'BricolageGrotesque_600SemiBold', marginTop: 12, textAlign: 'center' },
  gap: { marginTop: 12 },
  resendRow: { alignItems: 'center', marginTop: 16 },
  divider: { fontSize: 14, fontFamily: 'BricolageGrotesque_400Regular', color: c.textMuted, textAlign: 'center', marginTop: 20 },
  timer: { color: c.textMuted, fontSize: 14, fontFamily: 'BricolageGrotesque_400Regular' },
  link: { color: c.blueText, fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15 },
  linkDisabled: { color: c.textMuted },
});
