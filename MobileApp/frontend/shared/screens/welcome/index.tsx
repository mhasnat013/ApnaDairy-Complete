// REDESIGN v4 (2026-12-04): splash flow in the Dribbble-video style — deep
// green, big amber circle, a DIFFERENT full-color picture per screen, white
// headline, amber button. The v3 role picker / top sliding bar is GONE from
// this flow: role selection happens on the category screen (first install)
// or AT SIGNUP (three cards there).
//
// FLOW — CATEGORY-FIRST (2026-12-04, Worker B; replaces the 8-screens-in-
// order first-install sequence):
//   FIRST INSTALL (welcome-seen flag unset, no role param): after the 1s
//   boot splash, the FRONT screen is a CATEGORY SELECTOR — three role
//   cards, Customer first, then Farmer, then Rider. Tapping a role shows
//   THAT role's 4 story screens, then signup with that role preselected.
//   Quitting mid-flow shows the category screen again next cold start
//   (the flag is set only on finish or Skip).
//   RETURNING (flag set, no role): the single generic welcome screen
//   (cow) with "Continue as" — Customer / Farmer / Rider cards. The
//   person picks their role THEMSELVES; tapping one plays that role's
//   4 story screens, then signup with that role preselected. Skip to
//   login.
//   ROLE (?role=customer|farmer, from the signup role cards): the story
//   screens are skipped when the flag is already set (they were seen on
//   first install) — straight to the signup form with the role
//   pre-selected. If the flag is unset, the role's 4 screens show first.
//   RIDER (?role=rider): always its 4 screens — they are not part of the
//   first-install category flow.
// Returning users never see the story flow again (the flag); login/signup
// behaviour is unchanged.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { SplashScreen, prefetchSplashArt, type SplashArtKey } from '@shared/components/SplashScreen';
import { CategorySelector, type CategoryCard, type CategoryRole } from '@shared/screens/welcome/CategorySelector';
import { isWelcomeSeen, markWelcomeSeen } from '@shared/utils/welcomeSeen';
import { useTheme } from '@shared/theme/ThemeContext';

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
  // Trust pills on the generic welcome screen (redesign 2026-12-04).
  chips: [
    { en: 'AI-tested milk', ur: 'اے آئی سے جانچا گیا دودھ' },
    { en: 'Verified managers', ur: 'تصدیق شدہ مینیجرز' },
    { en: 'Fast delivery', ur: 'تیز ڈیلیوری' },
  ],
  continueAs: { en: 'Continue as', ur: 'بطور جاری رکھیں' },
  roleCustomerShort: { en: 'Buy fresh AI-tested milk.', ur: 'تازہ اے آئی سے جانچا گیا دودھ خریدیں۔' },
  roleFarmerShort: { en: 'Sell your milk daily.', ur: 'اپنا دودھ روزانہ بیچیں۔' },
  roleRiderShort: { en: 'Deliver orders and earn.', ur: 'آرڈر پہنچائیں اور کمائیں۔' },
  categoryH: {
    en: 'How will you use ApnaDairy?',
    ur: 'آپ اپنا ڈیری کیسے استعمال کریں گے؟',
  },
  categoryB: {
    en: 'Pick your role to see how ApnaDairy works for you.',
    ur: 'اپنا کردار منتخب کریں تاکہ دیکھ سکیں کہ اپنا ڈیری آپ کے لیے کیسے کام کرتا ہے۔',
  },
  roleCustomer: {
    name: { en: 'Customer', ur: 'گاہک' },
    desc: {
      en: 'Buy fresh AI-tested milk for your home.',
      ur: 'اپنے گھر کے لیے تازہ اے آئی سے جانچا گیا دودھ خریدیں۔',
    },
  },
  roleFarmer: {
    name: { en: 'Farmer', ur: 'کسان' },
    desc: {
      en: 'Sell your milk daily to your area manager.',
      ur: 'اپنا دودھ روزانہ اپنے ایریا مینیجر کو بیچیں۔',
    },
  },
  roleRider: {
    name: { en: 'Rider', ur: 'رائیڈر' },
    desc: {
      en: 'Deliver orders and earn on every ride.',
      ur: 'آرڈر پہنچائیں اور ہر رائیڈ پر کمائیں۔',
    },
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
  rider3H: { en: 'One ride at a time, earn per ride', ur: 'ایک وقت میں ایک رائیڈ، ہر رائیڈ پر کمائی' },
  rider3B: {
    en: 'Take one delivery at a time and watch your earnings grow with every ride you complete.',
    ur: 'ایک وقت میں ایک ڈیلیوری لیں اور ہر مکمل رائیڈ کے ساتھ اپنی کمائی بڑھتے دیکھیں۔',
  },
  rider4H: { en: 'Chat with your customer', ur: 'اپنے گاہک سے چیٹ کریں' },
  rider4B: {
    en: 'Message your customer right from the app — confirm the address, the time, anything.',
    ur: 'ایپ سے ہی اپنے گاہک کو پیغام بھیجیں — پتہ، وقت، کچھ بھی تصدیق کریں۔',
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
    { art: 'rider-earn', headline: STR.rider3H, body: STR.rider3B },
    { art: 'rider-chat', headline: STR.rider4H, body: STR.rider4B },
  ],
};

/** Welcome — category selector, generic entry screen, or a role's splash
 *  sequence. No role picker and no slider here beyond the role cards:
 *  the role is picked on the category screen, on the generic welcome
 *  ("Continue as"), or at signup. */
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
  // Role picked on the first-install category screen (no role param).
  const [pickedRole, setPickedRole] = useState<Role | null>(null);
  // The role whose story is showing: URL param wins over the category pick.
  const effectiveRole: Role | null = role ?? pickedRole;
  // First-install flag: null until loaded. The category screen shows only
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
  // keeps its 4 screens (they are not part of the first-install category
  // flow).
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
    if (effectiveRole) {
      const list = SCREENS[effectiveRole];
      const next = list[Math.min(step + 1, list.length - 1)];
      if (next?.art) prefetchSplashArt(next.art);
      return;
    }
    // No role yet: the category screen preloads the first customer screen
    // (first card); the returning welcome screen preloads the cow.
    prefetchSplashArt(seen === false ? 'customer-1' : 'cow');
  }, [effectiveRole, step, seen]);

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

  /** A role picked by the person (category screen or generic welcome):
   *  start that role's story from screen 0. */
  function pickRole(r: Role) {
    setPickedRole(r);
    setStep(0);
  }

  /** Last screen of a picked role's story: mark seen, to signup with
   *  that role pre-selected. */
  async function finishPickedRole(pickedRole: Role) {
    await markWelcomeSeen();
    router.replace({ pathname: '/(auth)/signup', params: { role: pickedRole } });
  }

  // Flag still loading, or the role bypass redirect is running: blank
  // deep-blue splash + spinner, never flash the wrong flow.
  if (seen === null || bypassRole) {
    return (
      <View style={[S.loading, { backgroundColor: c.splashGreen }]}>
        <ActivityIndicator size="large" color={c.white} />
      </View>
    );
  }

  // No role yet: first install shows the category selector; returning
  // users get the single generic welcome screen.
  if (!effectiveRole) {
    if (seen === false) {
      const cards: CategoryCard[] = [
        { role: 'customer', icon: 'basket', name: t(STR.roleCustomer.name), desc: t(STR.roleCustomer.desc) },
        { role: 'farmer', icon: 'leaf', name: t(STR.roleFarmer.name), desc: t(STR.roleFarmer.desc) },
        { role: 'rider', icon: 'bicycle', name: t(STR.roleRider.name), desc: t(STR.roleRider.desc) },
      ];
      return (
        <CategorySelector
          headline={t(STR.categoryH)}
          body={t(STR.categoryB)}
          cards={cards}
          skipLabel={t(STR.skip)}
          onPick={(r: CategoryRole) => pickRole(r)}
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
        roleOptionsLabel={t(STR.continueAs)}
        roleOptions={[
          {
            role: 'customer',
            icon: 'basket',
            name: t(STR.roleCustomer.name),
            desc: t(STR.roleCustomerShort),
            onPick: () => pickRole('customer'),
          },
          {
            role: 'farmer',
            icon: 'leaf',
            name: t(STR.roleFarmer.name),
            desc: t(STR.roleFarmerShort),
            onPick: () => pickRole('farmer'),
          },
          {
            role: 'rider',
            icon: 'bicycle',
            name: t(STR.roleRider.name),
            desc: t(STR.roleRiderShort),
            onPick: () => pickRole('rider'),
          },
        ]}
        skipLabel={t(STR.skip)}
        onSkip={() => finish(null)}
      />
    );
  }

  // The role's splash story, one screen at a time. The eyebrow names the
  // role whose story is showing (Customer / Farmer / Rider).
  const screens = SCREENS[effectiveRole];
  const last = step >= screens.length - 1;
  const copy = screens[Math.min(step, screens.length - 1)];
  const fromPickedRole = pickedRole !== null;
  const roleName = { customer: STR.roleCustomer, farmer: STR.roleFarmer, rider: STR.roleRider }[
    effectiveRole
  ];

  return (
    <SplashScreen
      art={copy.art}
      artLabel={copy.headline.en}
      eyebrow={t(roleName.name)}
      headline={t(copy.headline)}
      body={t(copy.body)}
      buttonLabel={t(last ? STR.getStarted : STR.next)}
      onButton={() =>
        last
          ? fromPickedRole
            ? finishPickedRole(effectiveRole)
            : finish(effectiveRole)
          : setStep(step + 1)
      }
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
