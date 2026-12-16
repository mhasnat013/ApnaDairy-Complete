// REDESIGN v2 (2026-12-04): premium restyle — theme tokens via useTheme(),
// EN/UR strings via useLanguage(). Logic, routes, service calls unchanged.
// Login screen for the ApnaDairy unified app (v2).
//
// LOGIN FIX 2026-12-04: the role selector is GONE — no Farmer/Customer/
// Rider picker on this screen. Login is email + password only; the app
// routes automatically to the right home from the account's role:
//   customer -> B2C backend (mobile project) profile role
//   rider    -> same B2C backend, role='rider' (loginRider)
//   farmer   -> web project Supabase (loginWithSupabase role='farmer')
// Signup KEEPS its role step (role cards live on the signup screen).
// Google: customer lane first (mobile project); a saved session routes by
// its role, otherwise Continue-as — picking Farmer there runs the
// farmer-lane (web project) Google sign-in and links the profile.
// Everything else on this screen is unchanged (show/hide password, the
// verification-link panel with its 60s cooldown, verified notice).
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Screen } from '@shared/components/common/Screen';
import { AppButton } from '@shared/components/common/AppButton';
import { Card } from '@shared/components/common/Card';
import { Logo } from '@shared/components/common/Logo';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { loginWithSupabase, getWebSupabaseClient } from '@shared/services/authService';
import { sendCustomerVerificationLink } from '@customer/services/customerAuthService';
import {
  signInWithGoogle as signInWithGoogleCustomer,
  loginCustomer as loginCustomerWithProfile,
} from '@customer/services/authService';
import { loginRider } from '@rider/services/riderService';
import { signInWithGoogle as signInWithGoogleFarmer, tryExistingFarmerSession } from '@shared/api/googleAuth';
import {
  getSession,
  getAuthCallbackUrl,
  isEmailNotConfirmedText,
  EMAIL_NOT_CONFIRMED_MESSAGE,
} from '@shared/api/client';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  login: { en: 'Login', ur: 'لاگ ان' },
  subtitle: { en: 'Welcome to ApnaDairy', ur: 'اپنا ڈیری میں خوش آمدید' },
  email: { en: 'Email', ur: 'ای میل' },
  password: { en: 'Password', ur: 'پاس ورڈ' },
  loginBtn: { en: 'Login', ur: 'لاگ ان کریں' },
  google: { en: 'Continue with Google', ur: 'گوگل سے جاری رکھیں' },
  forgot: { en: 'Forgot password?', ur: 'پاس ورڈ بھول گئے؟' },
  signup: { en: 'New account? Sign up', ur: 'نیا اکاؤنٹ؟ سائن اپ کریں' },
  brandTag: { en: 'Pure milk, sold fairly', ur: 'خالص دودھ، منصفانہ قیمت' },
  show: { en: 'Show', ur: 'دکھائیں' },
  hide: { en: 'Hide', ur: 'چھپائیں' },
  verifiedInfo: { en: 'Your email is verified. Please log in with your password.', ur: 'آپ کا ای میل تصدیق شدہ ہے۔ براہ کرم اپنے پاس ورڈ سے لاگ ان کریں۔' },
  resendLink: { en: 'Resend link', ur: 'لنک دوبارہ بھیجیں' },
  useCode: { en: 'Use a code instead', ur: 'اس کے بجائے کوڈ استعمال کریں' },
  linkSent: { en: 'Link sent. Open it from your email — no code needed.', ur: 'لنک بھیج دیا گیا۔ اپنے ای میل سے اسے کھولیں — کوڈ کی ضرورت نہیں۔' },
  panelGuard: { en: 'This only confirms your email address. Buying still needs SuperAdmin approval.', ur: 'اس سے صرف آپ کا ای میل پتہ تصدیق ہوتا ہے۔ خریداری کے لیے ابھی بھی سپر ایڈمن کی منظوری درکار ہے۔' },
};

/** Rough network/timeout signal in an error message (Supabase / fetch).
 *  Used so a dead connection is reported as a connection problem instead
 *  of blaming the password. */
function isNetworkErrorText(msg: string): boolean {
  return /network|timeout|timed out|failed to fetch|econnrefused|enotfound/i.test(msg);
}

/** Login: email + password only, automatic role routing. No role picker. */
export default function LoginScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const router = useRouter();
  const params = useLocalSearchParams<{ verified?: string }>();
  const verified = params.verified === '1';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showLinkPanel, setShowLinkPanel] = useState(false);
  // Which lane reported the unconfirmed email: 'b2c' (customer or rider)
  // or 'farmer' (web project). Decides where the resend link / code
  // screen points.
  const [notConfirmedLane, setNotConfirmedLane] = useState<'b2c' | 'farmer' | null>(null);
  const [linkSending, setLinkSending] = useState(false);
  const [linkSent, setLinkSent] = useState(false);
  const [linkTimer, setLinkTimer] = useState(0);

  /** Countdown for the resend-link button (60s cooldown). */
  useEffect(() => {
    if (linkTimer <= 0) return;
    const id = setInterval(() => setLinkTimer((t) => t - 1), 1000);
    return () => clearInterval(id);
  }, [linkTimer]);

  /** Automatic login: try the customer lane, then rider, then farmer.
   *  Each lane either logs in (route home) or throws; only the
   *  email-not-confirmed error stops the chain with the link panel.
   *  A wrong password fails every lane and shows one generic message —
   *  the screen never says which lane the account is on. */
  const handleLogin = async () => {
    if (!email.includes('@') || !password) {
      setError('Please enter your email and password.');
      return;
    }
    setError(null);
    setShowLinkPanel(false);
    setNotConfirmedLane(null);
    setLoading(true);
    let hadNetworkError = false;
    try {
      // Lane 1 — customer (B2C backend). loginCustomerWithProfile saves
      // the session and checks the profile role; a rider account throws
      // 'This account is not a customer account.' and an unconfirmed
      // email throws the not-confirmed message.
      try {
        await loginCustomerWithProfile(email.trim(), password);
        router.replace('/(customer)/home');
        return;
      } catch (e) {
        const msg = e instanceof Error ? e.message : '';
        if (isEmailNotConfirmedText(msg)) {
          setError(EMAIL_NOT_CONFIRMED_MESSAGE);
          setShowLinkPanel(true);
          setNotConfirmedLane('b2c');
          return;
        }
        if (msg === 'This account is not a customer account.') {
          // Lane 2 — rider (same B2C backend, role='rider').
          try {
            await loginRider(email.trim(), password);
            router.replace('/(rider)/home');
            return;
          } catch (e2) {
            const msg2 = e2 instanceof Error ? e2.message : '';
            if (isEmailNotConfirmedText(msg2)) {
              setError(EMAIL_NOT_CONFIRMED_MESSAGE);
              setShowLinkPanel(true);
              setNotConfirmedLane('b2c');
              return;
            }
            if (isNetworkErrorText(msg2)) hadNetworkError = true;
            // Rider lane also failed — fall through to the farmer lane.
          }
        } else if (isNetworkErrorText(msg)) {
          hadNetworkError = true;
        }
      }

      // Lane 3 — farmer (web project Supabase). Validates via getMe() and
      // clears the session on failure, same as before.
      try {
        await loginWithSupabase(email.trim(), password, 'farmer');
        router.replace('/(tabs)/home');
        return;
      } catch (e) {
        const msg = e instanceof Error ? e.message : '';
        if (isEmailNotConfirmedText(msg)) {
          setError(EMAIL_NOT_CONFIRMED_MESSAGE);
          setShowLinkPanel(true);
          setNotConfirmedLane('farmer');
          return;
        }
        if (isNetworkErrorText(msg)) hadNetworkError = true;
      }

      setError(
        hadNetworkError
          ? 'Connection problem. Check your internet and try again.'
          : 'Email or password is incorrect. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  /** Google sign-in, customer/rider lane first (mobile project). An
   *  existing profile routes DIRECTLY to its home (customer or rider);
   *  a brand-new Google user (no session saved) goes to Continue-as to
   *  pick Customer, Farmer or Rider, then straight home. Farmers:
   *  Continue-as -> Farmer runs the farmer-lane (web project) Google
   *  sign-in and routes to the farmer home. */
  const handleGoogle = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      await signInWithGoogleCustomer();
      const sess = await getSession();
      // The lane saves a session only when a profile already exists,
      // with that profile's real role — route straight to its home.
      if (sess?.role === 'customer') {
        router.replace('/(customer)/home');
      } else if (sess?.role === 'rider') {
        router.replace('/(rider)/home');
      } else if (await tryExistingFarmerSession()) {
        // Existing farmer: role was chosen at first sign-up — direct home,
        // never ask to select a role again.
        router.replace('/(tabs)/home');
      } else {
        // No customer/rider profile and no live farmer session: run the
        // farmer lane once — an existing farmer lands straight home; only
        // a brand-new Google user reaches Continue-as (first sign-up).
        try {
          await signInWithGoogleFarmer();
        } catch {
          // Cancelled second lane: fall through to role selection.
        }
        const sess2 = await getSession();
        if (sess2?.role === 'farmer') router.replace('/(tabs)/home');
        else router.replace('/(auth)/continue-as');
      }
    } catch (e) {
      // Simple popup only — never raw provider/backend error text.
      const msg = e instanceof Error ? e.message : '';
      setError(/cancel/i.test(msg) ? 'Google sign-in was cancelled.' : 'Google sign-in could not finish. Please try again.');
    } finally {
      setGoogleLoading(false);
    }
  };

  /** Re-send the verification LINK for the entered email (60s cooldown).
   *  Customer/rider: the B2C backend resend (link or code, per email
   *  template). Farmer: Supabase resend on the web project. The link
   *  verifies email ownership ONLY — it never grants SuperAdmin approval. */
  const handleResendLink = async () => {
    const clean = email.trim();
    if (!clean || !clean.includes('@')) {
      setError('Enter your email.');
      return;
    }
    if (linkTimer > 0 || linkSending) return;
    setError(null);
    setLinkSending(true);
    try {
      if (notConfirmedLane === 'b2c') {
        await sendCustomerVerificationLink(clean);
      } else {
        const { error: resendError } = await getWebSupabaseClient().auth.resend({
          type: 'signup',
          email: clean,
          options: { emailRedirectTo: getAuthCallbackUrl() },
        });
        if (resendError) throw resendError;
      }
      setLinkTimer(60);
      setLinkSent(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the verification link. Please try again.');
    } finally {
      setLinkSending(false);
    }
  };

  /** Fall back to the 6-digit code screen for the lane that reported the
   *  unconfirmed email. B2C (customer/rider): no role param — the code
   *  screen defaults to the customer flow and corrects the role from the
   *  profile after verification. Farmer: the farmer code screen. */
  const handleUseCodeInstead = () => {
    if (notConfirmedLane === 'farmer') {
      router.push({ pathname: '/(auth)/verify-email', params: { email: email.trim() } });
    } else {
      router.push({ pathname: '/(auth)/verify-customer-email', params: { email: email.trim() } });
    }
  };

  return (
    <Screen hideBack title={t(STR.login)} subtitle={t(STR.subtitle)}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={S.flex}>
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View style={S.brand}>
            <Logo size={100} />
            <Text style={S.brandTag}>{t(STR.brandTag)}</Text>
          </View>

          {verified ? (
            <Text style={S.info}>{t(STR.verifiedInfo)}</Text>
          ) : null}

          <Text style={S.label}>{t(STR.email)}</Text>
          <TextInput
            style={S.input}
            value={email}
            onChangeText={setEmail}
            placeholder="you@email.com"
            placeholderTextColor={c.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            textContentType="emailAddress"
          />

          <Text style={S.label}>{t(STR.password)}</Text>
          <View style={S.passwordRow}>
            <TextInput
              style={S.passwordInput}
              value={password}
              onChangeText={setPassword}
              placeholder={t(STR.password)}
              placeholderTextColor={c.textMuted}
              secureTextEntry={!showPassword}
              autoComplete="password"
              textContentType="password"
            />
            <Pressable onPress={() => setShowPassword((s) => !s)} style={S.eye}>
              <Text style={S.eyeText}>{showPassword ? t({ en: 'Hide', ur: 'چھپائیں' }) : t({ en: 'Show', ur: 'دکھائیں' })}</Text>
            </Pressable>
          </View>

          <ErrorPopup visible={!!error} message={error} onClose={() => setError(null)} />

          {showLinkPanel ? (
            <Card style={S.panel}>
              <Text style={S.panelText}>
                We sent a verification link to {email.trim() || 'your email'}. Tap the link in your email — your account will be verified automatically.
              </Text>
              <Text style={S.panelGuard}>
                This only confirms your email address. Buying still needs SuperAdmin approval.
              </Text>
              {linkTimer > 0 ? (
                <Text style={S.timer}>Resend link ({linkTimer}s)</Text>
              ) : (
                <View style={S.gap}>
                  <AppButton label={t(STR.resendLink)} variant="outline" onPress={handleResendLink} loading={linkSending} />
                </View>
              )}
              {linkSent ? (
                <Text style={S.info}>{t(STR.linkSent)}</Text>
              ) : null}
              <Pressable onPress={handleUseCodeInstead} style={S.linkRow}>
                <Text style={S.link}>{t(STR.useCode)}</Text>
              </Pressable>
            </Card>
          ) : null}

          <View style={S.gap}>
            <AppButton label={t(STR.login)} variant="continue" onPress={handleLogin} loading={loading} />
          </View>
          <View style={S.gap}>
            <AppButton label={t(STR.google)} variant="google" onPress={handleGoogle} loading={googleLoading} />
          </View>

          <Pressable
            onPress={() => router.push('/(auth)/forgot-password')}
            style={S.linkRow}
          >
            <Text style={S.link}>{t(STR.forgot)}</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/(auth)/signup')}
            style={S.linkRow}
          >
            <Text style={S.link}>{t(STR.signup)}</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  flex: { flex: 1 },
  label: { fontSize: 15, fontWeight: '700', color: c.text, marginTop: 16, marginBottom: 8 },
  input: {
    height: 56, backgroundColor: c.input, borderRadius: 20, paddingHorizontal: 16,
    fontSize: 16, color: c.text, borderWidth: 1, borderColor: c.line,
  },
  passwordRow: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: c.input,
    borderRadius: 20, borderWidth: 1, borderColor: c.line, paddingRight: 8,
  },
  passwordInput: { flex: 1, height: 56, paddingHorizontal: 16, fontSize: 16, color: c.text },
  eye: { paddingHorizontal: 8, paddingVertical: 12 },
  eyeText: { color: c.accentText, fontWeight: '700', fontSize: 14 },
  error: { color: c.redText, backgroundColor: c.redTint, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, overflow: 'hidden', fontSize: 14, marginTop: 12, fontWeight: '600' },
  info: { color: c.greenText, backgroundColor: c.greenTint, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, overflow: 'hidden', fontSize: 14, marginTop: 12, fontWeight: '600', textAlign: 'center' },
  panel: { marginTop: 16 },
  panelText: { fontSize: 14, color: c.text, lineHeight: 20, textAlign: 'center' },
  panelGuard: { fontSize: 13, color: c.textMuted, lineHeight: 19, textAlign: 'center', marginTop: 8 },
  timer: { color: c.textMuted, fontSize: 14, fontWeight: '600', textAlign: 'center', marginTop: 12 },
  gap: { marginTop: 12 },
  brand: { alignItems: 'center', marginTop: 8, marginBottom: 8 },
  brandName: { fontSize: 30, fontFamily: 'BricolageGrotesque_700Bold', color: c.accentText, marginTop: 10 },
  brandTag: { fontSize: 14, color: c.textMuted, marginTop: 4 },
  linkRow: { alignItems: 'center', marginTop: 16, marginBottom: 24 },
  link: { color: c.accentText, fontWeight: '700', fontSize: 15 },
});
