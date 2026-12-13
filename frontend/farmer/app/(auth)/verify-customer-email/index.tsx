// REDESIGN v2 (2026-12-04): premium restyle — theme tokens via useTheme(),
// EN/UR strings via useLanguage(). Logic, routes, service calls unchanged.
// Customer email OTP verification: 6-box code input with 60s resend timer.
// Called after customer signup; the B2C backend emails a 6-digit code.
// On success the session is saved (role='customer') and the user goes to
// the customer home. If the backend asks for a manual login instead,
// the user is sent to the login screen.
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
import {
  verifyCustomerEmail,
  resendCustomerVerification,
  sendCustomerVerificationLink,
} from '../../../src/services/customerAuthService';
import { getMyProfile } from '../../../src/services/customer/authService';
import { getSession, saveSession } from '../../../src/api/client';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  title: { en: 'Verify email', ur: 'ای میل تصدیق کریں' },
  subtitle: { en: 'Enter the code we sent you', ur: 'وہ کوڈ درج کریں جو ہم نے آپ کو بھیجا ہے' },
  verify: { en: 'Verify', ur: 'تصدیق کریں' },
  resendCode: { en: 'Resend code', ur: 'کوڈ دوبارہ بھیجیں' },
  sending: { en: 'Sending...', ur: 'بھیج رہا ہے…' },
  divider: { en: 'Or verify with a link', ur: 'یا لنک سے تصدیق کریں' },
  sendLink: { en: 'Send verification link', ur: 'تصدیق کا لنک بھیجیں' },
  backLogin: { en: 'Back to login', ur: 'لاگ ان پر واپس جائیں' },
  didNotGet: { en: 'Did not get the code? ', ur: 'کوڈ نہیں ملا؟ ' },
  linkSentInfo: { en: 'Link sent. Open it from your email — no code needed. After the link opens, log in with your password.', ur: 'لنک بھیج دیا گیا۔ اپنے ای میل سے اسے کھولیں — کوڈ کی ضرورت نہیں۔ لنک کھلنے کے بعد اپنے پاس ورڈ سے لاگ ان کریں۔' },
};

const CODE_LENGTH = 6;
const RESEND_SECONDS = 60;

/** Read a single param that expo-router may give as string | string[]. */
function asString(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? '') : (v ?? '');
}

/** 6-box email OTP entry with auto-advance and resend timer. */
export default function VerifyCustomerEmailScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string; role?: string }>();
  const email = asString(params.email);
  // REDESIGN v4: rider signups verify here too (role='rider').
  const verifyRole: 'customer' | 'rider' = params.role === 'rider' ? 'rider' : 'customer';

  const [digits, setDigits] = useState<string[]>(Array(CODE_LENGTH).fill(''));
  const [timer, setTimer] = useState(RESEND_SECONDS);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [linkSent, setLinkSent] = useState(false);
  const [linkSending, setLinkSending] = useState(false);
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
  const handleKeyPress = (
    e: NativeSyntheticEvent<TextInputKeyPressEventData>,
    index: number
  ) => {
    if (e.nativeEvent.key === 'Backspace' && !digits[index] && index > 0) {
      inputs.current[index - 1]?.focus();
    }
  };

  /** Submit the 6-digit code to the real B2C backend. */
  const handleVerify = async () => {
    const code = digits.join('');
    if (code.length !== CODE_LENGTH) {
      setError('Enter the 6-digit code from your email.');
      return;
    }
    if (!email) {
      setError('Email address is missing. Please sign up again.');
      return;
    }
    setError(null);
    setVerifying(true);
    try {
      const { loginRequired } = await verifyCustomerEmail(email, code, verifyRole);
      if (loginRequired) {
        router.replace({ pathname: '/(auth)/login', params: { role: verifyRole } });
      } else {
        // LOGIN FIX 2026-12-04: the login screen no longer passes a role,
        // so this screen may have verified with the default 'customer'
        // role for a rider account. Read the profile back and correct the
        // saved role (saveSession keeps the stored refresh token when
        // none is passed). A failed read keeps the verified-with role.
        let role: 'customer' | 'rider' = verifyRole;
        try {
          const profile = await getMyProfile();
          if (profile.role === 'rider' || profile.role === 'customer') {
            role = profile.role;
            const sess = await getSession();
            if (sess && sess.role !== role) {
              await saveSession(sess.token, role);
            }
          }
        } catch {
          // Keep the role we verified with.
        }
        if (role === 'rider') {
          router.replace('/(rider)/onboarding/splash');
        } else {
          router.replace('/(customer)/home');
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Verification failed. Please try again.');
    } finally {
      setVerifying(false);
    }
  };

  /** Send the verification LINK instead of a code. Same backend resend as
   *  the code path — the email template decides link vs code (Track 2).
   *  The link verifies email ownership ONLY; it never grants SuperAdmin
   *  approval. The 6-digit code path above keeps working. */
  const handleSendLink = async () => {
    if (!email || linkSending) return;
    setError(null);
    setInfo(null);
    setLinkSending(true);
    try {
      await sendCustomerVerificationLink(email);
      setTimer(RESEND_SECONDS);
      setLinkSent(true);
      setInfo('Verification link sent — check your email and tap the link. Your account will be verified automatically, then log in.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the link. Please try again.');
    } finally {
      setLinkSending(false);
    }
  };

  /** Resend the code via the real B2C backend. */
  const handleResend = async () => {
    if (timer > 0 || !email) return;
    setError(null);
    setResending(true);
    try {
      await resendCustomerVerification(email);
      setTimer(RESEND_SECONDS);
      setDigits(Array(CODE_LENGTH).fill(''));
      inputs.current[0]?.focus();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not resend the code.');
    } finally {
      setResending(false);
    }
  };

  return (
    <Screen title={t(STR.title)} subtitle={t(STR.subtitle)}>
      <Card style={S.info}>
        <Text style={S.infoText}>
          We sent a 6-digit verification code to{'\n'}
          <Text style={S.infoEmail}>{email || 'your email'}</Text>
        </Text>
      </Card>

      <View style={S.boxes}>
        {digits.map((d, i) => (
          <TextInput
            key={i}
            ref={(r) => {
              inputs.current[i] = r;
            }}
            style={[S.box, d ? S.boxFilled : null]}
            value={d}
            onChangeText={(t) => handleChange(t, i)}
            onKeyPress={(e) => handleKeyPress(e, i)}
            keyboardType="number-pad"
            maxLength={1}
            selectTextOnFocus
          />
        ))}
      </View>

      <ErrorPopup visible={!!error} message={error} onClose={() => setError(null)} />
      {info ? <Text style={S.notice}>{info}</Text> : null}

      <View style={S.gap}>
        <AppButton label={t(STR.verify)} onPress={handleVerify} loading={verifying} />
      </View>

      <View style={S.resendRow}>
        <Text style={S.resendText}>{t(STR.didNotGet)}</Text>
        {timer > 0 ? (
          <Text style={S.resendText}>Resend in {timer}s</Text>
        ) : (
          <Text style={S.resendLink} onPress={handleResend}>
            {resending ? 'Sending...' : 'Resend code'}
          </Text>
        )}
      </View>

      <Text style={S.divider}>{t(STR.divider)}</Text>
      <View style={S.gap}>
        <AppButton label={t(STR.sendLink)} variant="outline" onPress={handleSendLink} loading={linkSending} />
      </View>
      {linkSent ? (
        <Text style={S.notice}>{t(STR.linkSentInfo)}</Text>
      ) : null}
      <Pressable
        onPress={() => router.replace({ pathname: '/(auth)/login', params: { role: verifyRole } })}
        style={S.resendRow}
      >
        <Text style={S.link}>{t(STR.backLogin)}</Text>
      </Pressable>
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  info: { marginTop: 8 },
  infoText: { fontSize: 14, color: c.text, lineHeight: 21, textAlign: 'center' },
  infoEmail: { fontWeight: '700', color: c.greenText },
  boxes: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 24,
    paddingHorizontal: 8,
  },
  box: {
    width: 48,
    height: 56,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.input,
    fontSize: 22,
    fontWeight: '700',
    color: c.text,
    textAlign: 'center',
  },
  boxFilled: { borderColor: c.fillBlue, borderWidth: 2 },
  error: { color: c.redText, backgroundColor: c.redTint, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, overflow: 'hidden', fontSize: 14, marginTop: 16, fontWeight: '600', textAlign: 'center' },
  notice: { color: c.greenText, backgroundColor: c.greenTint, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, overflow: 'hidden', fontSize: 14, marginTop: 16, fontWeight: '600', textAlign: 'center' },
  divider: { fontSize: 14, color: c.textMuted, textAlign: 'center', marginTop: 20 },
  link: { color: c.blueText, fontWeight: '700', fontSize: 15 },
  gap: { marginTop: 24 },
  resendRow: { flexDirection: 'row', justifyContent: 'center', marginTop: 20 },
  resendText: { fontSize: 14, color: c.textMuted },
  resendLink: { fontSize: 14, color: c.blueText, fontWeight: '700' },
});
