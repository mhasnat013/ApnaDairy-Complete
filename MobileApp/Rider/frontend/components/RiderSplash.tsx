// RiderSplash — one slide of the 4-slide rider story (2026-12-14,
// screenshot standard): forest header (bottle logo + ApnaDairy + amber
// Rider pill, gloss, amber curve), big male rider picture with an info
// card overlay, bold title + subtitle on cream, milk glass/bowl art,
// progress dots, amber Next. Colours are theme tokens (dark = deep
// green); the info card shows only honest feature labels, never fake
// earnings/ratings numbers.
import React from 'react';
import { ImageSourcePropType, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppImage } from '@shared/components/common/AppImage';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { Logo } from '@shared/components/common/Logo';
import { Gloss } from '@rider/components/RiderChrome';
import { ZigzagDivider } from '@shared/components/common/ZigzagDivider';

// Side product pair rotates per slide (no repeated bottle+bowl).
const MILK_PAIRS = [
  [require('../../../frontend/assets/products/cow-milk.png'), require('../../../frontend/assets/products/yogurt.png')],
  [require('../../../frontend/assets/products/lassi.png'), require('../../../frontend/assets/products/cream.png')],
  [require('../../../frontend/assets/products/mixed-milk.png'), require('../../../frontend/assets/products/butter.png')],
  [require('../../../frontend/assets/products/buffalo-milk.png'), require('../../../frontend/assets/products/cheese.png')],
] as const;

export interface RiderSplashProps {
  image: ImageSourcePropType;
  imageLabel: string;
  headline: string;
  body: string;
  buttonLabel: string;
  onButton: () => void;
  dotIndex?: number;
  dotTotal?: number;
  skipLabel?: string;
  onSkip?: () => void;
  /** Amber pill under the title, slide 1 only ("Join as Rider"). */
  pillLabel?: string;
  /** Info card overlaying the picture: heading + checked rows. */
  cardTitle?: string;
  cardRows?: string[];
  cardIcon?: string;
}

export function RiderSplash(p: RiderSplashProps): React.JSX.Element {
  const { colors: c } = useTheme();
  const { isRTL, t } = useLanguage();
  const row = isRTL ? 'row-reverse' : 'row';
  const milkPair = MILK_PAIRS[Math.abs(p.dotIndex ?? 0) % MILK_PAIRS.length];
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.splashGreen }}>
      {/* Forest header: logo + brand + amber Rider pill + Skip */}
      <View style={{ backgroundColor: c.primary, overflow: 'hidden', paddingHorizontal: 16, paddingTop: 10, paddingBottom: 16, borderBottomWidth: 3, borderBottomColor: c.accent }}>
        <Gloss radius={0} />
        <View style={{ flexDirection: row, alignItems: 'center', gap: 8 }}>
          <View style={{ backgroundColor: c.white, borderRadius: 20, padding: 2 }}>
            <Logo size={36} />
          </View>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 19, color: c.white }}>
            Apna<Text style={{ color: c.accent }}>Dairy</Text>
          </Text>
          <View style={{ width: 1, height: 22, backgroundColor: 'rgba(255,255,255,0.35)', marginHorizontal: 2 }} />
          <View style={{ flexDirection: row, alignItems: 'center', gap: 5, backgroundColor: c.accent, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 }}>
            <Ionicons name="bicycle" size={16} color={c.primaryDeep} />
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: c.primaryDeep }}>
              {t({ en: 'Rider', ur: 'رائیڈر' })}
            </Text>
          </View>
          <View style={{ flex: 1 }} />
          {p.skipLabel && p.onSkip ? (
            <Pressable onPress={p.onSkip} accessibilityRole="button" hitSlop={10} style={{ paddingVertical: 8, paddingHorizontal: 6 }}>
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.white }}>{p.skipLabel}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Big picture + info card overlay */}
      <View style={{ overflow: 'hidden', backgroundColor: c.surface }}>
        <AppImage source={p.image} resizeMode="cover" accessibilityLabel={p.imageLabel} style={{ width: '100%', height: 300 }} />
        <Gloss radius={24} />
        {p.cardTitle ? (
          <View style={{ position: 'absolute', top: 14, right: isRTL ? undefined : 14, left: isRTL ? 14 : undefined, width: 196, backgroundColor: c.surface, borderRadius: 18, borderWidth: 1, borderColor: c.sectionBorder, padding: 14, shadowColor: c.primaryDeep, shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 6 }}>
            <View style={{ flexDirection: row, alignItems: 'center', gap: 7 }}>
              <Ionicons name={(p.cardIcon ?? 'shield-checkmark') as never} size={20} color={c.success} />
              <Text style={{ flex: 1, fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.text, textAlign: isRTL ? 'right' : 'left' }}>{p.cardTitle}</Text>
            </View>
            {(p.cardRows ?? []).map((r) => (
              <View key={r} style={{ flexDirection: row, alignItems: 'center', gap: 7, marginTop: 10 }}>
                <Ionicons name="checkmark-circle" size={17} color={c.success} />
                <Text style={{ flex: 1, fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, textAlign: isRTL ? 'right' : 'left' }}>{r}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>

      {/* Zigzag/wave divider into the deep-forest text panel
          (screenshot standard; white/chatTint on splashGreen). */}
      <View style={{ flex: 1, backgroundColor: c.splashGreen }}>
      <View style={{ marginTop: -18 }}>
        <ZigzagDivider color={c.splashGreen} accent={c.secondary} />
      </View>
      {/* Title, subtitle, milk art */}
      <View style={{ flex: 1, paddingHorizontal: 20, paddingTop: 14 }}>
        <View style={{ flexDirection: row, alignItems: 'flex-start', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 27, lineHeight: 33, color: c.white, textAlign: isRTL ? 'right' : 'left' }}>{p.headline}</Text>
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 15, lineHeight: 22, color: c.chatTint, marginTop: 8, textAlign: isRTL ? 'right' : 'left' }}>{p.body}</Text>
            {p.pillLabel ? (
              <View style={{ alignSelf: isRTL ? 'flex-end' : 'flex-start', flexDirection: row, alignItems: 'center', gap: 6, backgroundColor: c.secondary, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, marginTop: 14 }}>
                <Ionicons name="bicycle" size={17} color={c.primaryDeep} />
                <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: c.primaryDeep }}>{p.pillLabel}</Text>
              </View>
            ) : null}
          </View>
          <View style={{ alignItems: 'center', width: 84 }}>
            <AppImage source={milkPair[0]} resizeMode="contain" accessibilityLabel="Glass of milk" style={{ width: 62, height: 82 }} />
            <AppImage source={milkPair[1]} resizeMode="contain" accessibilityLabel="Bowl of yogurt" style={{ width: 78, height: 52, marginTop: -16 }} />
          </View>
        </View>
      </View>

      {/* Dots + amber Next */}
      <View style={{ paddingHorizontal: 20, paddingBottom: 28 }}>
        {p.dotTotal !== undefined && p.dotIndex !== undefined ? (
          <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginBottom: 16 }}>
            {Array.from({ length: p.dotTotal }, (_, i) => (
              <View key={i} style={{ height: 9, borderRadius: 5, marginHorizontal: 4, width: i === p.dotIndex ? 26 : 9, backgroundColor: i === p.dotIndex ? c.secondary : c.onDarkBorder }} />
            ))}
          </View>
        ) : null}
        <Pressable
          onPress={p.onButton}
          accessibilityRole="button"
          style={({ pressed }) => ({ height: 56, borderRadius: 16, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1, shadowColor: c.primaryDeep, shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 4 })}
        >
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 17, color: c.primaryDeep }}>{p.buttonLabel}</Text>
        </Pressable>
      </View>
      </View>
    </SafeAreaView>
  );
}
