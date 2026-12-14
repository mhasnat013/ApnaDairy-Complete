// Farmer story — v1.1.9 complete remake: same clean reference design
// as welcome/customer/rider (shared SplashScreen). No silk/zigzag.
import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { SplashScreen, type SplashArtKey } from '@shared/components/SplashScreen';

const ART: SplashArtKey[] = ['farmer-1', 'farmer-2', 'farmer-3', 'farmer-4'];

const STR = {
  farmer: { en: 'Farmer', ur: 'کسان' },
  next: { en: 'Next', ur: 'آگے' },
  start: { en: 'Get started', ur: 'شروع کریں' },
  skip: { en: 'Skip', ur: 'چھوڑیں' },
};

type Entry = { en: string; ur: string };
const SLIDES: Array<{ title: Entry; body: Entry; cardTitle: Entry; rows: Entry[] }> = [
  {
    title: { en: 'Welcome to ApnaDairy Farmer', ur: 'اپنا ڈیری کسان میں خوش آمدید' },
    body: { en: 'Sell your fresh milk daily to your area manager, at a fair price.', ur: 'اپنا تازہ دودھ روزانہ اپنے ایریا مینیجر کو مناسب قیمت پر بیچیں۔' },
    cardTitle: { en: 'Your farm, your income', ur: 'آپ کا فارم، آپ کی آمدنی' },
    rows: [
      { en: 'Daily milk sale', ur: 'روزانہ دودھ کی فروخت' },
      { en: 'One registered manager', ur: 'ایک رجسٹرڈ مینیجر' },
      { en: 'Verified farmer profile', ur: 'تصدیق شدہ کسان پروفائل' },
    ],
  },
  {
    title: { en: 'Sell Milk Every Day', ur: 'ہر روز دودھ بیچیں' },
    body: { en: 'Take your milk to your manager. Every sale is recorded in the app.', ur: 'اپنا دودھ مینیجر کے پاس لے جائیں۔ ہر فروخت ایپ میں درج ہوتی ہے۔' },
    cardTitle: { en: 'Daily sale record', ur: 'روزانہ فروخت کا ریکارڈ' },
    rows: [
      { en: 'Litres recorded', ur: 'لیٹر درج ہوتے ہیں' },
      { en: 'Price offer in the app', ur: 'ایپ میں قیمت کی آفر' },
      { en: 'Accept or refuse', ur: 'قبول کریں یا مسترد کریں' },
    ],
  },
  {
    title: { en: 'IoT Tested, Fair Price', ur: 'IoT جانچ، مناسب قیمت' },
    body: { en: 'Your milk is tested for quality, so good milk earns a better price.', ur: 'آپ کے دودھ کے معیار کی جانچ ہوتی ہے، تاکہ اچھے دودھ کی بہتر قیمت ملے۔' },
    cardTitle: { en: 'Milk quality test', ur: 'دودھ کے معیار کی جانچ' },
    rows: [
      { en: 'Temperature checked', ur: 'درجہ حرارت جانچا جاتا ہے' },
      { en: 'Freshness score', ur: 'تازگی کا اسکور' },
      { en: 'Price by quality', ur: 'معیار کے مطابق قیمت' },
    ],
  },
  {
    title: { en: 'Get Paid, Track Earnings', ur: 'ادائیگی حاصل کریں، آمدنی دیکھیں' },
    body: { en: 'See every payment and your total earnings, any time.', ur: 'ہر ادائیگی اور اپنی کل آمدنی کسی بھی وقت دیکھیں۔' },
    cardTitle: { en: 'My payments', ur: 'میری ادائیگیاں' },
    rows: [
      { en: 'Payment history', ur: 'ادائیگی کی تاریخ' },
      { en: 'Pending amount shown', ur: 'زیر التوا رقم نظر آتی ہے' },
      { en: 'Receipt for every sale', ur: 'ہر فروخت کی رسید' },
    ],
  },
];

export default function FarmerStoryScreen({ onDone }: { onDone?: () => void }) {
  const { t } = useLanguage();
  const router = useRouter();
  const [i, setI] = useState(0);
  const slide = SLIDES[i];
  const last = i === SLIDES.length - 1;
  const finish = () => (onDone ? onDone() : router.replace('/onboarding/personal' as never));
  return (
    <SplashScreen
      art={ART[i]}
      artLabel={t(slide.title)}
      eyebrow={t(STR.farmer)}
      roleIcon="leaf"
      infoTitle={t(slide.cardTitle)}
      infoRows={slide.rows.map((r) => t(r))}
      headline={t(slide.title)}
      body={t(slide.body)}
      buttonLabel={t(last ? STR.start : STR.next)}
      onButton={() => (last ? finish() : setI(i + 1))}
      dotIndex={i}
      dotTotal={SLIDES.length}
      skipLabel={t(STR.skip)}
      onSkip={finish}
    />
  );
}
