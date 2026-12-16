// Continue-as: the role page shown ONCE after a real Google sign-in when
// the Google user has no profile yet. Pick Customer, Farmer or Rider ->
// profile created -> DIRECTLY to that role's home (no onboarding detour).
// The role is IMMUTABLE once saved; if a profile already exists the
// backend returns it and that existing role's home wins.
// Back signs the Google session out and returns to login WITHOUT saving.
// Customer/Rider link via the B2C backend (mobile project); Farmer via
// the farmer backend (web project — a second, usually silent, Google
// consent on that lane). Session discovery tries BOTH projects.
import React, { useEffect, useState } from 'react';
import {
  View, Text, TextInput, Pressable, StyleSheet, ActivityIndicator, ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen } from '@shared/components/common/Screen';
import { AppButton } from '@shared/components/common/AppButton';
import { GoogleG } from '@shared/components/common/GoogleG';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { clearSession, saveSession, getSession, getSupabaseClient, clearPendingAuthRole, getPendingAuthRole } from '@shared/api/client';
import { signInWithGoogle as signInWithGoogleCustomer } from '@customer/services/authService';
import { linkGoogleProfile, signInWithGoogle as signInWithGoogleFarmer, tryExistingFarmerSession } from '@shared/api/googleAuth';
import { linkCustomerGoogleProfile } from '@customer/services/customerAuthService';
import { getWebSupabaseClient } from '@shared/services/authService';
import type { Session, User } from '@supabase/supabase-js';

type GoogleRole = 'customer' | 'farmer' | 'rider';

const STR = {
  title: { en: 'Continue as?', ur: 'کس طور پر جاری رکھیں؟' },
  subtitle: { en: 'Pick your role — we will take you straight home', ur: 'اپنا کردار منتخب کریں — ہم آپ کو سیدھا ہوم لے جائیں گے' },
  yourName: { en: 'Your name', ur: 'آپ کا نام' },
  phone: { en: 'Phone number (optional)', ur: 'فون نمبر (اختیاری)' },
  continue: { en: 'Continue', ur: 'جاری رکھیں' },
  goBack: { en: 'Go back', ur: 'واپس جائیں' },
  note: { en: 'This selection is permanent. If you need another role, create a separate account.', ur: 'یہ انتخاب مستقل ہے۔ اگر آپ کو دوسرا کردار چاہیے تو الگ اکاؤنٹ بنائیں۔' },
  customer: { en: 'Customer', ur: 'گاہک' },
  farmer: { en: 'Farmer', ur: 'کسان' },
  rider: { en: 'Rider', ur: 'رائیڈر' },
  customerDesc: { en: 'Buy pure milk for your home', ur: 'اپنے گھر کے لیے خالص دودھ خریدیں' },
  farmerDesc: { en: 'Sell your milk to area managers', ur: 'اپنا دودھ ایریا مینیجرز کو بیچیں' },
  riderDesc: { en: 'Deliver orders and earn per ride', ur: 'آرڈر پہنچائیں اور فی رائیڈ کمائیں' },
  signedInAs: { en: 'Signed in with Google as', ur: 'گوگل سے سائن ان' },
};

const ROLE_META: Record<GoogleRole, { icon: string; home: string }> = {
  customer: { icon: 'cart-outline', home: '/(customer)/home' },
  farmer: { icon: 'leaf-outline', home: '/(tabs)/home' },
  rider: { icon: 'bicycle-outline', home: '/(rider)/home' },
};

/** One full-width selectable role card: icon disc, title, description,
 *  radio check. Selected = role-hue border + tint + filled check. */
function RoleCard({
  role, title, desc, selected, onPress,
}: {
  role: GoogleRole; title: string; desc: string; selected: boolean;
  onPress: (r: GoogleRole) => void;
}) {
  const { colors: c } = useTheme();
  const { isRTL } = useLanguage();
  const S = makeStyles(c);
  const hue = role === 'farmer' ? c.primary : role === 'customer' ? c.gBlue : c.secondary;
  const tint = role === 'farmer' ? c.greenTint : role === 'customer' ? c.blueTint : c.amberTint;
  return (
    <Pressable
      onPress={() => onPress(role)}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={title}
      style={({ pressed }) => [
        S.card,
        { flexDirection: isRTL ? 'row-reverse' : 'row' },
        selected && { borderColor: hue, backgroundColor: tint },
        pressed && S.cardPressed,
      ]}
    >
      <View style={[S.iconDisc, { backgroundColor: selected ? hue : tint }]}>
        <Ionicons
          name={ROLE_META[role].icon as never}
          size={26}
          color={selected ? c.white : hue}
        />
      </View>
      <View style={S.cardText}>
        <Text style={[S.cardTitle, { textAlign: isRTL ? 'right' : 'left' }]}>{title}</Text>
        <Text style={[S.cardDesc, { textAlign: isRTL ? 'right' : 'left' }]}>{desc}</Text>
      </View>
      <View style={[S.radio, selected && { borderColor: hue, backgroundColor: hue }]}>
        {selected ? <Ionicons name="checkmark" size={16} color={c.white} /> : null}
      </View>
    </Pressable>
  );
}

type SessionLane = 'web' | 'mobile';

function clientForLane(lane: SessionLane) {
  return lane === 'web' ? getWebSupabaseClient() : getSupabaseClient();
}

/** Find the Google session on the given Supabase project lane(s), in
 *  order. A session issued by one project is invisible to the other, and
 *  each backend only accepts its OWN project's token (different signing
 *  keys): customer/rider MUST use the mobile lane, farmer the web lane.
 *  Searching web-first for a customer sent the web token to the customer
 *  API, which answered "Invalid login token." (2026-12-16). */
async function findGoogleSession(
  lanes: SessionLane[] = ['mobile', 'web'],
): Promise<{
  lane: SessionLane;
  user: User;
  session: Session;
} | null> {
  for (const lane of lanes) {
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

export default function ContinueAsScreen() {
  const { colors: c } = useTheme();
  const { t, isRTL } = useLanguage();
  const S = makeStyles(c);
  const router = useRouter();
  const [selected, setSelected] = useState<GoogleRole | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState<string | null>(null);
  const [sessionLane, setSessionLane] = useState<SessionLane | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        // Role selection happens ONCE at first sign-up: an existing
        // session/profile goes direct home, never this screen again.
        const saved = await getSession().catch(() => null);
        if (saved?.role === 'farmer') { router.replace('/(tabs)/home'); return; }
        if (saved?.role === 'rider') { router.replace('/(rider)/home'); return; }
        if (saved?.role === 'customer') { router.replace('/(customer)/home'); return; }
        if (await tryExistingFarmerSession()) { router.replace('/(tabs)/home'); return; }
        const pending = await getPendingAuthRole();
        const found = await findGoogleSession(
          pending === 'farmer' ? ['web', 'mobile'] : ['mobile', 'web'],
        );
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

  const handleContinue = async () => {
    if (!selected) {
      setError('Select Customer, Farmer or Rider to continue.');
      return;
    }
    if (!fullName.trim()) {
      setError('Please enter your name.');
      return;
    }
    // Phone is optional, but a wrong-length number must never reach the
    // backend: it failed farmer profile creation outright (2026-12-16).
    const phoneDigits = phone.replace(/\D/g, '');
    if (phoneDigits && !/^03\d{9}$/.test(phoneDigits)) {
      setError('Please enter a correct 11-digit mobile number, or leave it empty.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      if (selected === 'farmer') {
        // Farmer linking needs a WEB-project Google session; the login
        // Google button runs the mobile lane first, so run the farmer
        // lane now when needed (usually silent consent, same account).
        const foundFarmer = await findGoogleSession(['web']);
        if (!foundFarmer) {
          await signInWithGoogleFarmer();
        }
        await linkGoogleProfile('farmer', { fullName, phone: phoneDigits });
        await clearPendingAuthRole();
        router.replace(ROLE_META.farmer.home as never);
        return;
      }
      // Customer / Rider: same B2C backend + mobile project. The
      // backend returns the EXISTING role when a row already exists —
      // that role's home wins over the card just tapped.
      // Mobile lane ONLY: the customer API rejects web-project tokens.
      let found = await findGoogleSession(['mobile']);
      if (!found) {
        await signInWithGoogleCustomer();
        found = await findGoogleSession(['mobile']);
      }
      const session = found?.session;
      if (!session) {
        throw new Error('Google session is missing. Please sign in with Google again.');
      }
      const nameParts = fullName.trim().split(/\s+/);
      const firstName = nameParts[0] || 'Customer';
      const lastName = nameParts.slice(1).join(' ');
      const linked = await linkCustomerGoogleProfile(
        firstName, lastName, phoneDigits, session.access_token, selected,
      );
      const finalRole: GoogleRole = linked.role === 'rider' ? 'rider' : 'customer';
      await saveSession(session.access_token, finalRole, session.refresh_token ?? undefined);
      await clearPendingAuthRole();
      router.replace(ROLE_META[finalRole].home as never);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed. Please try again.');
      setSaving(false);
    }
  };

  const handleBack = async () => {
    try {
      const lanes: SessionLane[] = sessionLane ? [sessionLane] : ['web', 'mobile'];
      for (const lane of lanes) {
        await clientForLane(lane).auth.signOut();
      }
    } finally {
      await clearSession();
      await clearPendingAuthRole();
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
    <Screen hideBack title={t(STR.title)} subtitle={t(STR.subtitle)}>
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {email ? (
          <View style={[S.emailChip, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
            <GoogleG size={18} />
            <View style={S.emailText}>
              <Text style={[S.emailLabel, { textAlign: isRTL ? 'right' : 'left' }]}>
                {t(STR.signedInAs)}
              </Text>
              <Text
                numberOfLines={1}
                style={[S.email, { textAlign: isRTL ? 'right' : 'left' }]}
              >
                {email}
              </Text>
            </View>
          </View>
        ) : null}

        <View style={S.list} accessibilityRole="radiogroup">
          <RoleCard
            role="customer"
            title={t(STR.customer)}
            desc={t(STR.customerDesc)}
            selected={selected === 'customer'}
            onPress={(r) => { setSelected(r); setError(null); }}
          />
          <RoleCard
            role="farmer"
            title={t(STR.farmer)}
            desc={t(STR.farmerDesc)}
            selected={selected === 'farmer'}
            onPress={(r) => { setSelected(r); setError(null); }}
          />
          <RoleCard
            role="rider"
            title={t(STR.rider)}
            desc={t(STR.riderDesc)}
            selected={selected === 'rider'}
            onPress={(r) => { setSelected(r); setError(null); }}
          />
        </View>

        <Text style={S.label}>{t(STR.yourName)}</Text>
        <TextInput
          style={S.input}
          value={fullName}
          onChangeText={setFullName}
          placeholder={t(STR.yourName)}
          placeholderTextColor={c.textMuted}
          autoComplete="name"
          textContentType="name"
        />

        <Text style={S.label}>{t(STR.phone)}</Text>
        <TextInput
          style={S.input}
          value={phone}
          onChangeText={setPhone}
          placeholder="03xx-xxxxxxx"
          placeholderTextColor={c.textMuted}
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
        />

        <Text style={S.note}>{t(STR.note)}</Text>

        <ErrorPopup visible={!!error} message={error} onClose={() => setError(null)} />

        <View style={S.gap}>
          <AppButton
            label={t(STR.continue)}
            variant="continue"
            onPress={handleContinue}
            loading={saving}
            disabled={!selected || !fullName.trim()}
          />
        </View>
        <Pressable onPress={handleBack} style={S.linkRow} accessibilityRole="button">
          <Text style={S.link}>{t(STR.goBack)}</Text>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
  emailChip: {
    alignItems: 'center', gap: 12, marginTop: 16, padding: 12,
    backgroundColor: c.card, borderRadius: 18, borderWidth: 1, borderColor: c.line,
  },
  emailText: { flex: 1 },
  emailLabel: { fontSize: 12, color: c.textMuted, fontWeight: '600' },
  email: { fontSize: 15, color: c.text, fontWeight: '700', marginTop: 2 },
  label: { fontSize: 15, fontWeight: '700', color: c.text, marginTop: 16, marginBottom: 8 },
  input: {
    backgroundColor: c.input, borderRadius: 16,
    paddingHorizontal: 16, height: 56, fontSize: 16, color: c.text,
    borderWidth: 1, borderColor: c.line,
  },
  list: { marginTop: 4 },
  card: {
    width: '100%', minHeight: 92, backgroundColor: c.card, borderRadius: 22,
    padding: 16, marginTop: 12, borderWidth: 2, borderColor: c.line,
    alignItems: 'center', gap: 14,
    shadowColor: c.shadow, shadowOpacity: 0.12, shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 }, elevation: 3,
  },
  cardPressed: { opacity: 0.85 },
  iconDisc: {
    width: 54, height: 54, borderRadius: 27,
    alignItems: 'center', justifyContent: 'center',
  },
  cardText: { flex: 1 },
  cardTitle: { fontSize: 22, fontWeight: '700', color: c.text },
  cardDesc: { fontSize: 14, color: c.textMuted, marginTop: 4, lineHeight: 19 },
  radio: {
    width: 28, height: 28, borderRadius: 14, borderWidth: 2,
    borderColor: c.line, alignItems: 'center', justifyContent: 'center',
  },
  note: { fontSize: 13, color: c.textMuted, marginTop: 16, textAlign: 'center', lineHeight: 19 },
  gap: { marginTop: 14 },
  linkRow: { alignItems: 'center', marginTop: 16, marginBottom: 24, paddingVertical: 6 },
  link: { color: c.accentText, fontWeight: '700', fontSize: 15 },
});
