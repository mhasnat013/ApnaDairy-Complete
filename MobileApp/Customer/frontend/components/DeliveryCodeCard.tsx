// DeliveryCodeCard — the ONE unified 4-digit code, shown to the
// customer on order detail + checkout success (pickup AND delivery).
// Delivery: tell the rider at the door. Pickup: tell the shop when
// collecting. Same code the manager web verifies (delivery_codes).
import React from 'react';
import { Text, View } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';

const STR = {
  deliveryCode: { en: 'Your delivery code', ur: 'آپ کا ڈیلیوری کوڈ' },
  pickupCode: { en: 'Your pickup code', ur: 'آپ کا پک اپ کوڈ' },
  deliveryHint: {
    en: 'Tell this code to the rider when your order arrives. He enters it to complete delivery.',
    ur: 'جب آرڈر پہنچے تو یہ کوڈ رائیڈر کو بتائیں۔ وہ اسے درج کر کے ڈیلیوری مکمل کرے گا۔',
  },
  pickupHint: {
    en: 'Tell this code at the shop when you collect your order. The manager enters it to complete pickup.',
    ur: 'آرڈر لیتے وقت دکان پر یہ کوڈ بتائیں۔ مینیجر اسے درج کر کے پک اپ مکمل کرے گا۔',
  },
};

export function DeliveryCodeCard({ code, pickup }: { code: string; pickup?: boolean }) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  return (
    <View
      style={{
        marginTop: 16, backgroundColor: c.card, borderRadius: 16, padding: 16,
        alignItems: 'center', borderWidth: 2, borderColor: c.accent, borderStyle: 'dashed',
      }}
    >
      <Text style={{ fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 13, color: c.textMuted }}>
        {t(pickup ? STR.pickupCode : STR.deliveryCode)}
      </Text>
      <Text
        selectable
        style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 36, letterSpacing: 8, color: c.text, marginTop: 4 }}
      >
        {code}
      </Text>
      <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 12, color: c.textMuted, textAlign: 'center', marginTop: 4 }}>
        {t(pickup ? STR.pickupHint : STR.deliveryHint)}
      </Text>
    </View>
  );
}
