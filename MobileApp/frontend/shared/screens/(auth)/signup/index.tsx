// REDESIGN v2 (2026-12-04): premium restyle — theme tokens via useTheme(),
// EN/UR strings via useLanguage(). Logic, routes, service calls unchanged.
// Signup screen for the ApnaDairy unified app (v2).
// Role-first when reached WITHOUT a role (e.g. from the login screen's
// signup link): the three role cards show and tapping one plays that
// role's splash screens, then returns here with the role pre-selected.
// When a role IS pre-selected (arrived from the welcome/category flow
// with ?role=), the role step is SKIPPED entirely — no cards, straight
// to that role's signup form. The hint card still names the role.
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
import { Screen } from '@shared/components/common/Screen';
import { AppButton } from '@shared/components/common/AppButton';
import { Card } from '@shared/components/common/Card';
import { Logo } from '@shared/components/common/Logo';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { signupWithSupabase, Role } from '@shared/services/authService';
import { signupCustomer } from '@customer/services/customerAuthService';
import { signupRider } from '@rider/services/riderService';
import { signInWithGoogle as signInWithGoogleFarmer, tryExistingFarmerSession } from '@shared/api/googleAuth';
import { signInWithGoogle as signInWithGoogleCustomer } from '@customer/services/authService';
import { getSession, isEmailNotConfirmedText } from '@shared/api/client';
import { isWelcomeSeen, markWelcomeSeen } from '@shared/utils/welcomeSeen';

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
  rider: { en: 'Rider', ur: 'رائیڈر' },
  farmerHint: { en: 'Farmer: sell your milk to area managers at fair prices.', ur: 'کسان: اپنا دودھ ایریا مینیجرز کو منصفانہ قیمت پر بیچیں۔' },
  customerHint: { en: 'Customer: buy pure milk from verified area managers.', ur: 'گاہک: تصدیق شدہ ایریا مینیجرز سے خالص دودھ خریدیں۔' },
  riderHint: { en: 'Rider: deliver orders for area managers and earn on every ride. Bike papers, CNIC and a selfie are needed for verification.', ur: 'رائیڈر: ایریا مینیجرز کے آرڈر پہنچائیں اور ہر رائیڈ پر کمائیں۔ تصدیق کے لیے بائیک کے کاغذات، شناختی کارڈ اور سیلفی درکار ہیں۔' },
  farmerDesc: { en: 'Sell your milk to area managers', ur: 'اپنا دودھ ایریا مینیجرز کو بیچیں' },
  customerDesc: { en: 'Buy pure milk', ur: 'خالص دودھ خریدیں' },
  riderDesc: { en: 'Deliver orders and earn per ride', ur: 'آرڈر پہنچائیں اور فی رائیڈ کمائیں' },
  brandTag: { en: 'Pure milk, sold fairly', ur: 'خالص دودھ، منصفانہ قیمت' },
};


/** Three simple role cards: Farmer / Customer / Rider. No slider, no
 *  segmented control (REDESIGN v4). Tapping a card plays that role's
 *  splash screens (via /welcome), then returns here with the role
 *  pre-selected. Tapping the already-selected card does nothing — the
 *  splash does not replay. */
function RoleCard({
  title, desc, selected, onPress, tint, hue, titleColor,
}: {
  title: string; desc: string; selected: boolean; onPress: () => void;
  tint: string; hue: string; titleColor: string;
}) {
  const { colors: c } = useTheme();
  const S = makeStyles(c);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={[S.card, { backgroundColor: tint }, selected && { borderColor: hue }]}
    >
      <Text style={[S.cardTitle, { color: titleColor }]}>{title}</Text>
      <Text style={S.cardDesc}>{desc}</Text>
    </Pressable>
  );
}

/** Role as picked on the cards, including Rider. The form's `role` state
 *  stays farmer/customer only (authService Role) — rider account creation
 *  goes through signupRider (B2C /auth/signup role='rider'), then the
 *  email-verify screen (role='rider'), then rider onboarding. */
type PickedRole = 'farmer' | 'customer' | 'rider';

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
  const [pickedRole, setPickedRole] = useState<PickedRole | null>(
    params.role === 'rider' ? 'rider' : initialRole,
  );
  /** Arrived with a role already chosen (welcome/category flow): the
   *  role step is skipped — the cards below are hidden. Picking a card
   *  on this screen (story already seen) keeps the cards visible so the
   *  role can still be changed. */
  const [preselected] = useState(pickedRole !== null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [terms, setTerms] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Pick a role card: play that role's splash screens, then come back
   *  here with the role pre-selected. The splash route returns with
   *  ?role= so this screen re-mounts with pickedRole set. */
  const handleRolePick = async (r: PickedRole) => {
    if (r === pickedRole) return; // already selected — do not replay the splash
    setPickedRole(r);
    setError(null);
    if (r !== 'rider') setRole(r);
    // Story screens show ONE TIME only: once seen, stay on this form
    // with the role selected — never bounce back through /welcome.
    if (await isWelcomeSeen().catch(() => false)) return;
    router.replace({ pathname: '/welcome', params: { role: r, next: 'signup' } });
  };

  /** Validate all fields, create the account for the chosen role. */
  const handleSignup = async () => {
    if (!role && pickedRole !== 'rider') {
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
      if (pickedRole === 'rider') {
        // Rider signup via the B2C backend (role='rider'); the account is
        // UNCONFIRMED until the email is verified, so route to the
        // verify-email screen (role='rider') instead of signing in.
        await signupRider(name.trim(), email.trim(), password);
        await markWelcomeSeen();
        router.replace({
          pathname: '/(auth)/verify-customer-email',
          params: { email: email.trim(), role: 'rider' },
        });
        return;
      }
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
        await markWelcomeSeen();
        router.replace({
          pathname: '/(auth)/verify-customer-email',
          params: { email: email.trim() },
        });
        return;
      }
      // Real farmer signup: the backend creates the Supabase Auth user AND
      // the farmer profile row, then signs in directly. Next: onboarding.
      // (Unreachable in practice — a null role is rejected above — but TS
      // cannot correlate the role/pickedRole guards, so guard explicitly.)
      if (!role) {
        setError('Please select Farmer or Customer first.');
        setLoading(false);
        return;
      }
      await signupWithSupabase(name.trim(), email.trim(), digits, password, role);
      await markWelcomeSeen();
      router.replace('/onboarding/personal');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Signup failed. Please try again.';
      if (role === 'farmer' && isEmailNotConfirmedText(msg)) {
        // Farmer account created but email unconfirmed: the staged farmer
        // backend creates the user UNCONFIRMED, so the sign-in after
        // signup fails here. Route to the farmer verify screen (link or
        // code) instead of showing a signup failure.
        await markWelcomeSeen();
        router.replace({ pathname: '/(auth)/verify-email', params: { email: email.trim() } });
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
    setError(null);
    setGoogleLoading(true);
    try {
      // Farmer pick runs the farmer (web project) lane; customer, rider
      // and no-pick-yet run the mobile lane. A brand-new Google user
      // then picks Customer / Farmer / Rider on Continue-as.
      if (role === 'farmer') {
        await signInWithGoogleFarmer();
      } else {
        await signInWithGoogleCustomer();
      }
      await markWelcomeSeen();
      const sess = await getSession();
      // A saved session means a profile already exists — its role is
      // immutable, so route directly to THAT role's home even when a
      // different card was picked here.
      if (sess?.role === 'customer') {
        router.replace('/(customer)/home');
      } else if (sess?.role === 'rider') {
        router.replace('/(rider)/home');
      } else if (sess?.role === 'farmer') {
        router.replace('/(tabs)/home');
      } else if (await tryExistingFarmerSession()) {
        router.replace('/(tabs)/home');
      } else {
        router.replace('/(auth)/continue-as');
      }
    } catch (e) {
      // Simple popup only — never raw provider/backend error text.
      const msg = e instanceof Error ? e.message : '';
      setError(/cancel/i.test(msg) ? 'Google sign-in was cancelled.' : 'Google sign-in could not finish. Please try again.');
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

          {!preselected ? (
            <>
              <Text style={S.label}>{t(STR.whoAreYou)}</Text>
              <View style={S.list}>
                <RoleCard
                  tint={c.card} hue={c.primary} titleColor={c.text}
                  title={t(STR.farmer)}
                  desc={t(STR.farmerDesc)}
                  selected={pickedRole === 'farmer'}
                  onPress={() => handleRolePick('farmer')}
                />
                <RoleCard
                  tint={c.card} hue={c.secondary} titleColor={c.text}
                  title={t(STR.customer)}
                  desc={t(STR.customerDesc)}
                  selected={pickedRole === 'customer'}
                  onPress={() => handleRolePick('customer')}
                />
                <RoleCard
                  tint={c.card} hue={c.secondary} titleColor={c.text}
                  title={t(STR.rider)}
                  desc={t(STR.riderDesc)}
                  selected={pickedRole === 'rider'}
                  onPress={() => handleRolePick('rider')}
                />
              </View>
            </>
          ) : null}

          {pickedRole ? (
            <Card style={S.hint}>
              <Text style={S.hintText}>
                {pickedRole === 'farmer'
                  ? t(STR.farmerHint)
                  : pickedRole === 'customer'
                    ? t(STR.customerHint)
                    : t(STR.riderHint)}
              </Text>
            </Card>
          ) : null}

          <Text style={S.label}>{t(STR.fullName)}</Text>
          <TextInput style={S.input} value={name} onChangeText={setName} placeholder="Muhammad Ramzan" placeholderTextColor={c.textMuted} autoComplete="name" textContentType="name" />

          <Text style={S.label}>{t(STR.email)}</Text>
          <TextInput
            style={S.input} value={email} onChangeText={setEmail} placeholder="you@email.com"
            placeholderTextColor={c.textMuted} keyboardType="email-address" autoCapitalize="none"
            autoComplete="email" textContentType="emailAddress"
          />

          <Text style={S.label}>{t(STR.mobile)}</Text>
          <TextInput
            style={S.input} value={phone} onChangeText={setPhone} placeholder="03xx-xxxxxxx"
            placeholderTextColor={c.textMuted} keyboardType="phone-pad" maxLength={12}
            autoComplete="tel" textContentType="telephoneNumber"
          />

          <Text style={S.label}>{t(STR.password)}</Text>
          <TextInput
            style={S.input} value={password} onChangeText={setPassword} placeholder={t(STR.password)}
            placeholderTextColor={c.textMuted} secureTextEntry
            autoComplete="new-password" textContentType="newPassword"
          />

          <Text style={S.label}>{t(STR.confirmPw)}</Text>
          <TextInput
            style={S.input} value={confirm} onChangeText={setConfirm} placeholder={t(STR.confirmPw)}
            placeholderTextColor={c.textMuted} secureTextEntry
            autoComplete="new-password" textContentType="newPassword"
          />

          <Pressable onPress={() => setTerms((t) => !t)} style={S.termsRow}>
            <View style={[S.checkbox, terms && S.checkboxOn]}>
              {terms ? <Text style={S.check}>✓</Text> : null}
            </View>
            <Text style={S.termsText}>{t(STR.terms)}</Text>
          </Pressable>

          <ErrorPopup visible={!!error} message={error} onClose={() => setError(null)} />

          <View style={S.gap}>
            <AppButton label={t(STR.createAccount)} variant="order" onPress={handleSignup} loading={loading} />
          </View>
          <View style={S.gap}>
            <AppButton label={t(STR.google)} variant="google" onPress={handleGoogle} loading={googleLoading} />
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
  list: { marginTop: 8 },
  card: {
    minHeight: 84, backgroundColor: c.card, borderRadius: 20, padding: 16,
    marginTop: 12, borderWidth: 2, borderColor: c.line,
    justifyContent: 'center',
  },
  cardTitle: { fontSize: 20, fontWeight: '700', color: c.text },
  cardDesc: { fontSize: 15, color: c.textMuted, marginTop: 4 },
  hint: { marginTop: 12, borderLeftWidth: 4, borderLeftColor: c.secondary, backgroundColor: c.accentTint },
  hintText: { fontSize: 14, color: c.text, lineHeight: 20 },
  input: {
    height: 56, backgroundColor: c.input, borderRadius: 20, paddingHorizontal: 16,
    fontSize: 16, color: c.text, borderWidth: 1, borderColor: c.line,
  },
  termsRow: { flexDirection: 'row', alignItems: 'center', marginTop: 16 },
  checkbox: {
    width: 26, height: 26, borderRadius: 12, borderWidth: 2, borderColor: c.secondary,
    alignItems: 'center', justifyContent: 'center', marginRight: 10,
  },
  checkboxOn: { backgroundColor: c.primary },
  check: { color: c.white, fontWeight: '700' },
  termsText: { fontSize: 14, color: c.text, flex: 1 },
  error: { color: c.redText, backgroundColor: c.redTint, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, overflow: 'hidden', fontSize: 14, marginTop: 12, fontWeight: '600' },
  gap: { marginTop: 12 },
  brand: { alignItems: 'center', marginTop: 8, marginBottom: 8 },
  brandName: { fontSize: 30, fontFamily: 'BricolageGrotesque_700Bold', color: c.accentText, marginTop: 10 },
  brandTag: { fontSize: 14, color: c.textMuted, marginTop: 4 },
  linkRow: { alignItems: 'center', marginTop: 16, marginBottom: 24 },
  link: { color: c.accentText, fontWeight: '700', fontSize: 15 },
});
