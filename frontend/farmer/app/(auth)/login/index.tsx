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
import { colors } from '../../../src/theme/colors';
import { ErrorPopup } from '../../../src/components/common/ErrorPopup';
import { loginWithSupabase, Role, getWebSupabaseClient } from '../../../src/services/authService';
import { loginCustomer, sendCustomerVerificationLink } from '../../../src/services/customerAuthService';
import { signInWithGoogle as signInWithGoogleFarmer } from '../../../src/api/googleAuth';
import { signInWithGoogle as signInWithGoogleCustomer } from '../../../src/services/customer/authService';
import {
  getSession,
  getAuthCallbackUrl,
  isEmailNotConfirmedText,
  EMAIL_NOT_CONFIRMED_MESSAGE,
} from '../../../src/api/client';

/** Two-option segmented control: Farmer | Customer. Nothing pre-selected.
 *  The selected option uses the landing-page yellow (amber token). */
function RoleSelector({ role, onSelect }: { role: Role | null; onSelect: (r: Role) => void }) {
  const options: Role[] = ['farmer', 'customer'];
  return (
    <View style={styles.segment}>
      {options.map((o) => (
        <Pressable
          key={o}
          onPress={() => onSelect(o)}
          style={[styles.segmentBtn, role === o && styles.segmentActive]}
        >
          <Text style={[styles.segmentText, role === o && styles.segmentTextActive]}>
            {o === 'farmer' ? 'Farmer' : 'Customer'}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Login: role select -> email + password -> farmer home. */
export default function LoginScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ role?: string; verified?: string }>();
  const initialRole: Role | null =
    params.role === 'farmer' || params.role === 'customer' ? params.role : null;
  const verified = params.verified === '1';
  const [role, setRole] = useState<Role | null>(initialRole);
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
      setError('Select Farmer or Customer first.');
      return;
    }
    setError(null);
    setShowLinkPanel(false);
    setLoading(true);
    try {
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
    if (!role) {
      setError('Select Farmer or Customer first.');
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
      if (role === 'customer') {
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
      pathname: role === 'customer' ? '/(auth)/verify-customer-email' : '/(auth)/verify-email',
      params: { email: email.trim() },
    });
  };

  return (
    <Screen title="Login" subtitle="Welcome to ApnaDairy">
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View style={styles.brand}>
            <Logo size={100} />
            <Text style={styles.brandTag}>Pure milk, sold fairly</Text>
          </View>

          <Text style={styles.label}>Select your role</Text>
          <RoleSelector role={role} onSelect={(r) => { setRole(r); setError(null); }} />

          {verified ? (
            <Text style={styles.info}>Your email is verified. Please log in with your password.</Text>
          ) : null}

          <Text style={styles.label}>Email</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="you@email.com"
            placeholderTextColor={colors.sage}
            keyboardType="email-address"
            autoCapitalize="none"
          />

          <Text style={styles.label}>Password</Text>
          <View style={styles.passwordRow}>
            <TextInput
              style={styles.passwordInput}
              value={password}
              onChangeText={setPassword}
              placeholder="Enter your password"
              placeholderTextColor={colors.sage}
              secureTextEntry={!showPassword}
            />
            <Pressable onPress={() => setShowPassword((s) => !s)} style={styles.eye}>
              <Text style={styles.eyeText}>{showPassword ? 'Hide' : 'Show'}</Text>
            </Pressable>
          </View>

          <ErrorPopup visible={!!error} message={error} onClose={() => setError(null)} />

          {showLinkPanel ? (
            <Card style={styles.panel}>
              <Text style={styles.panelText}>
                We sent a verification link to {email.trim() || 'your email'}. Tap the link in your email — your account will be verified automatically.
              </Text>
              <Text style={styles.panelGuard}>
                This only confirms your email address. Buying still needs SuperAdmin approval.
              </Text>
              {linkTimer > 0 ? (
                <Text style={styles.timer}>Resend link ({linkTimer}s)</Text>
              ) : (
                <View style={styles.gap}>
                  <AppButton label="Resend link" variant="outline" onPress={handleResendLink} loading={linkSending} />
                </View>
              )}
              {linkSent ? (
                <Text style={styles.info}>Link sent. Open it from your email — no code needed.</Text>
              ) : null}
              <Pressable onPress={handleUseCodeInstead} style={styles.linkRow}>
                <Text style={styles.link}>Use a code instead</Text>
              </Pressable>
            </Card>
          ) : null}

          <View style={styles.gap}>
            <AppButton label="Login" onPress={handleLogin} loading={loading} />
          </View>
          <View style={styles.gap}>
            <AppButton label="Continue with Google" variant="outline" onPress={handleGoogle} loading={googleLoading} />
          </View>

          <Pressable
            onPress={() => router.push({ pathname: '/(auth)/forgot-password', params: role ? { role } : {} })}
            style={styles.linkRow}
          >
            <Text style={styles.link}>Forgot password?</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push({ pathname: '/(auth)/signup', params: role ? { role } : {} })}
            style={styles.linkRow}
          >
            <Text style={styles.link}>New account? Sign up</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  label: { fontSize: 15, fontWeight: '700', color: colors.ink, marginTop: 16, marginBottom: 8 },
  segment: { flexDirection: 'row', backgroundColor: colors.ivory, borderRadius: 999, padding: 4, borderWidth: 1, borderColor: colors.line },
  segmentBtn: { flex: 1, height: 48, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  segmentActive: { backgroundColor: colors.amber },
  segmentText: { fontSize: 16, fontWeight: '700', color: colors.sage },
  segmentTextActive: { color: colors.ink },
  input: {
    height: 52, backgroundColor: colors.ivory, borderRadius: 14, paddingHorizontal: 16,
    fontSize: 16, color: colors.ink, borderWidth: 1, borderColor: colors.line,
  },
  passwordRow: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: colors.ivory,
    borderRadius: 14, borderWidth: 1, borderColor: colors.line, paddingRight: 8,
  },
  passwordInput: { flex: 1, height: 52, paddingHorizontal: 16, fontSize: 16, color: colors.ink },
  eye: { paddingHorizontal: 8, paddingVertical: 12 },
  eyeText: { color: colors.forest, fontWeight: '700', fontSize: 14 },
  error: { color: colors.danger, fontSize: 14, marginTop: 12, fontWeight: '600' },
  info: { color: colors.forest, fontSize: 14, marginTop: 12, fontWeight: '600', textAlign: 'center' },
  panel: { marginTop: 16 },
  panelText: { fontSize: 14, color: colors.ink, lineHeight: 20, textAlign: 'center' },
  panelGuard: { fontSize: 13, color: colors.sage, lineHeight: 19, textAlign: 'center', marginTop: 8 },
  timer: { color: colors.sage, fontSize: 14, fontWeight: '600', textAlign: 'center', marginTop: 12 },
  gap: { marginTop: 12 },
  brand: { alignItems: 'center', marginTop: 8, marginBottom: 8 },
  brandName: { fontSize: 30, fontFamily: 'BricolageGrotesque_700Bold', color: colors.forest, marginTop: 10 },
  brandTag: { fontSize: 14, color: colors.sage, marginTop: 4 },
  linkRow: { alignItems: 'center', marginTop: 16, marginBottom: 24 },
  link: { color: colors.forest, fontWeight: '700', fontSize: 15 },
});
