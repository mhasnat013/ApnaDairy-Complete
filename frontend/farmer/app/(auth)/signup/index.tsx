// REDESIGN v2 (2026-12-04): premium restyle — theme tokens via useTheme(),
// EN/UR strings via useLanguage(). Logic, routes, service calls unchanged.
// Signup screen for the ApnaDairy unified app (v2).
// Same role-first pattern as login. Role hint card changes with selection.
// Farmer success -> onboarding (detail entry), or the verify screen when
// the email is unconfirmed. Google -> Continue-as.
// Customer success -> email OTP verification, then customer home.
import React, { useState } from 'react';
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
import { signupWithSupabase, Role } from '../../../src/services/authService';
import { signupCustomer } from '../../../src/services/customerAuthService';
import { signInWithGoogle as signInWithGoogleFarmer } from '../../../src/api/googleAuth';
import { signInWithGoogle as signInWithGoogleCustomer } from '../../../src/services/customer/authService';
import { getSession, isEmailNotConfirmedText } from '../../../src/api/client';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  signup: { en: 'Signup', ur: 'سائن اپ' },
  subtitle: { en: 'Create a new account', ur: 'نیا اکاؤنٹ بنائیں' },
  whoAreYou: { en: 'Who are you?', ur: 'آپ کون ہیں؟' },
  fullName: { en: 'Full name', ur: 'پورا نام' },
  email: { en: 'Email', ur: 'ای میل' },
  mobile: { en: 'Mobile number', ur: 'موبائل نمبر' },
  password: { en: 'Password (min 8 characters)', ur: 'پاس ورڈ (کم از کم 8 حروف)' },
  confirmPw: { en: 'Confirm password', ur: 'پاس ورڈ کی تصدیق کریں' },
  terms: { en: 'I agree to the terms and conditions.', ur: 'میں شرائط و ضوابط سے متفق ہوں۔' },
  createAccount: { en: 'Create account', ur: 'اکاؤنٹ بنائیں' },
  google: { en: 'Continue with Google', ur: 'گوگل سے جاری رکھیں' },
  haveAccount: { en: 'Already have an account? Log in', ur: 'پہلے سے اکاؤنٹ ہے؟ لاگ ان کریں' },
  farmer: { en: 'Farmer', ur: 'کسان' },
  customer: { en: 'Customer', ur: 'گاہک' },
  farmerHint: { en: 'Farmer: sell your milk to area managers at fair prices.', ur: 'کسان: اپنا دودھ ایریا مینیجرز کو منصفانہ قیمت پر بیچیں۔' },
  customerHint: { en: 'Customer: buy pure milk from verified area managers.', ur: 'گاہک: تصدیق شدہ ایریا مینیجرز سے خالص دودھ خریدیں۔' },
  brandTag: { en: 'Pure milk, sold fairly', ur: 'خالص دودھ، منصفانہ قیمت' },
};


/** Two-option segmented control: Farmer | Customer. Nothing pre-selected.
 *  The selected option uses the landing-page yellow (amber token). */
function RoleSelector({ role, onSelect }: { role: Role | null; onSelect: (r: Role) => void }) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const options: Role[] = ['farmer', 'customer'];
  return (
    <View style={S.segment}>
      {options.map((o) => (
        <Pressable
          key={o}
          onPress={() => onSelect(o)}
          style={[S.segmentBtn, role === o && S.segmentActive]}
        >
          <Text style={[S.segmentText, role === o && S.segmentTextActive]}>
            {o === 'farmer' ? t(STR.farmer) : t(STR.customer)}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Keep only digits for Pakistani mobile validation. */
function digitsOnly(v: string): string {
  return v.replace(/\D/g, '');
}

/** Signup: role -> details -> onboarding. Google -> Continue-as. */
export default function SignupScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const router = useRouter();
  const params = useLocalSearchParams<{ role?: string }>();
  const initialRole: Role | null =
    params.role === 'farmer' || params.role === 'customer' ? params.role : null;

  const [role, setRole] = useState<Role | null>(initialRole);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [terms, setTerms] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Validate all fields, create the account for the chosen role. */
  const handleSignup = async () => {
    if (!role) {
      setError('Please select Farmer or Customer first.');
      return;
    }
    if (!name.trim()) {
      setError('Please enter your name.');
      return;
    }
    if (!email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    const digits = digitsOnly(phone);
    if (!/^03\d{9}$/.test(digits)) {
      setError('Please enter a valid Pakistani mobile number (03xx-xxxxxxx).');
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
    if (!terms) {
      setError('Please accept the terms and conditions to continue.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      if (role === 'customer') {
        // Real customer signup via the B2C backend. The backend sends a
        // 6-digit email OTP; verify it on the next screen.
        const nameParts = name.trim().split(/\s+/);
        await signupCustomer({
          firstName: nameParts[0] || '',
          lastName: nameParts.slice(1).join(' ') || '',
          email: email.trim(),
          phone: digits,
          password,
        });
        router.push({
          pathname: '/(auth)/verify-customer-email',
          params: { email: email.trim() },
        });
        return;
      }
      // Real farmer signup: the backend creates the Supabase Auth user AND
      // the farmer profile row, then signs in directly. Next: onboarding.
      await signupWithSupabase(name.trim(), email.trim(), digits, password, role);
      router.push('/onboarding/personal');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Signup failed. Please try again.';
      if (role === 'farmer' && isEmailNotConfirmedText(msg)) {
        // Farmer account created but email unconfirmed: the staged farmer
        // backend creates the user UNCONFIRMED, so the sign-in after
        // signup fails here. Route to the farmer verify screen (link or
        // code) instead of showing a signup failure.
        router.push({ pathname: '/(auth)/verify-email', params: { email: email.trim() } });
        return;
      }
      setError(msg);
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
    if (!role) {
      setError('Please select Farmer or Customer first.');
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
      setError(e instanceof Error ? e.message : 'Google signup failed.');
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <Screen title={t(STR.signup)} subtitle={t(STR.subtitle)}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={S.flex}>
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View style={S.brand}>
            <Logo size={96} />
            <Text style={S.brandName}>ApnaDairy</Text>
            <Text style={S.brandTag}>{t(STR.brandTag)}</Text>
          </View>

          <Text style={S.label}>{t(STR.whoAreYou)}</Text>
          <RoleSelector role={role} onSelect={(r) => { setRole(r); setError(null); }} />

          {role ? (
            <Card style={S.hint}>
              <Text style={S.hintText}>
                {role === 'farmer' ? t(STR.farmerHint) : t(STR.customerHint)}
              </Text>
            </Card>
          ) : null}

          <Text style={S.label}>{t(STR.fullName)}</Text>
          <TextInput style={S.input} value={name} onChangeText={setName} placeholder="Muhammad Ramzan" placeholderTextColor={c.textMuted} />

          <Text style={S.label}>{t(STR.email)}</Text>
          <TextInput
            style={S.input} value={email} onChangeText={setEmail} placeholder="you@email.com"
            placeholderTextColor={c.textMuted} keyboardType="email-address" autoCapitalize="none"
          />

          <Text style={S.label}>{t(STR.mobile)}</Text>
          <TextInput
            style={S.input} value={phone} onChangeText={setPhone} placeholder="03xx-xxxxxxx"
            placeholderTextColor={c.textMuted} keyboardType="phone-pad" maxLength={12}
          />

          <Text style={S.label}>{t(STR.password)}</Text>
          <TextInput
            style={S.input} value={password} onChangeText={setPassword} placeholder="Password"
            placeholderTextColor={c.textMuted} secureTextEntry
          />

          <Text style={S.label}>{t(STR.confirmPw)}</Text>
          <TextInput
            style={S.input} value={confirm} onChangeText={setConfirm} placeholder={t(STR.confirmPw)}
            placeholderTextColor={c.textMuted} secureTextEntry
          />

          <Pressable onPress={() => setTerms((t) => !t)} style={S.termsRow}>
            <View style={[S.checkbox, terms && S.checkboxOn]}>
              {terms ? <Text style={S.check}>✓</Text> : null}
            </View>
            <Text style={S.termsText}>{t(STR.terms)}</Text>
          </Pressable>

          <ErrorPopup visible={!!error} message={error} onClose={() => setError(null)} />

          <View style={S.gap}>
            <AppButton label={t(STR.createAccount)} onPress={handleSignup} loading={loading} />
          </View>
          <View style={S.gap}>
            <AppButton label={t(STR.google)} variant="outline" onPress={handleGoogle} loading={googleLoading} />
          </View>

          <Pressable onPress={() => router.push('/(auth)/login')} style={S.linkRow}>
            <Text style={S.link}>{t(STR.haveAccount)}</Text>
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
  hint: { marginTop: 12, borderLeftWidth: 4, borderLeftColor: c.accent },
  hintText: { fontSize: 14, color: c.text, lineHeight: 20 },
  input: {
    height: 56, backgroundColor: c.surface, borderRadius: 20, paddingHorizontal: 16,
    fontSize: 16, color: c.text, borderWidth: 1, borderColor: c.line,
  },
  termsRow: { flexDirection: 'row', alignItems: 'center', marginTop: 16 },
  checkbox: {
    width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: c.primary,
    alignItems: 'center', justifyContent: 'center', marginRight: 10,
  },
  checkboxOn: { backgroundColor: c.primary },
  check: { color: c.surface, fontWeight: '700' },
  termsText: { fontSize: 14, color: c.text, flex: 1 },
  error: { color: c.danger, fontSize: 14, marginTop: 12, fontWeight: '600' },
  gap: { marginTop: 12 },
  brand: { alignItems: 'center', marginTop: 8, marginBottom: 8 },
  brandName: { fontSize: 30, fontFamily: 'BricolageGrotesque_700Bold', color: c.primary, marginTop: 10 },
  brandTag: { fontSize: 14, color: c.textMuted, marginTop: 4 },
  linkRow: { alignItems: 'center', marginTop: 16, marginBottom: 24 },
  link: { color: c.primary, fontWeight: '700', fontSize: 15 },
});
