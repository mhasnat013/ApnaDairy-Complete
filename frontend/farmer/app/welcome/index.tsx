// REDESIGN v3 (2026-12-04): splash flow in the Dribbble-video style — deep
// green, big red circle, engraved cow art, white headline, red button.
// Flow: role picker first (Customer / Farmer), then that role's TWO splash
// screens (A then B, same style, different headline/copy), then "Get started"
// goes to login with the chosen role pre-selected (login already accepts a
// `role` param; signup does too). Skip on any screen goes to login with no
// role, exactly as the old welcome did. Login/signup behavior is unchanged;
// the welcome-seen flag works as before, so returning users never see this.
// Farmer A/B copy reuses the v2 welcome steps 1-2 verbatim; customer A
// mirrors the video's own headline.
import React, { useState } from 'react';
import { Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { useLanguage } from '../../src/i18n/LanguageContext';
import { SplashScreen } from '../../src/components/SplashScreen';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  skip: { en: 'Skip', ur: 'چھوڑیں' },
  next: { en: 'Next', ur: 'اگلا' },
  getStarted: { en: 'Get started', ur: 'شروع کریں' },
  roleH: { en: 'Welcome to ApnaDairy', ur: 'اپنا ڈیری میں خوش آمدید' },
  roleB: {
    en: 'Buy fresh AI-tested milk, or sell your milk daily to your area manager.',
    ur: 'تازہ اے آئی سے جانچا گیا دودھ خریدیں، یا اپنا دودھ روزانہ اپنے ایریا مینیجر کو بیچیں۔',
  },
  iAmCustomer: { en: 'I am a Customer', ur: 'میں گاہک ہوں' },
  iAmFarmer: { en: 'I am a Farmer', ur: 'میں کسان ہوں' },
  customerAH: {
    en: 'Get fresh milk from local farms, fast and easily',
    ur: 'مقامی فارموں سے تازہ دودھ جلدی اور آسانی سے حاصل کریں',
  },
  customerAB: {
    en: 'Buy fresh AI-tested milk from verified area managers near you.',
    ur: 'اپنے قریب کے تصدیق شدہ ایریا مینیجرز سے تازہ اے آئی سے جانچا گیا دودھ خریدیں۔',
  },
  customerBH: {
    en: 'Pure milk, tested by AI every day',
    ur: 'خالص دودھ، روزانہ اے آئی سے جانچا گیا',
  },
  customerBB: {
    en: 'Every batch is checked for freshness and purity before it reaches your home.',
    ur: 'ہر کھیپ آپ کے گھر پہنچنے سے پہلے تازگی اور خالص پن کے لیے جانچی جاتی ہے۔',
  },
  farmerAH: { en: 'Sell your milk daily to your manager', ur: 'اپنا دودھ روزانہ اپنے مینیجر کو بیچیں' },
  farmerAB: {
    en: 'Choose your area manager once, then sell your milk to them every day with one tap.',
    ur: 'ایک بار اپنا ایریا مینیجر منتخب کریں، پھر روزانہ ایک تھپتھپاہٹ سے اسے اپنا دودھ بیچیں۔',
  },
  farmerBH: { en: 'AI-tested quality, fair price', ur: 'اے آئی سے جانچا گیا معیار، منصفانہ قیمت' },
  farmerBB: {
    en: 'Your manager tests your milk with the IoT device. The AI freshness score and the AI price are shown to both of you.',
    ur: 'آپ کا مینیجر آپ کے دودھ کی جانچ آئی او ٹی ڈیوائس سے کرتا ہے۔ اے آئی تازگی اسکور اور اے آئی قیمت آپ دونوں کو دکھائی جاتی ہے۔',
  },
};

// Lazy require follows src/api/client.ts: the SecureStore native module throws
// on web, so it is loaded lazily and localStorage is used there instead.
declare const require: { (id: string): any } | undefined;

const SEEN_KEY = 'ad_welcome_seen';

type Role = 'customer' | 'farmer';

async function markWelcomeSeen(): Promise<void> {
  try {
    if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
      localStorage.setItem(SEEN_KEY, '1');
      return;
    }
    if (typeof require !== 'undefined') {
      const secureStore = require('expo-secure-store');
      await secureStore.setItemAsync(SEEN_KEY, '1');
    }
  } catch {
    // Storage unavailable — the user still moves on to login.
  }
}

/** Welcome — role picker, then that role's A/B splash pair, then login. */
export default function Welcome() {
  const { t } = useLanguage();
  const router = useRouter();
  const [role, setRole] = useState<Role | null>(null);
  const [step, setStep] = useState(0); // 0 = A screen, 1 = B screen

  async function finish(pickedRole: Role | null) {
    await markWelcomeSeen();
    if (pickedRole) {
      router.replace({ pathname: '/(auth)/login', params: { role: pickedRole } });
    } else {
      router.replace('/(auth)/login');
    }
  }

  // Step 1: pick a role — the splash screens that follow depend on it.
  if (!role) {
    return (
      <SplashScreen
        headline={t(STR.roleH)}
        body={t(STR.roleB)}
        buttonLabel={t(STR.iAmCustomer)}
        onButton={() => setRole('customer')}
        secondButtonLabel={t(STR.iAmFarmer)}
        onSecondButton={() => setRole('farmer')}
        skipLabel={t(STR.skip)}
        onSkip={() => finish(null)}
      />
    );
  }

  // Steps 2-3: the role's A screen, then its B screen.
  const last = step === 1;
  const copy =
    role === 'customer'
      ? step === 0
        ? { headline: STR.customerAH, body: STR.customerAB }
        : { headline: STR.customerBH, body: STR.customerBB }
      : step === 0
        ? { headline: STR.farmerAH, body: STR.farmerAB }
        : { headline: STR.farmerBH, body: STR.farmerBB };

  return (
    <SplashScreen
      headline={t(copy.headline)}
      body={t(copy.body)}
      buttonLabel={t(last ? STR.getStarted : STR.next)}
      onButton={() => (last ? finish(role) : setStep(1))}
      dotIndex={step}
      dotTotal={2}
      skipLabel={t(STR.skip)}
      onSkip={() => finish(null)}
    />
  );
}
