// HomeHeroCard — RED discount banner for the customer home, in the
// video's style (crimson red + cream, like the 45% banner): one strong
// visual with a freshness badge and a single call to action. The badge
// text comes from real feed data (milk batches with an AI test today);
// when none was tested today it falls back to generic copy, never a
// made-up count.
//
// v4: the badge is amber (the v4 secondary accent) with dark forest
// text, an amber rule sits under the headline, and the CTA pill has
// depth (crimsonDeep bottom edge + shadow). The banner itself stays
// crimson — red is kept for the discount hero — and the cream text,
// white disc echo and white CTA pill are unchanged.
import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext';
import { useLanguage } from '../../i18n/LanguageContext';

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
    },
    // Echo of the video's big red circle: a soft translucent disc
    // tucked into the banner's top-right corner.
    disc: {
      position: 'absolute',
      top: -56,
      right: -56,
      width: 168,
      height: 168,
      borderRadius: 84,
      backgroundColor: '#ffffff',
      opacity: 0.08,
    },
    // v4: second disc in amber, echoing the secondary accent.
    discAmber: {
      position: 'absolute',
      bottom: -72,
      left: -48,
      width: 140,
      height: 140,
      borderRadius: 70,
      backgroundColor: c.accent,
      opacity: 0.22,
    },
    badge: {
      alignSelf: 'flex-start',
      backgroundColor: c.accent, // v4 amber badge — dark forest text reads on amber in both modes
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    badgeText: {
      fontSize: 12,
      color: c.primaryDeep,
      fontFamily: 'BricolageGrotesque_700Bold',
    },
    title: {
      fontSize: 22,
      color: c.surface,
      fontFamily: 'BricolageGrotesque_700Bold',
      marginTop: 12,
    },
    // v4: short amber rule under the headline.
    rule: { width: 48, height: 4, borderRadius: 2, backgroundColor: c.accent, marginTop: 10 },
    sub: {
      fontSize: 14,
      color: c.surface,
      fontFamily: 'BricolageGrotesque_400Regular',
      marginTop: 6,
      lineHeight: 20,
      opacity: 0.85,
    },
    cta: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      backgroundColor: '#ffffff', // brand pill — stays white in dark mode so crimson text keeps contrast
      borderRadius: 999,
      paddingHorizontal: 16,
      paddingVertical: 10,
      marginTop: 14,
      gap: 6,
      // v4 depth: crimsonDeep bottom edge + shadow under the white pill.
      borderBottomWidth: 3,
      borderBottomColor: c.crimsonDeep,
      shadowColor: '#000',
      shadowOpacity: 0.25,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 3 },
      elevation: 4,
    },
    ctaText: {
      fontSize: 14,
      color: c.crimson,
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
    <View style={s.card}>
      <View style={s.disc} />
      <View style={s.discAmber} />
      <View style={s.badge}>
        <Text style={s.badgeText}>{badge}</Text>
      </View>
      <Text style={s.title}>{title}</Text>
      <View style={s.rule} />
      <Text style={s.sub}>{t(STR.sub)}</Text>
      <Pressable style={s.cta} onPress={onShopPress}>
        <Text style={s.ctaText}>{t(STR.cta)}</Text>
        <Ionicons name="arrow-forward" size={16} color={c.crimson} />
      </Pressable>
    </View>
  );
}
