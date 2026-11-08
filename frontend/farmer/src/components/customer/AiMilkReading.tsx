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
import { colors } from '../../theme/colors';
import type { AiReading } from '../../types/customerModels';

// Sale grades from the web side (gradeLabel): premium = Premium,
// fresh = Fresh, standard = Standard.
const GRADE_LABELS: Record<string, string> = {
  premium: 'Premium',
  fresh: 'Fresh',
  standard: 'Standard',
};

function gradeLabel(grade: string | null | undefined): string | null {
  if (!grade) return null;
  return GRADE_LABELS[grade.trim().toLowerCase()] ?? grade;
}

// Grade badge color: premium = forest, fresh = green, standard = amber.
function gradeBadgeBg(grade: string | null | undefined): string {
  const g = (grade ?? '').trim().toLowerCase();
  if (g === 'premium') return colors.forest;
  if (g === 'fresh') return colors.success;
  if (g === 'standard') return colors.amber;
  return colors.sage;
}

function gradeBadgeTextColor(grade: string | null | undefined): string {
  return (grade ?? '').trim().toLowerCase() === 'standard' ? colors.ink : colors.cream;
}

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

function riskLabel(risk: string | null | undefined): string | null {
  if (!risk) return null;
  const r = risk.trim().toLowerCase();
  if (r === 'low' || r === 'medium' || r === 'high') {
    return r.charAt(0).toUpperCase() + r.slice(1);
  }
  return risk;
}

function ReadingRow({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'baseline',
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderBottomColor: colors.line,
      }}
    >
      <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: colors.sage }}>{label}</Text>
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: colors.ink }}>{value}</Text>
    </View>
  );
}

export function AiMilkReading({
  reading,
  variant,
}: {
  reading: AiReading | null | undefined;
  variant: 'line' | 'card';
}): React.JSX.Element {
  const grade = gradeLabel(reading?.grade);

  if (variant === 'line') {
    if (!reading) {
      return (
        <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 12, color: colors.sage, marginTop: 2 }}>
          AI test: Not available yet
        </Text>
      );
    }
    const parts = ['AI tested'];
    if (reading.freshness_score != null) parts.push(`Freshness ${Math.round(reading.freshness_score)}/100`);
    if (grade) parts.push(grade);
    return (
      <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 12, color: colors.sage, marginTop: 2 }}>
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
    testedAt ? `Tested ${testedAt}` : null,
    reading?.device_serial ? `Device ${reading.device_serial}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const waterRisk = riskLabel(reading?.adulteration_risk);

  return (
    <View
      style={{
        backgroundColor: colors.ivory,
        borderRadius: 20,
        padding: 16,
        marginTop: 16,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 16, color: colors.ink }}>AI milk test</Text>
        {grade ? (
          <View style={{ backgroundColor: gradeBadgeBg(reading?.grade), borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 }}>
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 12, color: gradeBadgeTextColor(reading?.grade) }}>
              {grade} grade
            </Text>
          </View>
        ) : null}
      </View>

      {!reading ? (
        <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: colors.sage, marginTop: 8, lineHeight: 21 }}>
          No AI test result for this milk yet.
        </Text>
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
            {reading.freshness_score != null ? (
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: colors.forest }}>
                Freshness {Math.round(reading.freshness_score)}/100
              </Text>
            ) : null}
            {reading.model_quality ? (
              <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: colors.sage }}>
                · {reading.model_quality}
              </Text>
            ) : null}
          </View>
          {reading.ai_price_per_l != null ? (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: colors.sage, marginTop: 4 }}>
              AI price: Rs {Number(reading.ai_price_per_l).toLocaleString('en-PK')} / litre
            </Text>
          ) : null}
          {reading.freshness_hours != null ? (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: colors.sage, marginTop: 4 }}>
              AI shelf life: {Number(reading.freshness_hours).toFixed(1)} hours
            </Text>
          ) : null}

          <View style={{ marginTop: 8 }}>
            {temp != null ? <ReadingRow label="Temperature" value={`${temp} °C`} /> : null}
            {ph != null ? <ReadingRow label="pH" value={ph} /> : null}
            {ec != null ? <ReadingRow label="EC" value={`${ec} mS/cm`} /> : null}
            {tds != null ? <ReadingRow label="TDS" value={`${tds} ppm`} /> : null}
          </View>

          {reading.spoilage_pct != null || waterRisk ? (
            <View style={{ marginTop: 10 }}>
              {reading.spoilage_pct != null ? (
                <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: colors.sage }}>
                  Spoilage risk: {Number(reading.spoilage_pct).toFixed(1)}%
                  {reading.water_pct != null ? ` · Chance of added water: ${Number(reading.water_pct).toFixed(1)}%` : ''}
                </Text>
              ) : null}
              {waterRisk ? (
                <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: colors.sage, marginTop: 2 }}>
                  Added water risk: {waterRisk}
                </Text>
              ) : null}
            </View>
          ) : null}

          {testedLine ? (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 12, color: colors.sage, marginTop: 10 }}>
              {testedLine}
            </Text>
          ) : null}
        </>
      )}
    </View>
  );
}
