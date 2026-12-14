// Aqsa web parity: the ONE AI decision for a tested milk sale.
// accept / process soon / hold / retest / reject — computed by the backend
// from the real stored test result (freshness score + risks). This file
// only labels it (EN + Urdu); it never invents a decision.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import type { AiDecision } from '@farmer/types/farmerModels';

const STR: Record<AiDecision, { en: string; ur: string; hint: { en: string; ur: string } }> = {
  accept: {
    en: 'AI decision: Accept',
    ur: 'اے آئی فیصلہ: قبول کریں',
    hint: { en: 'Milk quality is good.', ur: 'دودھ کا معیار اچھا ہے۔' },
  },
  process_soon: {
    en: 'AI decision: Process soon',
    ur: 'اے آئی فیصلہ: جلد استعمال کریں',
    hint: { en: 'Use this milk soon; freshness is falling.', ur: 'یہ دودھ جلد استعمال کریں؛ تازگی کم ہو رہی ہے۔' },
  },
  hold: {
    en: 'AI decision: Hold',
    ur: 'اے آئی فیصلہ: روکیں',
    hint: { en: 'Keep it cold and let the manager check again.', ur: 'اسے ٹھنڈا رکھیں اور مینیجر سے دوبارہ جانچ کروائیں۔' },
  },
  retest: {
    en: 'AI decision: Retest',
    ur: 'اے آئی فیصلہ: دوبارہ جانچ',
    hint: { en: 'The result is not clear — a retest is needed.', ur: 'نتیجہ واضح نہیں — دوبارہ جانچ ضروری ہے۔' },
  },
  reject: {
    en: 'AI decision: Reject',
    ur: 'اے آئی فیصلہ: مسترد کریں',
    hint: { en: 'This milk should not be sold.', ur: 'یہ دودھ فروخت نہیں ہونا چاہیے۔' },
  },
};

/** EN/UR label for a decision (for list rows). */
export function aiDecisionLabel(
  d: AiDecision,
  t: (e: { en: string; ur: string }) => string,
): string {
  return t(STR[d]);
}

/** Full-width decision banner. Renders nothing before the milk is tested. */
export function AiDecisionBanner({ decision }: { decision?: AiDecision | null }) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  if (!decision) return null;
  const fill =
    decision === 'accept'
      ? c.fillGreen
      : decision === 'reject'
        ? c.fillRed
        : decision === 'process_soon'
          ? c.fillBlue
          : c.crimsonDeep;
  return (
    <View style={[styles.banner, { backgroundColor: fill }]}>
      <Text style={[styles.title, { color: c.white }]}>{t(STR[decision])}</Text>
      <Text style={[styles.hint, { color: c.white }]}>{t(STR[decision].hint)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { borderRadius: 16, paddingHorizontal: 16, paddingVertical: 14 },
  title: { fontSize: 19, fontFamily: 'BricolageGrotesque_800ExtraBold' },
  hint: { fontSize: 14, fontFamily: 'BricolageGrotesque_600SemiBold', marginTop: 4 },
});
