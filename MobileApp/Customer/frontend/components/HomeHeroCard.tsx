// HomeHeroCard — screenshot hero: dairy bottle artwork right,
// "Fresh milk, AI-tested", amber Shop now, IoT/Hygienic/Farm-fresh
// badges, on a light-burgundy gloss background with a rotated
// "IoT • ApnaDairy Tested Verified" stamp.
// "today" only claimed when a real batch was AI-tested today.
//
// Picture fix: this used React Native's built-in Image with the
// 1920x1280 / 2.6 MB cow-milk.png — RN decodes it at full size and
// Android left the hero's right side blank (same bug AppImage was
// built for; see @shared/components/common/AppImage). Now it renders
// through AppImage (expo-image/Glide, downsamples to view size) with
// the bundled transparent ApnaDairy bottle artwork
// (frontend/assets/boot-bottle-v123.png), so the burgundy gloss shows
// through around the bottle instead of an opaque photo rectangle.
import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { AppImage, registerPictureUrl } from '@shared/components/common/AppImage';
import { FadeSlideIn, Pulse } from '@shared/components/common/Animated';
const HERO = registerPictureUrl(
  require('../../../frontend/assets/card-buffalo-farm-v123.png'),
  'https://apnadairy-mobile-web.vercel.app/pictures/card-buffalo-farm-v123.png',
);
const STR = {
  titleToday: { en: 'Fresh milk,\ntested today', ur: 'تازہ دودھ،\nآج جانچا ہوا' },
  titleGeneric: { en: 'Fresh milk,\nAI-tested', ur: 'تازہ دودھ،\nAI سے جانچا ہوا' },
  cta: { en: 'Shop now', ur: 'ابھی خریدیں' },
  iot: { en: 'IoT tested', ur: 'IoT جانچ' },
  hygienic: { en: 'Hygienic', ur: 'صاف ستھرا' },
  farmFresh: { en: 'Farm fresh', ur: 'فارم تازہ' },
  stampBrand: { en: 'ApnaDairy', ur: 'ApnaDairy' },
  stampLine: { en: 'TESTED ✓ VERIFIED', ur: 'جانچا ہوا ✓ تصدیق شدہ' },
};
// Light burgundy gloss (dark mode: deeper burgundy, same family).
// White title on the lightest stop #b04a5e is 5.3:1; cream badge text
// #fff3d6 is 4.8:1 there and higher toward the darker end. Amber is
// only a fill/border here, never small text on burgundy.
const BURGUNDY = {
  light: { stops: ['#b04a5e', '#8e2a3c', '#6d2136'], solid: '#8e2a3c' },
  dark: { stops: ['#7f1d2d', '#5c1a2a', '#3d0f1c'], solid: '#5c1a2a' },
} as const;
type Palette = ReturnType<typeof useTheme>['colors'];
const makeStyles = (c: Palette, dark: boolean) => {
  const burg = dark ? BURGUNDY.dark : BURGUNDY.light;
  // Web gets a real CSS gradient; native gets the solid mid-stop plus
  // the gloss overlays below (same pattern as @shared/theme/gradient).
  const bg: ViewStyle =
    Platform.OS === 'web'
      ? ({ backgroundImage: `linear-gradient(135deg, ${burg.stops[0]} 0%, ${burg.stops[1]} 55%, ${burg.stops[2]} 100%)` } as unknown as ViewStyle)
      : { backgroundColor: burg.solid };
  return StyleSheet.create({
    card: { borderRadius: 20, marginHorizontal: 16, marginTop: 14, overflow: 'hidden', borderWidth: 1, borderColor: c.accent, minHeight: 184, shadowColor: burg.stops[2], shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4, ...bg },
    // Gloss/shine: soft top light + one diagonal shine band.
    glossTop: { position: 'absolute', top: 0, left: 0, right: 0, height: '45%', backgroundColor: 'rgba(255,255,255,0.14)' },
    glossBand: { position: 'absolute', top: -40, right: '18%', width: 70, height: 320, backgroundColor: 'rgba(255,255,255,0.10)', transform: [{ rotate: '24deg' }] },
    // Pale disc behind the bottle so the white bottle pops on burgundy.
    disc: { position: 'absolute', right: 14, top: 18, width: 132, height: 132, borderRadius: 66, backgroundColor: 'rgba(255,243,214,0.22)', borderWidth: 1, borderColor: 'rgba(255,243,214,0.35)' },
    img: { position: 'absolute', right: 10, top: 12, bottom: 52, width: '38%', borderRadius: 16, borderWidth: 2, borderColor: 'rgba(255,243,214,0.65)' },
    content: { padding: 18, maxWidth: '60%' },
    title: { fontSize: 25, lineHeight: 30, color: '#ffffff', fontFamily: 'BricolageGrotesque_700Bold' },
    cta: { alignSelf: 'flex-start', backgroundColor: c.accent, borderRadius: 10, paddingHorizontal: 20, paddingVertical: 10, marginTop: 14, borderBottomWidth: 3, borderBottomColor: c.crimsonDeep },
    ctaText: { fontSize: 14, color: c.onSecondary, fontFamily: 'BricolageGrotesque_700Bold' },
    badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14, maxWidth: '100%' },
    badge: { alignItems: 'center', gap: 2, flexShrink: 1, minWidth: 0 },
    badgeText: { fontSize: 9, color: '#fff3d6', fontFamily: 'BricolageGrotesque_600SemiBold' },
    // Rotated verification stamp, bottom-right over the bottle base.
    stamp: { position: 'absolute', right: 10, bottom: 10, transform: [{ rotate: '-10deg' }], borderWidth: 2, borderColor: c.accent, borderStyle: 'dashed', borderRadius: 10, backgroundColor: 'rgba(61,15,28,0.82)', paddingHorizontal: 8, paddingVertical: 5, alignItems: 'center' },
    stampInner: { borderWidth: 1, borderColor: 'rgba(255,243,214,0.65)', borderRadius: 7, paddingHorizontal: 7, paddingVertical: 3, alignItems: 'center' },
    stampIot: { fontSize: 11, letterSpacing: 1.5, color: '#ffd166', fontFamily: 'BricolageGrotesque_700Bold' },
    stampBrand: { fontSize: 12, color: '#ffffff', fontFamily: 'BricolageGrotesque_700Bold' },
    // No letterSpacing here: it breaks Urdu letter joining in RN.
    stampLine: { fontSize: 8, color: '#fff3d6', fontFamily: 'BricolageGrotesque_700Bold' },
  });
};
export function HomeHeroCard({ testedToday, onShopPress }: { testedToday: number; onShopPress: () => void }) {
  const { colors: c, dark } = useTheme(); const { t } = useLanguage(); const s = makeStyles(c, dark);
  const count = Number.isFinite(testedToday) && testedToday > 0 ? Math.floor(testedToday) : 0;
  const badges = [{ icon: 'wifi-outline', label: t(STR.iot) }, { icon: 'shield-checkmark-outline', label: t(STR.hygienic) }, { icon: 'leaf-outline', label: t(STR.farmFresh) }] as const;
  return (
    <FadeSlideIn>
    <Pressable accessibilityRole="button" onPress={onShopPress} style={({ pressed }) => [s.card, pressed && { opacity: 0.92 }]}>
      <View style={s.glossTop} />
      <View style={s.glossBand} />
      <View style={s.disc} />
      <AppImage source={HERO} style={s.img} resizeMode="cover" accessibilityLabel="Farmer feeding buffaloes at a dairy farm" />
      <View style={s.content}>
        <Text style={s.title}>{count > 0 ? t(STR.titleToday) : t(STR.titleGeneric)}</Text>
        <View style={s.cta}><Text style={s.ctaText}>{t(STR.cta)}</Text></View>
        <View style={s.badges}>
          {badges.map(b => (<View key={b.label} style={s.badge}><Ionicons name={b.icon} size={16} color="#ffd166" /><Text style={s.badgeText}>{b.label}</Text></View>))}
        </View>
      </View>
      <Pulse style={{ position: 'absolute', right: 10, bottom: 10 }}><View style={[s.stamp, { position: 'relative', right: 0, bottom: 0 }]} accessibilityLabel={`IoT ${t(STR.stampBrand)} ${t(STR.stampLine)}`}>
        <View style={s.stampInner}>
          <Text style={s.stampIot}>IoT</Text>
          <Text style={s.stampBrand}>{t(STR.stampBrand)}</Text>
          <Text style={s.stampLine}>{t(STR.stampLine)}</Text>
        </View>
      </View></Pulse>
    </Pressable>
    </FadeSlideIn>
  );
}
