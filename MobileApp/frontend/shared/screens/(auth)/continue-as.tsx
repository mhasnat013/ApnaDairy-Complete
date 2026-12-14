// REDESIGN v2 (2026-12-04): premium restyle — theme tokens via useTheme(),
// EN/UR strings via useLanguage(). Logic, routes, service calls unchanged.
// Continue-as screen: shown ONCE after a real Google sign-in when the Google
// user has NO role yet (no farmer profile row and no customer profile row).
// The user picks Farmer or Customer; the role is IMMUTABLE once saved.
// Back signs the Google session out and returns to login WITHOUT saving.
// Farmer links via the farmer backend; Customer links via the customer (B2C)
// backend — both are real API calls, no mock data.
// Session discovery tries BOTH Supabase projects (web first, then mobile):
// a customer Google session lives on the mobile project, a farmer one on
// the web project — reading only the web client broke customer Google users.
import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen } from '@shared/components/common/Screen';
import { AppButton } from '@shared/components/common/AppButton';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { clearSession, saveSession, getSupabaseClient } from '@shared/api/client';
import { linkGoogleProfile, signInWithGoogle as signInWithGoogleFarmer } from '@shared/api/googleAuth';
import { linkCustomerGoogleProfile } from '@customer/services/customerAuthService';
import { Role, getWebSupabaseClient } from '@shared/services/authService';
import type { Session, User } from '@supabase/supabase-js';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  title: { en: 'Continue as?', ur: 'کس طور پر جاری رکھیں؟' },
  subtitle: { en: 'What is your role in ApnaDairy?', ur: 'اپنا ڈیری میں آپ کا کردار کیا ہے؟' },
  yourName: { en: 'Your name', ur: 'آپ کا نام' },
  phone: { en: 'Phone number (optional)', ur: 'فون نمبر (اختیاری)' },
  continue: { en: 'Continue', ur: 'جاری رکھیں' },
  goBack: { en: 'Go back', ur: 'واپس جائیں' },
  note: { en: 'This selection is permanent. If you need the other role, create a separate account.', ur: 'یہ انتخاب مستقل ہے۔ اگر آپ کو دوسرا کردار چاہیے تو الگ اکاؤنٹ بنائیں۔' },
  farmer: { en: 'Farmer', ur: 'کسان' },
  customer: { en: 'Customer', ur: 'گاہک' },
  farmerDesc: { en: 'Sell your milk to area managers', ur: 'اپنا دودھ ایریا مینیجرز کو بیچیں' },
  customerDesc: { en: 'Buy pure milk', ur: 'خالص دودھ خریدیں' },
};


/** One big selectable role card, tinted by role (Farmer green,
 *  Customer blue); the selected card gets the matching hue border. */
function RoleCard({
  role, title, desc, selected, onPress,
}: {
  role: Role; title: string; desc: string; selected: boolean; onPress: (r: Role) => void;
}) {
  const { colors: c } = useTheme();
  const S = makeStyles(c);
  // Farmer = green, Customer = blue (Google-theme role tints).
  const tint = c.card;
  const hue = role === 'farmer' ? c.primary : c.secondary;
  const titleColor = c.text;
  return (
    <Pressable
      onPress={() => onPress(role)}
      style={[S.card, { backgroundColor: tint }, selected && { borderColor: hue }]}
    >
      <Text style={[S.cardTitle, { color: titleColor }]}>{title}</Text>
      <Text style={S.cardDesc}>{desc}</Text>
    </Pressable>
  );
}

/** Which Supabase project holds the Google session: 'web' = farmer lane,
 *  'mobile' = customer lane. */
type SessionLane = 'web' | 'mobile';

/** The Supabase client for a lane. */
function clientForLane(lane: SessionLane) {
  return lane === 'web' ? getWebSupabaseClient() : getSupabaseClient();
}

/** Find the Google session on EITHER Supabase project (web first, then
 *  mobile). A session issued by one project is invisible to the other, so
 *  trying both is safe. Returns null when no Google session exists. */
async function findGoogleSession(): Promise<{
  lane: SessionLane;
  user: User;
  session: Session;
} | null> {
  for (const lane of ['web', 'mobile'] as SessionLane[]) {
    const client = clientForLane(lane);
    const { data } = await client.auth.getUser();
    const user = data?.user;
    if (!user) continue;
    const { data: sessData } = await client.auth.getSession();
    const session = sessData.session;
    if (!session) continue;
    return { lane, user, session };
  }
  return null;
}

/** Post-Google role picker (real flow — no mock tokens). */
export default function ContinueAsScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const router = useRouter();
  const [selected, setSelected] = useState<Role | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState<string | null>(null);
  const [sessionLane, setSessionLane] = useState<SessionLane | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Prefill name/email from the Google session created by signInWithGoogle().
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const found = await findGoogleSession();
        const user = found?.user;
        if (!alive) return;
        if (!user) {
          setError('Google session not found. Please sign in with Google again.');
          return;
        }
        const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
        const name =
          (meta.full_name as string | undefined) ??
          (meta.name as string | undefined) ??
          '';
        setFullName(name);
        setEmail(user.email ?? null);
        setSessionLane(found.lane);
      } catch {
        if (alive) setError('User information not found. Please try again.');
      } finally {
        if (alive) setLoadingUser(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  /** Create the profile row, save the session with the IMMUTABLE role, route on. */
  const handleContinue = async () => {
    if (!selected) {
      setError('Select Farmer or Customer to continue.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      if (selected === 'customer') {
        // Real customer linking via the B2C backend: the Supabase access
        // token proves the Google identity; the backend reads the email
        // from the validated JWT. Then save the session as customer.
        // The Google session may live on either project (mobile when the
        // user signed in as a customer, web when as a farmer) — read the
        // client that actually holds it.
        const found = await findGoogleSession();
        const session = found?.session;
        if (!session) {
          throw new Error('Google session is missing. Please sign in with Google again.');
        }
        const nameParts = fullName.trim().split(/\s+/);
        const firstName = nameParts[0] || 'Customer';
        const lastName = nameParts.slice(1).join(' ') || '';
        await linkCustomerGoogleProfile(firstName, lastName, phone.trim(), session.access_token);
        await saveSession(session.access_token, 'customer', session.refresh_token ?? undefined);
        router.replace('/(customer)/home');
        return;
      }
      // Farmer linking needs a WEB-project Google session. Login's
      // Google button runs the customer (mobile) lane first, so an
      // existing/new farmer lands here with only a mobile session and
      // linking used to fail with "Google session is missing". Run
      // the farmer-lane Google sign-in now (usually a silent consent
      // for the same Google account; on web it redirects and the
      // auth callback routes by the pending farmer role), then link.
      const foundFarmer = await findGoogleSession();
      if (foundFarmer?.lane !== 'web') {
        await signInWithGoogleFarmer();
      }
      const { created } = await linkGoogleProfile(selected, { fullName, phone });
      router.replace(created ? '/onboarding/personal' : '/(tabs)/home');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed. Please try again.');
      setSaving(false);
    }
  };

  /** Leave without choosing: drop the Google session, back to login. */
  const handleBack = async () => {
    try {
      // Sign out of the project that holds the Google session (both when
      // the lane is unknown, so no session is left behind).
      const lanes: SessionLane[] = sessionLane ? [sessionLane] : ['web', 'mobile'];
      for (const lane of lanes) {
        await clientForLane(lane).auth.signOut();
      }
    } finally {
      await clearSession();
      router.replace('/(auth)/login');
    }
  };

  if (loadingUser) {
    return (
      <Screen hideBack title={t(STR.title)} subtitle={t(STR.subtitle)}>
        <View style={S.center}>
          <ActivityIndicator size="large" color={c.greenText} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen title={t(STR.title)} subtitle={t(STR.subtitle)}>
      {email ? <Text style={S.email}>{email}</Text> : null}

      <Text style={S.label}>{t(STR.yourName)}</Text>
      <TextInput
        style={S.input}
        value={fullName}
        onChangeText={setFullName}
        placeholder={t(STR.yourName)}
        placeholderTextColor={c.textMuted}
      />

      <Text style={S.label}>{t(STR.phone)}</Text>
      <TextInput
        style={S.input}
        value={phone}
        onChangeText={setPhone}
        placeholder="03xx-xxxxxxx"
        placeholderTextColor={c.textMuted}
        keyboardType="phone-pad"
      />

      <View style={S.list}>
        <RoleCard
          role="farmer"
          title={t(STR.farmer)}
          desc={t(STR.farmerDesc)}
          selected={selected === 'farmer'}
          onPress={(r) => { setSelected(r); setError(null); }}
        />
        <RoleCard
          role="customer"
          title={t(STR.customer)}
          desc={t(STR.customerDesc)}
          selected={selected === 'customer'}
          onPress={(r) => { setSelected(r); setError(null); }}
        />
      </View>

      <Text style={S.note}>
        {t(STR.note)}
      </Text>

      <ErrorPopup visible={!!error} message={error} onClose={() => setError(null)} />

      <View style={S.gap}>
        <AppButton label={t(STR.continue)} variant="continue" onPress={handleContinue} loading={saving} />
      </View>
      <Pressable onPress={handleBack} style={S.linkRow}>
        <Text style={S.link}>{t(STR.goBack)}</Text>
      </Pressable>
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
  email: { fontSize: 14, color: c.textMuted, textAlign: 'center', marginTop: 4 },
  label: { fontSize: 15, fontWeight: '700', color: c.text, marginTop: 16, marginBottom: 8 },
  input: {
    backgroundColor: c.input, borderRadius: 16,
    paddingHorizontal: 16, height: 56, fontSize: 16, color: c.text,
    borderWidth: 1, borderColor: c.line,
  },
  list: { marginTop: 8 },
  card: {
    minHeight: 110, backgroundColor: c.card, borderRadius: 20, padding: 16,
    marginTop: 12, borderWidth: 2, borderColor: c.line,
    justifyContent: 'center',
  },
  cardTitle: { fontSize: 24, fontWeight: '700', color: c.text },
  cardDesc: { fontSize: 15, color: c.textMuted, marginTop: 6 },
  note: { fontSize: 13, color: c.textMuted, marginTop: 16, textAlign: 'center', lineHeight: 19 },
  error: { color: c.redText, backgroundColor: c.redTint, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, overflow: 'hidden', fontSize: 14, marginTop: 12, fontWeight: '600', textAlign: 'center' },
  gap: { marginTop: 12 },
  linkRow: { alignItems: 'center', marginTop: 16 },
  link: { color: c.accentText, fontWeight: '700', fontSize: 15 },
});
