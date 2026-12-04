// REDESIGN v2 (2026-12-04): premium restyle — theme tokens via useTheme(),
// EN/UR strings via useLanguage(). Logic, routes, service calls unchanged.
// Login screen for the ApnaDairy unified app (v2).
// Role MUST be picked first via the segmented control — it is saved with the
// session (saveSession) and can never be changed afterwards.
// Farmer lane is wired to the real web-Supabase auth service.
// Customer lane is wired to the real customer (B2C) backend API.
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
import { Screen } from '../../../src/components/common/Screen';
import { AppButton } from '../../../src/components/common/AppButton';
import { Card } from '../../../src/components/common/Card';
import { Logo } from '../../../src/components/common/Logo';
import { useTheme } from '../../../src/theme/ThemeContext';
import { useLanguage } from '../../../src/i18n/LanguageContext';
import { ErrorPopup } from '../../../src/components/common/ErrorPopup';
import { loginWithSupabase, Role, getWebSupabaseClient } from '../../../src/services/authService';
import { loginCustomer, sendCustomerVerificationLink } from '../../../src/services/customerAuthService';
import { loginRider } from '../../../src/services/riderService';
import { signInWithGoogle as signInWithGoogleFarmer } from '../../../src/api/googleAuth';
import { signInWithGoogle as signInWithGoogleCustomer } from '../../../src/services/customer/authService';
import {
  getSession,
  getAuthCallbackUrl,
  isEmailNotConfirmedText,
  EMAIL_NOT_CONFIRMED_MESSAGE,
} from '../../../src/api/client';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  login: { en: 'Login', ur: 'لاگ ان' },
  subtitle: { en: 'Welcome to ApnaDairy', ur: 'اپنا ڈیری میں خوش آمدید' },
  selectRole: { en: 'Select your role', ur: 'اپنا کردار منتخب کریں' },
  farmer: { en: 'Farmer', ur: 'کسان' },
  customer: { en: 'Customer', ur: 'گاہک' },
  rider: { en: 'Rider', ur: 'رائیڈر' },
  riderGoogle: { en: 'Rider accounts use email login. Please log in with your email and password.', ur: 'رائیڈر اکاؤنٹ ای میل سے لاگ ان ہوتا ہے۔ براہ کرم ای میل اور پاس ورڈ سے لاگ ان کریں۔' },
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

/** Three-option segmented control: Farmer | Customer | Rider (v4).
 *  Nothing pre-selected. The selected option uses the landing-page
 *  yellow (amber token). LoginRole is local: the shared authService Role
 *  type stays farmer/customer-only (farmer signup must never see 'rider'). */
export type LoginRole = Role | 'rider';
function RoleSelector({ role, onSelect }: { role: LoginRole | null; onSelect: (r: LoginRole) => void }) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const options: LoginRole[] = ['farmer', 'customer', 'rider'];
  return (
    <View style={S.segment}>
      {options.map((o) => (
        <Pressable
          key={o}
          onPress={() => onSelect(o)}
          style={[S.segmentBtn, role === o && S.segmentActive]}
        >
          <Text style={[S.segmentText, role === o && S.segmentTextActive]}>
            {o === 'farmer' ? t(STR.farmer) : o === 'customer' ? t(STR.customer) : t(STR.rider)}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Login: role select -> email + password -> farmer home. */
export default function LoginScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const router = useRouter();
  const params = useLocalSearchParams<{ role?: string; verified?: string }>();
  const initialRole: LoginRole | null =
    params.role === 'farmer' || params.role === 'customer' || params.role === 'rider' ? params.role : null;
  const verified = params.verified === '1';
  const [role, setRole] = useState<LoginRole | null>(initialRole);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showLinkPanel, setShowLinkPanel] = useState(false);
  const [linkSending, setLinkSending] = useState(false);
  const [linkSent, setLinkSent] = useState(false);
  const [linkTimer, setLinkTimer] = useState(0);

  /** Countdown for the resend-link button (60s cooldown). */
  useEffect(() => {
    if (linkTimer <= 0) return;
    const id = setInterval(() => setLinkTimer((t) => t - 1), 1000);
    return () => clearInterval(id);
  }, [linkTimer]);

  /** Validate, call the real auth service for the chosen role, route home. */
  const handleLogin = async () => {
    if (!role) {
      setError('Select Farmer, Customer or Rider first.');
      return;
    }
    setError(null);
    setShowLinkPanel(false);
    setLoading(true);
    try {
      if (role === 'rider') {
        // Rider login via the B2C backend API (email+password only).
        await loginRider(email.trim(), password);
        router.replace('/(rider)/home');
        return;
      }
      if (role === 'customer') {
        // Real customer login via the B2C backend API.
        await loginCustomer(email.trim(), password);
        router.replace('/(customer)/home');
        return;
      }
      // Real Supabase Auth on the web project: the backend validates the JWT
      // and confirms a linked farmer profile (failure -> session cleared).
      await loginWithSupabase(email.trim(), password, role);
      router.replace('/(tabs)/home');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Login failed. Please try again.';
      if (isEmailNotConfirmedText(msg)) {
        // Account exists but the email is not verified yet — offer the
        // verification link instead of a generic login failure. The link
        // verifies email ownership ONLY; buying still needs SuperAdmin
        // approval (see the panel below).
        setError(EMAIL_NOT_CONFIRMED_MESSAGE);
        setShowLinkPanel(true);
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  /** Role-based Google sign-in (Supabase PKCE, void contract). The customer
   *  lane MUST NOT use the farmer flow: it runs on the web project, whose
   *  JWT the customer backend cannot validate. Existing profile -> the app
   *  session is saved, route home; new Google user -> no app session saved,
   *  route to Continue-as to create the profile row. */
  const handleGoogle = async () => {
    if (role === 'rider') {
      setError(t(STR.riderGoogle));
      return;
    }
    if (!role) {
      setError('Select Farmer, Customer or Rider first.');
      return;
    }
    setError(null);
    setGoogleLoading(true);
    try {
      if (role === 'customer') {
        await signInWithGoogleCustomer();
      } else {
        await signInWithGoogleFarmer();
      }
      const sess = await getSession();
      if (sess) {
        router.replace(role === 'customer' ? '/(customer)/home' : '/(tabs)/home');
      } else {
        router.push('/(auth)/continue-as');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Google sign-in failed.');
    } finally {
      setGoogleLoading(false);
    }
  };

  /** Re-send the verification LINK for the entered email (60s cooldown).
   *  Customer: the B2C backend resend (link or code, per email template).
   *  Farmer: Supabase resend on the web project. The link verifies email
   *  ownership ONLY — it never grants SuperAdmin approval. */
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
      if (role === 'customer' || role === 'rider') {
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

  /** Fall back to the 6-digit code screen for the same role and email. */
  const handleUseCodeInstead = () => {
    router.push({
      pathname: role === 'farmer' ? '/(auth)/verify-email' : '/(auth)/verify-customer-email',
      params: role === 'rider' ? { email: email.trim(), role: 'rider' } : { email: email.trim() },
    });
  };

  return (
    <Screen title={t(STR.login)} subtitle={t(STR.subtitle)}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={S.flex}>
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View style={S.brand}>
            <Logo size={100} />
            <Text style={S.brandTag}>{t(STR.brandTag)}</Text>
          </View>

          <Text style={S.label}>{t(STR.selectRole)}</Text>
          <RoleSelector role={role} onSelect={(r) => { setRole(r); setError(null); }} />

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
          />

          <Text style={S.label}>{t(STR.password)}</Text>
          <View style={S.passwordRow}>
            <TextInput
              style={S.passwordInput}
              value={password}
              onChangeText={setPassword}
              placeholder="Enter your password"
              placeholderTextColor={c.textMuted}
              secureTextEntry={!showPassword}
            />
            <Pressable onPress={() => setShowPassword((s) => !s)} style={S.eye}>
              <Text style={S.eyeText}>{showPassword ? 'Hide' : 'Show'}</Text>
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
            <AppButton label={t(STR.login)} onPress={handleLogin} loading={loading} />
          </View>
          <View style={S.gap}>
            <AppButton label={t(STR.google)} variant="outline" onPress={handleGoogle} loading={googleLoading} />
          </View>

          <Pressable
            onPress={() => router.push({ pathname: '/(auth)/forgot-password', params: role === 'farmer' || role === 'customer' ? { role } : {} })}
            style={S.linkRow}
          >
            <Text style={S.link}>{t(STR.forgot)}</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push({ pathname: '/(auth)/signup', params: role ? { role } : {} })}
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
  segment: { flexDirection: 'row', backgroundColor: c.surface, borderRadius: 999, padding: 4, borderWidth: 1, borderColor: c.line },
  segmentBtn: { flex: 1, height: 48, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  segmentActive: { backgroundColor: c.crimson },
  segmentText: { fontSize: 16, fontWeight: '700', color: c.textMuted },
  segmentTextActive: { color: c.surface },
  input: {
    height: 56, backgroundColor: c.surface, borderRadius: 20, paddingHorizontal: 16,
    fontSize: 16, color: c.text, borderWidth: 1, borderColor: c.line,
  },
  passwordRow: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: c.surface,
    borderRadius: 20, borderWidth: 1, borderColor: c.line, paddingRight: 8,
  },
  passwordInput: { flex: 1, height: 56, paddingHorizontal: 16, fontSize: 16, color: c.text },
  eye: { paddingHorizontal: 8, paddingVertical: 12 },
  eyeText: { color: c.primary, fontWeight: '700', fontSize: 14 },
  error: { color: c.danger, fontSize: 14, marginTop: 12, fontWeight: '600' },
  info: { color: c.primary, fontSize: 14, marginTop: 12, fontWeight: '600', textAlign: 'center' },
  panel: { marginTop: 16 },
  panelText: { fontSize: 14, color: c.text, lineHeight: 20, textAlign: 'center' },
  panelGuard: { fontSize: 13, color: c.textMuted, lineHeight: 19, textAlign: 'center', marginTop: 8 },
  timer: { color: c.textMuted, fontSize: 14, fontWeight: '600', textAlign: 'center', marginTop: 12 },
  gap: { marginTop: 12 },
  brand: { alignItems: 'center', marginTop: 8, marginBottom: 8 },
  brandName: { fontSize: 30, fontFamily: 'BricolageGrotesque_700Bold', color: c.primary, marginTop: 10 },
  brandTag: { fontSize: 14, color: c.textMuted, marginTop: 4 },
  linkRow: { alignItems: 'center', marginTop: 16, marginBottom: 24 },
  link: { color: c.primary, fontWeight: '700', fontSize: 15 },
});
