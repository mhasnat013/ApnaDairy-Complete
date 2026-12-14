// AiMilkReading — the sale-time IoT test result for one milk product.
//
// The reading comes from the customer API's ai_reading field (latest
// accepted milk_collections row for the product's area manager +
// milk_type). It is shown ONLY for milk: byproducts are never
// IoT-tested and never render this component (callers gate on
// category === 'milk').
//
// Two variants share one source of truth:
// - 'line': one compact line for the marketplace list card.
// - 'card': the full result for the product detail screen (grade,
//   freshness score, AI price per litre, temperature / pH / EC / TDS,
//   spoilage and added-water risk, tested time).
// When a milk product has no accepted test yet, both variants say so
// plainly instead of inventing a result. This display never sells:
// no buy/order action lives here.
import React from 'react';
import { Text, View } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import type { AiReading } from '@customer/types/customerModels';

const STR = {
  aiTested: { en: 'AI tested', ur: 'AI سے جانچا گیا' },
  aiTestUnavailable: { en: 'AI test: Not available yet', ur: 'AI ٹیسٹ: ابھی دستیاب نہیں' },
  freshness: { en: 'Freshness', ur: 'تازگی' },
  aiMilkTest: { en: 'AI milk test', ur: 'AI دودھ ٹیسٹ' },
  noResult: {
    en: 'No AI test result for this milk yet.',
    ur: 'اس دودھ کا ابھی کوئی AI ٹیسٹ نتیجہ نہیں ہے۔',
  },
  grade: { en: 'grade', ur: 'درجہ' },
  premium: { en: 'Premium', ur: 'پریمیم' },
  fresh: { en: 'Fresh', ur: 'تازہ' },
  standard: { en: 'Standard', ur: 'معیاری' },
  aiPrice: { en: 'AI price', ur: 'AI قیمت' },
  perLitre: { en: '/ litre', ur: '/ لیٹر' },
  aiShelfLife: { en: 'AI shelf life', ur: 'AI شیلف لائف' },
  hours: { en: 'hours', ur: 'گھنٹے' },
  temperature: { en: 'Temperature', ur: 'درجہ حرارت' },
  ph: { en: 'pH', ur: 'پی ایچ' },
  ec: { en: 'EC', ur: 'ای سی' },
  tds: { en: 'TDS', ur: 'ٹی ڈی ایس' },
  spoilageRisk: { en: 'Spoilage risk', ur: 'خراب ہونے کا خطرہ' },
  addedWaterChance: { en: 'Chance of added water', ur: 'ملاوٹ شدہ پانی کا امکان' },
  addedWaterRisk: { en: 'Added water risk', ur: 'ملاوٹ شدہ پانی کا خطرہ' },
  tested: { en: 'Tested', ur: 'جانچا گیا' },
  device: { en: 'Device', ur: 'ڈیوائس' },
  low: { en: 'Low', ur: 'کم' },
  medium: { en: 'Medium', ur: 'درمیانہ' },
  high: { en: 'High', ur: 'زیادہ' },
};

// Sale grades from the web side (gradeLabel): premium = Premium,
// fresh = Fresh, standard = Standard.
const GRADE_KEYS: Record<string, 'premium' | 'fresh' | 'standard'> = {
  premium: 'premium',
  fresh: 'fresh',
  standard: 'standard',
};

function formatNumber(value: number | null | undefined, digits: number): string | null {
  if (value == null || !Number.isFinite(Number(value))) return null;
  return Number(value).toFixed(digits);
}

function formatTestedAt(testedAt: string | null | undefined): string | null {
  if (!testedAt) return null;
  const d = new Date(testedAt);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AiMilkReading({
  reading,
  variant,
}: {
  reading: AiReading | null | undefined;
  variant: 'line' | 'card';
}): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const gradeKey = GRADE_KEYS[(reading?.grade ?? '').trim().toLowerCase()];
  const grade = gradeKey ? t(STR[gradeKey]) : (reading?.grade ?? null);

  if (variant === 'line') {
    if (!reading) {
      return (
        <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 12, color: c.textMuted, marginTop: 2 }}>
          {t(STR.aiTestUnavailable)}
        </Text>
      );
    }
    const parts = [t(STR.aiTested)];
    if (reading.freshness_score != null) parts.push(`${t(STR.freshness)} ${Math.round(reading.freshness_score)}/100`);
    if (grade) parts.push(grade);
    return (
      <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 12, color: c.textMuted, marginTop: 2 }}>
        {parts.join(' · ')}
      </Text>
    );
  }

  // Full card for the product detail screen.
  const temp = formatNumber(reading?.temperature_c, 1);
  const ph = formatNumber(reading?.ph, 2);
  const ec = formatNumber(reading?.ec_ms, 2);
  const tds = reading?.tds_ppm != null && Number.isFinite(Number(reading.tds_ppm))
    ? String(Math.round(Number(reading.tds_ppm)))
    : null;
  const testedAt = formatTestedAt(reading?.tested_at);
  const testedLine = [
    testedAt ? `${t(STR.tested)} ${testedAt}` : null,
    reading?.device_serial ? `${t(STR.device)} ${reading.device_serial}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const riskKey = (reading?.adulteration_risk ?? '').trim().toLowerCase();
  const waterRisk =
    riskKey === 'low' ? t(STR.low) : riskKey === 'medium' ? t(STR.medium) : riskKey === 'high' ? t(STR.high) : reading?.adulteration_risk ?? null;
  // Grade chip: tint background + strong text (readable on light and true-black dark).
  const gradeChip =
    gradeKey === 'premium' || gradeKey === 'fresh'
      ? { bg: c.successTint, text: c.success }
      : gradeKey === 'standard'
        ? { bg: c.amberTint, text: c.amberDark }
        : { bg: c.surfaceAlt, text: c.textMuted };

  const ReadingRow = ({ label, value }: { label: string; value: string }) => (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'baseline',
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderBottomColor: c.line,
      }}
    >
      <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted }}>{label}</Text>
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.text }}>{value}</Text>
    </View>
  );

  return (
    <View
      style={{
        backgroundColor: c.card,
        borderRadius: 20,
        padding: 16,
        marginTop: 16,
        borderWidth: 1,
        borderColor: c.border,
        shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8,
        shadowOffset: { width: 0, height: 2 }, elevation: 2,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 18, color: c.text }}>{t(STR.aiMilkTest)}</Text>
        {grade ? (
          <View style={{ backgroundColor: gradeChip.bg, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 }}>
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 12, color: gradeChip.text }}>
              {grade} {t(STR.grade)}
            </Text>
          </View>
        ) : null}
      </View>

      {!reading ? (
        <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 8, lineHeight: 21 }}>
          {t(STR.noResult)}
        </Text>
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
            {reading.freshness_score != null ? (
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: c.success }}>
                {t(STR.freshness)} {Math.round(reading.freshness_score)}/100
              </Text>
            ) : null}
            {reading.model_quality ? (
              <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted }}>
                · {reading.model_quality}
              </Text>
            ) : null}
          </View>
          {reading.ai_price_per_l != null ? (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 4 }}>
              {t(STR.aiPrice)}: Rs {Number(reading.ai_price_per_l).toLocaleString('en-PK')} {t(STR.perLitre)}
            </Text>
          ) : null}
          {reading.freshness_hours != null ? (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 4 }}>
              {t(STR.aiShelfLife)}: {Number(reading.freshness_hours).toFixed(1)} {t(STR.hours)}
            </Text>
          ) : null}

          <View style={{ marginTop: 8 }}>
            {temp != null ? <ReadingRow label={t(STR.temperature)} value={`${temp} °C`} /> : null}
            {ph != null ? <ReadingRow label={t(STR.ph)} value={ph} /> : null}
            {ec != null ? <ReadingRow label={t(STR.ec)} value={`${ec} mS/cm`} /> : null}
            {tds != null ? <ReadingRow label={t(STR.tds)} value={`${tds} ppm`} /> : null}
          </View>

          {reading.spoilage_pct != null || waterRisk ? (
            <View style={{ marginTop: 10 }}>
              {reading.spoilage_pct != null ? (
                <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted }}>
                  {t(STR.spoilageRisk)}: {Number(reading.spoilage_pct).toFixed(1)}%
                  {reading.water_pct != null ? ` · ${t(STR.addedWaterChance)}: ${Number(reading.water_pct).toFixed(1)}%` : ''}
                </Text>
              ) : null}
              {waterRisk ? (
                <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginTop: 2 }}>
                  {t(STR.addedWaterRisk)}: {waterRisk}
                </Text>
              ) : null}
            </View>
          ) : null}

          {testedLine ? (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 12, color: c.textMuted, marginTop: 10 }}>
              {testedLine}
            </Text>
          ) : null}
        </>
      )}
    </View>
  );
}
