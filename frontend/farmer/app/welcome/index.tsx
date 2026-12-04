// REDESIGN v4 (2026-12-04): splash flow in the Dribbble-video style — deep
// green, big red circle, a DIFFERENT line-art picture per screen, white
// headline, red button. The v3 role picker / top sliding bar is GONE from
// this flow: role selection happens AT SIGNUP (three cards there).
//
// FLOW (fixed 2026-12-04 — only 1 splash screen was showing, the 8 story
// screens never appeared):
//   FIRST INSTALL (welcome-seen flag unset, no role param): the 8 story
//   screens ALWAYS show, all 8 in order — customer 1-4, then farmer 1-4 —
//   before signup/login. Quitting mid-flow shows them again next cold
//   start (the flag is set only on finish or Skip).
//   RETURNING (flag set, no role): the single generic welcome screen
//   (cow). "Get started" goes to signup (role picked there); Skip to login.
//   ROLE (?role=customer|farmer, from the signup role cards): the story
//   screens are skipped when the flag is already set (they were seen on
//   first install) — straight to the signup form with the role
//   pre-selected. If the flag is unset, the role's 4 screens show first.
//   RIDER (?role=rider): always its 2 screens — they are not part of the
//   8-screen first install.
// Returning users never see the story flow again (the flag); login/signup
// behaviour is unchanged.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useLanguage } from '../../src/i18n/LanguageContext';
import { SplashScreen, prefetchSplashArt, type SplashArtKey } from '../../src/components/SplashScreen';
import { isWelcomeSeen, markWelcomeSeen } from '../../src/utils/welcomeSeen';
import { useTheme } from '../../src/theme/ThemeContext';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  skip: { en: 'Skip', ur: 'چھوڑیں' },
  next: { en: 'Next', ur: 'اگلا' },
  getStarted: { en: 'Get started', ur: 'شروع کریں' },
  welcomeH: { en: 'Welcome to ApnaDairy', ur: 'اپنا ڈیری میں خوش آمدید' },
  welcomeB: {
    en: 'Buy fresh AI-tested milk, sell your milk daily to your area manager, or deliver orders as a rider.',
    ur: 'تازہ اے آئی سے جانچا گیا دودھ خریدیں، اپنا دودھ روزانہ اپنے ایریا مینیجر کو بیچیں، یا رائیڈر بن کر آرڈر پہنچائیں۔',
  },
  customer1H: {
    en: 'Pure milk, tested by AI every day',
    ur: 'خالص دودھ، روزانہ اے آئی سے جانچا گیا',
  },
  customer1B: {
    en: 'Every batch is checked for freshness and purity before it reaches your home.',
    ur: 'ہر کھیپ آپ کے گھر پہنچنے سے پہلے تازگی اور خالص پن کے لیے جانچی جاتی ہے۔',
  },
  customer2H: {
    en: 'Fresh today from local farms',
    ur: 'مقامی فارموں سے آج کا تازہ دودھ',
  },
  customer2B: {
    en: 'Buy fresh AI-tested milk from verified area managers near you.',
    ur: 'اپنے قریب کے تصدیق شدہ ایریا مینیجرز سے تازہ اے آئی سے جانچا گیا دودھ خریدیں۔',
  },
  customer3H: {
    en: 'Easy order, fast delivery',
    ur: 'آسان آرڈر، تیز ڈیلیوری',
  },
  customer3B: {
    en: 'Pick your manager’s shop, order in a few taps, and follow your milk until it reaches your door.',
    ur: 'اپنے مینیجر کی دکان منتخب کریں، چند تھپتھپاہٹ میں آرڈر کریں، اور اپنے دودھ کو دروازے تک پہنچنے تک دیکھیں۔',
  },
  customer4H: {
    en: 'Fair grade price',
    ur: 'درجے کے مطابق منصفانہ قیمت',
  },
  customer4B: {
    en: 'The AI grade sets the price — pure milk earns more, and you always know what you are paying for.',
    ur: 'اے آئی درجہ قیمت طے کرتا ہے — خالص دودھ کی قیمت زیادہ، اور آپ ہمیشہ جانتے ہیں کہ کس چیز کی ادائیگی کر رہے ہیں۔',
  },
  farmer1H: { en: 'Sell your milk daily to your manager', ur: 'اپنا دودھ روزانہ اپنے مینیجر کو بیچیں' },
  farmer1B: {
    en: 'Choose your area manager once, then sell your milk to them every day with one tap.',
    ur: 'ایک بار اپنا ایریا مینیجر منتخب کریں، پھر روزانہ ایک تھپتھپاہٹ سے اسے اپنا دودھ بیچیں۔',
  },
  farmer2H: { en: 'AI-tested quality, fair price', ur: 'اے آئی سے جانچا گیا معیار، منصفانہ قیمت' },
  farmer2B: {
    en: 'Your manager tests your milk with the IoT device. The AI freshness score and the AI price are shown to both of you.',
    ur: 'آپ کا مینیجر آپ کے دودھ کی جانچ آئی او ٹی ڈیوائس سے کرتا ہے۔ اے آئی تازگی اسکور اور اے آئی قیمت آپ دونوں کو دکھائی جاتی ہے۔',
  },
  farmer3H: { en: 'Track your milk sales', ur: 'اپنی دودھ کی فروخت پر نظر رکھیں' },
  farmer3B: {
    en: 'See every litre you sold, to whom, and for how much — your daily sales in one place.',
    ur: 'دیکھیں آپ نے کتنا دودھ، کس کو، اور کتنے میں بیچا — آپ کی روزانہ فروخت ایک جگہ۔',
  },
  farmer4H: { en: 'Daily payment ledger', ur: 'روزانہ ادائیگی کا کھاتا' },
  farmer4B: {
    en: 'Every payment from your manager is recorded day by day, so you always know what you are owed.',
    ur: 'آپ کے مینیجر کی ہر ادائیگی روزانہ درج ہوتی ہے، تاکہ آپ ہمیشہ جان سکیں کہ آپ کو کتنا ملنا ہے۔',
  },
  rider1H: { en: 'Deliver milk, earn on every ride', ur: 'دودھ پہنچائیں، ہر رائیڈ پر کمائیں' },
  rider1B: {
    en: 'Pick up orders from area managers and deliver them to customers near you, one ride at a time.',
    ur: 'ایریا مینیجرز سے آرڈر لیں اور قریبی گاہکوں تک پہنچائیں، ایک وقت میں ایک رائیڈ۔',
  },
  rider2H: { en: 'Verified riders deliver with trust', ur: 'تصدیق شدہ رائیڈرز اعتماد سے ڈیلیوری کرتے ہیں' },
  rider2B: {
    en: 'Upload your bike papers, CNIC and a selfie once — verification keeps every delivery safe.',
    ur: 'اپنی بائیک کے کاغذات، شناختی کارڈ اور سیلفی ایک بار اپ لوڈ کریں — تصدیق ہر ڈیلیوری کو محفوظ رکھتی ہے۔',
  },
};

type Role = 'customer' | 'farmer' | 'rider';

interface SplashCopy {
  art: SplashArtKey;
  headline: { en: string; ur: string };
  body: { en: string; ur: string };
}

/** Each role's splash story, in order — one picture per message. */
const SCREENS: Record<Role, SplashCopy[]> = {
  customer: [
    { art: 'customer-1', headline: STR.customer1H, body: STR.customer1B },
    { art: 'customer-2', headline: STR.customer2H, body: STR.customer2B },
    { art: 'customer-3', headline: STR.customer3H, body: STR.customer3B },
    { art: 'customer-4', headline: STR.customer4H, body: STR.customer4B },
  ],
  farmer: [
    { art: 'farmer-1', headline: STR.farmer1H, body: STR.farmer1B },
    { art: 'farmer-2', headline: STR.farmer2H, body: STR.farmer2B },
    { art: 'farmer-3', headline: STR.farmer3H, body: STR.farmer3B },
    { art: 'farmer-4', headline: STR.farmer4H, body: STR.farmer4B },
  ],
  rider: [
    { art: 'rider-welcome', headline: STR.rider1H, body: STR.rider1B },
    { art: 'rider-verify', headline: STR.rider2H, body: STR.rider2B },
  ],
};

/** First-install story: all 8 screens, customer 1-4 then farmer 1-4. */
const STORY_ALL: SplashCopy[] = [...SCREENS.customer, ...SCREENS.farmer];

/** Welcome — generic entry screen, first-install story, or a role's splash
 *  sequence. No role picker and no slider here: the role is picked at signup. */
export default function Welcome() {
  const { t } = useLanguage();
  const { colors: c } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ role?: string; next?: string }>();
  const role: Role | null =
    params.role === 'customer' || params.role === 'farmer' || params.role === 'rider'
      ? params.role
      : null;
  const [step, setStep] = useState(0);
  // First-install flag: null until loaded. The 8-screen story shows only
  // while it is unset; the role bypass needs it too.
  const [seen, setSeen] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    isWelcomeSeen().then((v) => {
      if (alive) setSeen(v);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Role flow already finished on first install: skip the story screens
  // and go straight to the signup form with the role pre-selected. Rider
  // keeps its 2 screens (they are not part of the 8-screen first install).
  const bypassRole = role !== null && role !== 'rider' && seen === true;
  useEffect(() => {
    if (bypassRole && role) {
      router.replace({ pathname: '/(auth)/signup', params: { role } });
    }
  }, [bypassRole, role, router]);

  // LOGIN FIX 2026-12-04: preload the NEXT splash art while the current
  // one shows, so no screen ever sits on blank green waiting for its PNG.
  // (Placed before the early returns below so the hook order is stable.)
  useEffect(() => {
    const list = !role ? (seen === false ? STORY_ALL : null) : SCREENS[role];
    if (!list) {
      if (!role) prefetchSplashArt('cow');
      return;
    }
    const next = list[Math.min(step + 1, list.length - 1)];
    if (next?.art) prefetchSplashArt(next.art);
  }, [role, step, seen]);

  async function finish(pickedRole: Role | null) {
    await markWelcomeSeen();
    if (params.next === 'signup') {
      // Came from the signup role cards: back to the signup form with the
      // role pre-selected there.
      if (pickedRole) {
        router.replace({ pathname: '/(auth)/signup', params: { role: pickedRole } });
      } else {
        router.replace('/(auth)/signup');
      }
      return;
    }
    if (pickedRole) {
      router.replace({ pathname: '/(auth)/login', params: { role: pickedRole } });
    } else {
      router.replace('/(auth)/login');
    }
  }

  /** Last screen of the 8-screen first-install story: mark seen, to signup
   *  (no role yet — the role is picked at signup). */
  async function finishStoryAll() {
    await markWelcomeSeen();
    router.replace('/(auth)/signup');
  }

  // Flag still loading, or the role bypass redirect is running: blank
  // green + spinner, never flash the wrong flow.
  if (seen === null || bypassRole) {
    return (
      <View style={[S.loading, { backgroundColor: c.splashGreen }]}>
        <ActivityIndicator size="large" color="#ffffff" />
      </View>
    );
  }

  // No role yet: first install shows the 8-screen story; returning users
  // get the single generic welcome screen.
  if (!role) {
    if (seen === false) {
      const last = step >= STORY_ALL.length - 1;
      const copy = STORY_ALL[Math.min(step, STORY_ALL.length - 1)];
      return (
        <SplashScreen
          art={copy.art}
          artLabel={copy.headline.en}
          headline={t(copy.headline)}
          body={t(copy.body)}
          buttonLabel={t(last ? STR.getStarted : STR.next)}
          onButton={() => (last ? finishStoryAll() : setStep(step + 1))}
          dotIndex={step}
          dotTotal={STORY_ALL.length}
          skipLabel={t(STR.skip)}
          onSkip={() => finish(null)}
        />
      );
    }
    return (
      <SplashScreen
        art="cow"
        artLabel="Cow"
        headline={t(STR.welcomeH)}
        body={t(STR.welcomeB)}
        buttonLabel={t(STR.getStarted)}
        onButton={() => router.push('/(auth)/signup')}
        skipLabel={t(STR.skip)}
        onSkip={() => finish(null)}
      />
    );
  }

  // The role's splash story, one screen at a time.
  const screens = SCREENS[role];
  const last = step >= screens.length - 1;
  const copy = screens[Math.min(step, screens.length - 1)];

  return (
    <SplashScreen
      art={copy.art}
      artLabel={copy.headline.en}
      headline={t(copy.headline)}
      body={t(copy.body)}
      buttonLabel={t(last ? STR.getStarted : STR.next)}
      onButton={() => (last ? finish(role) : setStep(step + 1))}
      dotIndex={step}
      dotTotal={screens.length}
      skipLabel={t(STR.skip)}
      onSkip={() => finish(null)}
    />
  );
}

const S = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
