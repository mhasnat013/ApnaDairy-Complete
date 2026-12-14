// Post-delivery rating: 5 stars over the existing
// POST /rider/deliveries/{id}/rate endpoint. Callers show this only for
// delivered orders; the backend rejects earlier ratings with 422, so a
// stray tap never rates an active delivery. No card wrapper — the caller
// provides the Card.
import { showPopup } from '@shared/components/common/Popup';
import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { rateDelivery } from '@customer/services/riderService';
import { AppButton } from '@shared/components/common/AppButton';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { friendlyErrorMessage } from '@shared/components/common/ErrorPopup';

const STR = {
  question: { en: 'How was your delivery?', ur: 'آپ کی ڈیلیوری کیسی رہی؟' },
  thanks: { en: 'Thanks for your rating.', ur: 'آپ کی رائے کا شکریہ۔' },
  submit: { en: 'Submit rating', ur: 'رائے بھیجیں' },
  submitting: { en: 'Submitting…', ur: 'بھیجا جا رہا ہے…' },
  failed: { en: 'Rating failed', ur: 'رائے بھیجنے میں ناکامی' },
  tryAgain: { en: 'Please try again.', ur: 'براہ کرم دوبارہ کوشش کریں۔' },
};

export function RateDelivery({ deliveryId }: { deliveryId: string }): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [rating, setRating] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);

  const submit = async () => {
    if (rating < 1 || rating > 5 || sending) return;
    setSending(true);
    try {
      await rateDelivery(deliveryId, rating);
      setSubmitted(true);
    } catch (e) {
      showPopup(t(STR.failed), friendlyErrorMessage(e, t(STR.tryAgain)));
    } finally {
      setSending(false);
    }
  };

  if (submitted) {
    return (
      <Text style={{ fontSize: 15, color: c.text }}>{t(STR.thanks)}</Text>
    );
  }

  return (
    <View>
      <Text style={{ fontSize: 15, color: c.text, marginBottom: 12 }}>
        {t(STR.question)}
      </Text>
      <View style={{ flexDirection: 'row', columnGap: 8 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <TouchableOpacity
            key={n}
            onPress={() => setRating(n)}
            accessibilityLabel={`Rate ${n} out of 5`}
            style={{
              width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
              backgroundColor: n <= rating ? c.accent : c.surfaceAlt,
              borderWidth: 1, borderColor: c.accent,
            }}
          >
            {/* dark star on yellow fill (4.59:1); accentText fails in dark mode */}
            <Text style={{ fontSize: 20, color: n <= rating ? c.primaryDeep : c.textMuted }}>★</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={{ marginTop: 16 }}>
        {/* Submit uses the yellow deal CTA variant. */}
        <AppButton
          label={sending ? t(STR.submitting) : t(STR.submit)}
          variant="red"
          onPress={submit}
          loading={sending}
          disabled={rating === 0}
        />
      </View>
    </View>
  );
}
