// HomeHeroCard — Google-yellow discount banner for the customer home:
// one strong visual with a freshness badge and a single call to action.
// The badge text comes from real feed data (milk batches with an AI
// test today); when none was tested today it falls back to generic
// copy, never a made-up count.
//
// The badge is deep blue with white text (7.85:1; a yellow badge would
// vanish on the yellow banner), ALL banner text is primaryDeep
// (4.59:1 on #e2a93b) — white on yellow is 1.9:1 and must never be
// used — and the CTA is a fillBlue button with a white label (4.51:1),
// never a plain white pill.
import React from 'react';
import { View, Text, Pressable, StyleSheet, Image } from 'react-native';
const MILK_GLASS = require('../../../frontend/assets/products/cow-milk.png');
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';

const STR = {
  testedToday: { en: 'AI-tested today', ur: 'آج AI سے جانچا ہوا' },
  testedGeneric: { en: 'AI-tested fresh milk', ur: 'AI سے جانچا ہوا تازہ دودھ' },
  titleToday: { en: 'Fresh milk, AI-tested today', ur: 'تازہ دودھ، آج AI سے جانچا ہوا' },
  titleGeneric: { en: 'Fresh milk, AI-tested', ur: 'تازہ دودھ، AI سے جانچا ہوا' },
  sub: {
    en: 'Pure milk from nearby shops, checked before it reaches you.',
    ur: 'قریبی دکانوں سے خالص دودھ، آپ تک پہنچنے سے پہلے جانچا ہوا۔',
  },
  cta: { en: 'Shop fresh milk', ur: 'تازہ دودھ خریدیں' },
};

interface Props {
  testedToday: number;
  onShopPress: () => void;
}

type Palette = ReturnType<typeof useTheme>['colors'];
const makeStyles = (c: Palette) =>
  StyleSheet.create({
    card: {
      borderRadius: 20,
      padding: 18,
      marginHorizontal: 20,
      marginTop: 16,
      backgroundColor: c.crimson,
      overflow: 'hidden',
      // The hero is a Home section — translucent Google-blue border,
      // same as every Home section.
      borderWidth: 1,
      borderColor: c.sectionBorder,
    },
    // Soft translucent disc
    // tucked into the banner's top-right corner.
    disc: {
      position: 'absolute',
      top: -56,
      right: -56,
      width: 168,
      height: 168,
      borderRadius: 84,
      backgroundColor: c.white,
      opacity: 0.08,
    },
    // Second disc in Google red, echoing the logo hues.
    discRed: {
      position: 'absolute',
      bottom: -72,
      left: -48,
      width: 140,
      height: 140,
      borderRadius: 70,
      backgroundColor: c.gRed,
      opacity: 0.15,
    },
    badge: {
      alignSelf: 'flex-start',
      backgroundColor: c.primaryDeep, // deep-blue badge; white text 7.85:1
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    badgeText: {
      fontSize: 12,
      color: c.white,
      fontFamily: 'BricolageGrotesque_700Bold',
    },
    title: {
      fontSize: 22,
      color: c.primaryDeep, // dark on the yellow banner (4.59:1); white on yellow is 1.9:1
      fontFamily: 'BricolageGrotesque_700Bold',
      marginTop: 12,
    },
    // Short deep-blue rule under the headline (yellow would vanish on yellow).
    rule: { width: 48, height: 4, borderRadius: 2, backgroundColor: c.primaryDeep, marginTop: 10 },
    sub: {
      fontSize: 14,
      color: c.primaryDeep, // dark on the yellow banner (4.59:1, no opacity — it would drop below 4.5:1)
      fontFamily: 'BricolageGrotesque_400Regular',
      marginTop: 6,
      lineHeight: 20,
    },
    cta: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      backgroundColor: c.primary, // forest CTA on the yellow banner; white label 4.51:1, no white pill
      borderRadius: 8,
      paddingHorizontal: 16,
      paddingVertical: 10,
      marginTop: 14,
      gap: 6,
      // Depth: crimsonDeep bottom edge + shadow under the CTA.
      borderBottomWidth: 3,
      borderBottomColor: c.primaryDeep,
      shadowColor: '#000',
      shadowOpacity: 0.25,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 3 },
      elevation: 4,
    },
    milkImg: { position: 'absolute', right: 0, top: 0, bottom: 0, width: '42%', opacity: 0.95 },
    gloss: { position: 'absolute', top: 0, left: 0, right: 0, height: '42%', backgroundColor: c.gloss },
    content: { maxWidth: '64%' },
    dots: { flexDirection: 'row', gap: 5, marginTop: 12 },
    dot: { width: 9, height: 9, borderRadius: 5 },
    ctaText: {
      fontSize: 14,
      color: c.white, // white on fillBlue (4.51:1)
      fontFamily: 'BricolageGrotesque_700Bold',
    },
  });

/** Hero banner: headline + badge + Shop fresh milk. The headline only
 *  claims "today" when at least one batch was AI-tested today; with
 *  none tested it falls back to a generic headline, like the badge. */
export function HomeHeroCard({ testedToday, onShopPress }: Props) {
  const { colors: c } = useTheme();
  const { t, lang } = useLanguage();
  const s = makeStyles(c);
  const count = Number.isFinite(testedToday) && testedToday > 0 ? Math.floor(testedToday) : 0;
  const badge =
    count > 0
      ? lang === 'ur'
        ? `آج ${count} ${count === 1 ? 'بیچ' : 'بیچ'} AI سے جانچے گئے`
        : `${count} ${count === 1 ? 'batch' : 'batches'} AI-tested today`
      : t(STR.testedGeneric);
  const title = count > 0 ? t(STR.titleToday) : t(STR.titleGeneric);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onShopPress}
      style={({ pressed }) => [s.card, pressed && { opacity: 0.92 }]}
    >
      <Image source={MILK_GLASS} style={s.milkImg} resizeMode="cover" accessibilityLabel="Glass bottle of fresh milk" />
      <View style={s.gloss} />
      <View style={s.content}>
      <View style={s.badge}>
        <Text style={s.badgeText}>{badge}</Text>
      </View>
      <Text style={s.title}>{title}</Text>
      <View style={s.rule} />
      <Text style={s.sub}>{t(STR.sub)}</Text>
      <View style={[s.cta]}>
        <Text style={s.ctaText}>{t(STR.cta)}</Text>
        <Ionicons name="arrow-forward" size={16} color={c.white} />
      </View>
      <View style={s.dots}>
        {[c.gBlue, c.gRed, c.gYellow, c.gGreen].map((d) => <View key={d} style={[s.dot, { backgroundColor: d }]} />)}
      </View>
      </View>
    </Pressable>
  );
}
