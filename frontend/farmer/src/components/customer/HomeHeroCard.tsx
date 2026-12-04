// HomeHeroCard — green-gradient banner for the customer home: one strong
// visual with a freshness badge and a single call to action. The badge
// text comes from real feed data (milk batches with an AI test today);
// when none was tested today it falls back to generic copy, never a
// made-up count.
import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext';
import { useGradient } from '../../theme/gradient';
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
    },
    badge: {
      alignSelf: 'flex-start',
      backgroundColor: c.accent,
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
      color: c.chatTint,
      fontFamily: 'BricolageGrotesque_700Bold',
      marginTop: 12,
    },
    sub: {
      fontSize: 14,
      color: c.chatTint,
      fontFamily: 'BricolageGrotesque_400Regular',
      marginTop: 6,
      lineHeight: 20,
      opacity: 0.85,
    },
    cta: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      backgroundColor: c.accent,
      borderRadius: 999,
      paddingHorizontal: 16,
      paddingVertical: 10,
      marginTop: 14,
      gap: 6,
    },
    ctaText: {
      fontSize: 14,
      color: c.primaryDeep,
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
  const gradient = useGradient();
  const count = Number.isFinite(testedToday) && testedToday > 0 ? Math.floor(testedToday) : 0;
  const badge =
    count > 0
      ? lang === 'ur'
        ? `آج ${count} ${count === 1 ? 'بیچ' : 'بیچ'} AI سے جانچے گئے`
        : `${count} ${count === 1 ? 'batch' : 'batches'} AI-tested today`
      : t(STR.testedGeneric);
  const title = count > 0 ? t(STR.titleToday) : t(STR.titleGeneric);
  return (
    <View style={[s.card, gradient]}>
      <View style={s.badge}>
        <Text style={s.badgeText}>{badge}</Text>
      </View>
      <Text style={s.title}>{title}</Text>
      <Text style={s.sub}>{t(STR.sub)}</Text>
      <Pressable style={s.cta} onPress={onShopPress}>
        <Text style={s.ctaText}>{t(STR.cta)}</Text>
        <Ionicons name="arrow-forward" size={16} color={c.primaryDeep} />
      </Pressable>
    </View>
  );
}
