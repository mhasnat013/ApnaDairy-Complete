// Rider story — 4 slides after rider signup (2026-12-14 screenshot
// standard): Welcome / Get Verified / Track Earnings / Deliver
// Handoff, then the WhatsApp/phone onboarding step. Artwork is the
// bundled male rider pictures in frontend/assets (shared, read-only).
import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { RiderSplash } from '@rider/components/RiderSplash';

const ART = [
  require('../../../../frontend/assets/splash-rider-welcome-v123.png'),
  require('../../../../frontend/assets/splash-rider-verify-v123.png'),
  require('../../../../frontend/assets/splash-rider-earn-v123.png'),
  require('../../../../frontend/assets/splash-rider-chat-v123.png'),
];

const STR = {
  skip: { en: 'Skip', ur: 'چھوڑیں' },
  next: { en: 'Next', ur: 'اگلا' },
  start: { en: 'Start riding', ur: 'رائیڈنگ شروع کریں' },
  join: { en: 'Join as Rider', ur: 'رائیڈر کے طور پر شامل ہوں' },
  h1: { en: 'Welcome to ApnaDairy Rider', ur: 'اپناڈیری رائیڈر میں خوش آمدید' },
  b1: { en: 'Join our rider community and help deliver fresh dairy to homes, every day.', ur: 'ہماری رائیڈر کمیونٹی میں شامل ہوں اور ہر روز گھروں تک تازہ ڈیری پہنچانے میں مدد کریں۔' },
  h2: { en: 'Get Verified and Get Ready', ur: 'تصدیق کروائیں اور تیار ہو جائیں' },
  b2: { en: 'Complete your rider verification with a few documents and start delivering quickly.', ur: 'چند دستاویزات کے ساتھ اپنی رائیڈر تصدیق مکمل کریں اور جلد ڈیلیوری شروع کریں۔' },
  card2: { en: 'Rider Verification', ur: 'رائیڈر تصدیق' },
  cnic: { en: 'CNIC (front & back)', ur: 'شناختی کارڈ (آگے اور پیچھے)' },
  licence: { en: 'Driving licence', ur: 'ڈرائیونگ لائسنس' },
  bike: { en: 'Bike photos & plate', ur: 'بائیک کی تصاویر اور نمبر پلیٹ' },
  selfie: { en: 'Your selfie', ur: 'آپ کی سیلفی' },
  h3: { en: 'Track Earnings and Grow', ur: 'کمائی دیکھیں اور آگے بڑھیں' },
  b3: { en: 'See your deliveries, earnings and performance in real time.', ur: 'اپنی ڈیلیوریاں، کمائی اور کارکردگی حقیقی وقت میں دیکھیں۔' },
  card3: { en: 'My Earnings', ur: 'میری کمائی' },
  e1: { en: 'Delivery fees on every ride', ur: 'ہر رائیڈ پر ڈیلیوری فیس' },
  e2: { en: 'Today, last 7 days & total', ur: 'آج، پچھلے 7 دن اور کل' },
  e3: { en: 'Delivered, active & cancelled', ur: 'ڈیلیور، جاری اور منسوخ' },
  h4: { en: 'Deliver, Handoff and Complete', ur: 'ڈیلیور کریں، حوالے کریں اور مکمل کریں' },
  b4: { en: 'Get live navigation to the customer, hand over the order, and mark the delivery as completed.', ur: 'گاہک تک لائیو راستہ حاصل کریں، آرڈر حوالے کریں اور ڈیلیوری مکمل نشان زد کریں۔' },
  card4: { en: 'Live Delivery', ur: 'لائیو ڈیلیوری' },
  d1: { en: 'Pickup from the area manager', ur: 'ایریا مینیجر سے پک اپ' },
  d2: { en: 'Live location to the customer', ur: 'گاہک کو لائیو لوکیشن' },
  d3: { en: 'Delivery code on handoff', ur: 'حوالگی پر ڈیلیوری کوڈ' },
};

export default function RiderOnboardingSplash() {
  const { t } = useLanguage();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const finish = () => router.replace('/(rider)/onboarding');

  const slides = [
    { headline: t(STR.h1), body: t(STR.b1), pillLabel: t(STR.join) },
    { headline: t(STR.h2), body: t(STR.b2), cardTitle: t(STR.card2), cardIcon: 'shield-checkmark', cardRows: [t(STR.cnic), t(STR.licence), t(STR.bike), t(STR.selfie)] },
    { headline: t(STR.h3), body: t(STR.b3), cardTitle: t(STR.card3), cardIcon: 'stats-chart', cardRows: [t(STR.e1), t(STR.e2), t(STR.e3)] },
    { headline: t(STR.h4), body: t(STR.b4), cardTitle: t(STR.card4), cardIcon: 'navigate', cardRows: [t(STR.d1), t(STR.d2), t(STR.d3)] },
  ];
  const s = slides[step];
  const last = step === slides.length - 1;
  return (
    <RiderSplash
      image={ART[step]}
      imageLabel={s.headline}
      headline={s.headline}
      body={s.body}
      pillLabel={s.pillLabel}
      cardTitle={s.cardTitle}
      cardIcon={s.cardIcon}
      cardRows={s.cardRows}
      buttonLabel={last ? t(STR.start) : t(STR.next)}
      onButton={() => (last ? finish() : setStep(step + 1))}
      dotIndex={step}
      dotTotal={slides.length}
      skipLabel={last ? undefined : t(STR.skip)}
      onSkip={finish}
    />
  );
}
