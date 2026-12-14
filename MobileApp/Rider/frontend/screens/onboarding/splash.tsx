// Rider onboarding splash — 2 screens (welcome + verification story), v3 style.
// Images are owned by the splash worker (NOT created here):
//   assets/splash-rider-welcome.png, assets/splash-rider-verify.png
// Shown once after rider signup, before the WhatsApp/phone step.
import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { RiderSplash } from '@rider/components/RiderSplash';

const welcomeArt = require('../../../../frontend/assets/splash-rider-welcome.png');
const verifyArt = require('../../../../frontend/assets/splash-rider-verify.png');

const STR = {
  skip: { en: 'Skip', ur: 'چھوڑیں' },
  next: { en: 'Next', ur: 'اگلا' },
  start: { en: 'Start riding', ur: 'رائیڈنگ شروع کریں' },
  welcomeH: { en: 'Deliver fresh milk, earn on every ride', ur: 'تازہ دودھ پہنچائیں، ہر رائیڈ پر کمائیں' },
  welcomeB: { en: 'Pick up orders from area managers and deliver them to customers near you.', ur: 'ایریا مینیجرز سے آرڈر لیں اور انہیں اپنے قریب کے گاہکوں تک پہنچائیں۔' },
  verifyH: { en: 'Verified riders only', ur: 'صرف تصدیق شدہ رائیڈرز' },
  verifyB: { en: 'Add your WhatsApp number, bike photos and CNIC once. We verify you, then you can go online.', ur: 'ایک بار اپنا واٹس ایپ نمبر، بائیک کی تصاویر اور شناختی کارڈ شامل کریں۔ ہم آپ کی تصدیق کرتے ہیں، پھر آپ آن لائن جا سکتے ہیں۔' },
};

export default function RiderOnboardingSplash() {
  const { t } = useLanguage();
  const router = useRouter();
  const [step, setStep] = useState(0);

  const finish = () => router.replace('/(rider)/onboarding');

  if (step === 0) {
    return (
      <RiderSplash
        image={welcomeArt}
        imageLabel="Rider"
        headline={t(STR.welcomeH)}
        body={t(STR.welcomeB)}
        buttonLabel={t(STR.next)}
        onButton={() => setStep(1)}
        dotIndex={0}
        dotTotal={2}
        skipLabel={t(STR.skip)}
        onSkip={finish}
      />
    );
  }
  return (
    <RiderSplash
      image={verifyArt}
      imageLabel="Verification"
      headline={t(STR.verifyH)}
      body={t(STR.verifyB)}
      buttonLabel={t(STR.start)}
      onButton={finish}
      dotIndex={1}
      dotTotal={2}
      skipLabel={t(STR.skip)}
      onSkip={finish}
    />
  );
}
