// Category-first front screen — v1.0.8: rounded forest header (bottle
// logo + bubble-style ApnaDairy + tagline EN/UR + gloss dots + Skip
// pill), headline, three picture role cards (bundled male-only
// artwork shown whole with contain, rotating fun card colours).
// Tapping a card plays that role's 4 story screens.
import React from 'react';
import { AppImage } from '@shared/components/common/AppImage';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { BubbleWordmark, GlossDots, TAGLINE } from '@shared/components/BubbleWordmark';
import { ZigzagDivider } from '@shared/components/common/ZigzagDivider';
import { GoldenSilkWaves } from '@shared/components/common/GoldenSilkWaves';

const BOTTLE = require('../../../assets/boot-bottle.png');
const ART = {
  customer: require('../../../assets/card-shopfront.png'),
  farmer: require('../../../assets/card-buffalo-farm.png'),
  rider: require('../../../assets/splash-rider-earn.png'),
} as const;

export type CategoryRole = 'customer' | 'farmer' | 'rider';

export interface CategoryCard {
  role: CategoryRole;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  name: string;
  desc: string;
}

interface CategorySelectorProps {
  headline: string;
  body: string;
  cards: CategoryCard[];
  skipLabel: string;
  onPick: (role: CategoryRole) => void;
  onSkip: () => void;
}

export function CategorySelector({
  headline, body, cards, skipLabel, onPick, onSkip,
}: CategorySelectorProps): React.JSX.Element {
  const { colors: c, cardColours } = useTheme();
  const { isRTL } = useLanguage();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const S = makeStyles(c, width, height, insets.top, insets.bottom, isRTL);

  return (
    <View style={S.root}>
      <GoldenSilkWaves intensity={0.8} />
      <View style={S.header}>
        <View pointerEvents="none" style={S.gloss} />
        <View style={S.headerRow}>
          <AppImage source={BOTTLE} style={S.topLogo} resizeMode="contain" accessibilityLabel="Apna Dairy" />
          <BubbleWordmark fontSize={20} />
          <View style={S.spacer} />
          <Pressable onPress={onSkip} accessibilityRole="button" accessibilityLabel={skipLabel}
            style={({ pressed }) => [S.skipButton, pressed && S.pressed]}>
            <Text style={S.skipText}>{skipLabel}</Text>
          </Pressable>
        </View>
        <View style={S.taglineRow}>
          <Text style={S.tagline} numberOfLines={1}>{TAGLINE.en} · {TAGLINE.ur}</Text>
          <GlossDots size={8} />
        </View>
      </View>

      {/* Zigzag/wave edge from the forest header into the page
          (same story standard as the role story screens). */}
      <View style={S.zigzag}>
        <ZigzagDivider color={c.background} accent={c.secondary} />
      </View>

      <View style={S.hero}>
        <Text style={S.headline}>{headline}</Text>
        <Text style={S.body}>{body}</Text>
      </View>

      <View style={S.cards}>
        {cards.map((card, i) => (
          <Pressable
            key={card.role}
            onPress={() => onPick(card.role)}
            accessibilityRole="button"
            accessibilityLabel={card.name}
            style={({ pressed }) => [S.card, { borderColor: cardColours[i % cardColours.length].accent }, pressed && S.pressed]}
          >
            <View pointerEvents="none" style={S.cardGloss} />
            <AppImage source={ART[card.role]} style={[S.picture, { backgroundColor: cardColours[i % cardColours.length].tint }]} resizeMode="contain" accessibilityLabel={card.name} />
            <View style={S.cardText}>
              <View style={S.nameRow}>
                <View style={[S.iconCircle, { backgroundColor: cardColours[i % cardColours.length].fill }]}>
                  <Ionicons name={card.icon} size={18} color={cardColours[i % cardColours.length].onFill} />
                </View>
                <Text style={S.cardName}>{card.name}</Text>
              </View>
              <Text style={S.cardDesc}>{card.desc}</Text>
            </View>
            <Ionicons name={isRTL ? 'chevron-back' : 'chevron-forward'} size={24} color={cardColours[i % cardColours.length].ink} />
          </Pressable>
        ))}
      </View>
      <View style={S.breather} />
    </View>
  );
}

type Palette = ReturnType<typeof useTheme>['colors'];
const makeStyles = (c: Palette, width: number, height: number, topInset: number, bottomInset: number, isRTL: boolean) => {
  const narrow = width < 380;
  const short = height < 700;
  const align = isRTL ? 'right' : 'left';
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: c.background, overflow: 'hidden' },
    header: {
      paddingTop: topInset + 10, paddingBottom: 12, paddingHorizontal: 18,
      backgroundColor: c.primaryDeep, borderBottomWidth: 4, borderBottomColor: c.secondary,
      borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden',
      shadowColor: c.shadow, shadowOpacity: 0.22, shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 }, elevation: 5,
    },
    headerRow: { flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 9 },
    taglineRow: {
      flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center',
      justifyContent: 'space-between', gap: 10, marginTop: 7,
    },
    tagline: { flex: 1, fontSize: 12, fontFamily: 'BricolageGrotesque_600SemiBold', color: c.chatTint, textAlign: align },
    gloss: { position: 'absolute', top: 0, left: 0, right: 0, height: '38%', backgroundColor: c.gloss },
    topLogo: { width: 38, height: 38 },
    spacer: { flex: 1 },
    skipButton: {
      paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999,
      backgroundColor: c.onDarkSoft, borderWidth: 1, borderColor: c.onDarkBorder,
    },
    skipText: { fontSize: 14, fontFamily: 'BricolageGrotesque_700Bold', color: c.white },
    pressed: { opacity: 0.75 },
    zigzag: { marginTop: -18, zIndex: 1 },
    hero: { paddingHorizontal: 24, paddingTop: short ? 16 : 22 },
    headline: {
      fontSize: narrow ? 27 : 30, fontFamily: 'BricolageGrotesque_800ExtraBold',
      color: c.text, textAlign: align, lineHeight: narrow ? 34 : 38,
    },
    body: {
      fontSize: 15, fontFamily: 'BricolageGrotesque_400Regular', color: c.textMuted,
      textAlign: align, marginTop: 8, lineHeight: 22,
    },
    cards: { paddingHorizontal: 20, paddingTop: short ? 18 : 26, gap: short ? 10 : 14 },
    card: {
      flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center',
      backgroundColor: c.card, borderRadius: 24, padding: short ? 10 : 12, gap: 14,
      borderWidth: 1.5, overflow: 'hidden',
      shadowColor: c.shadow, shadowOpacity: 0.12, shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 }, elevation: 4,
    },
    cardGloss: { position: 'absolute', top: 0, left: 0, right: 0, height: '22%', backgroundColor: c.gloss },
    picture: { width: short ? 64 : 76, height: short ? 64 : 76, borderRadius: 20 },
    cardText: { flex: 1 },
    nameRow: { flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 },
    iconCircle: {
      width: 32, height: 32, borderRadius: 16, backgroundColor: c.secondary,
      alignItems: 'center', justifyContent: 'center',
    },
    cardName: { fontSize: 18, fontFamily: 'BricolageGrotesque_700Bold', color: c.text, textAlign: align },
    cardDesc: {
      fontSize: 14, fontFamily: 'BricolageGrotesque_400Regular', color: c.textMuted,
      marginTop: 4, lineHeight: 20, textAlign: align,
    },
    breather: { flex: 1, minHeight: Math.max(bottomInset, 12) },
  });
};
