// CATEGORY-FIRST FLOW (2026-12-04): the first-install front screen
// after the 1s boot splash — three role cards, Customer first, then
// Farmer, then Rider. Deep-green brand surface + amber circle + white
// copy, same as SplashScreen, no dots. Tapping a card plays that role's
// 4 story screens; Skip goes to login.
//
// REDESIGN 2026-12-04 ("make it the best"): the old layout centred the
// copy in a flex:1 area, which left a big dead green void between the
// headline and the cards. The new layout is a tight vertical rhythm:
// bottle lockup, headline + body, cards right below, one flex spacer
// absorbing leftover height, so the screen feels designed, not empty.
// Cards are white with amber icon circles and dark icons (they pop on
// white); every pressable has the neutral opacity press state.
import React from 'react';
import { Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/theme/ThemeContext';
import { colors } from '../../src/theme/colors';

/** The app's logo lockup (bottle WITH "Apna Dairy" written on it). */
const LOCKUP = require('../../assets/boot-bottle.png');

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
  headline,
  body,
  cards,
  skipLabel,
  onPick,
  onSkip,
}: CategorySelectorProps): React.JSX.Element {
  const { colors: c } = useTheme();
  const { width, height } = useWindowDimensions();
  const S = makeStyles(c, width, height);

  return (
    <View style={S.root}>
      <View style={S.amberCircle} />
      <View style={S.topRow}>
        <View style={S.spacer} />
        <Pressable
          onPress={onSkip}
          accessibilityRole="button"
          accessibilityLabel="Skip welcome"
          hitSlop={16}
          // Neutral press only: subtle opacity, never a coloured flash.
          style={({ pressed }) => [S.skipButton, pressed && S.pressed]}
        >
          <Text style={S.skipText}>{skipLabel}</Text>
        </Pressable>
      </View>

      <View style={S.hero}>
        <Image
          source={LOCKUP}
          style={S.lockup}
          resizeMode="contain"
          accessibilityLabel="Apna Dairy"
        />
        <Text style={S.headline}>{headline}</Text>
        <Text style={S.body}>{body}</Text>
      </View>

      <View style={S.cards}>
        {cards.map((card) => (
          <Pressable
            key={card.role}
            onPress={() => onPick(card.role)}
            accessibilityRole="button"
            accessibilityLabel={`Choose ${card.role}`}
            style={({ pressed }) => [S.card, pressed && S.pressed]}
          >
            <View style={S.iconCircle}>
              <Ionicons name={card.icon} size={30} color={c.primaryDeep} />
            </View>
            <View style={S.cardText}>
              <Text style={S.cardName}>{card.name}</Text>
              <Text style={S.cardDesc}>{card.desc}</Text>
            </View>
            <Ionicons name="chevron-forward" size={24} color={c.amberDark} />
          </Pressable>
        ))}
      </View>

      {/* One flex spacer absorbs leftover height as a single breathing
       *  band below the cards — the copy no longer floats in a void. */}
      <View style={S.breather} />
    </View>
  );
}

const makeStyles = (
  c: ReturnType<typeof useTheme>['colors'],
  width: number,
  height: number,
) => {
  const narrow = width < 380;
  const short = height < 700;
  // The lockup keeps the brand on the screen without crowding the
  // headline on short screens.
  const lockupSize = Math.round(short ? 84 : 110);
  return StyleSheet.create({
    // Same fixed brand surface as SplashScreen: deep green + amber
    // circle; overflow hidden contains the off-canvas circle.
    root: { flex: 1, backgroundColor: c.splashGreen, overflow: 'hidden' },
    amberCircle: {
      position: 'absolute',
      top: -150,
      right: -150,
      width: 300,
      height: 300,
      borderRadius: 150,
      backgroundColor: c.crimson,
    },
    topRow: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      flexDirection: 'row',
      alignItems: 'center',
      paddingTop: short ? 40 : 52,
      paddingHorizontal: 20,
      zIndex: 10,
    },
    spacer: { flex: 1 },
    skipButton: {
      paddingVertical: 10,
      paddingHorizontal: 18,
      borderRadius: 8,
      backgroundColor: 'rgba(0,0,0,0.28)',
      zIndex: 10,
    },
    // NEUTRAL press state: subtle opacity only — never yellow, never
    // red, no coloured flash on the button or the content around it.
    pressed: { opacity: 0.7 },
    skipText: { fontSize: 17, fontFamily: 'BricolageGrotesque_700Bold', color: '#ffffff' },
    // Hero group: top-aligned under the Skip row (no flex centring, so
    // no dead void can open above the headline).
    hero: {
      alignItems: 'center',
      paddingHorizontal: 32,
      paddingTop: short ? 88 : 118,
    },
    lockup: { width: lockupSize, height: lockupSize, marginBottom: 4 },
    headline: {
      fontSize: narrow ? 27 : 30,
      fontFamily: 'BricolageGrotesque_700Bold',
      color: '#ffffff',
      textAlign: 'center',
      lineHeight: narrow ? 34 : 38,
      letterSpacing: -0.3,
    },
    body: {
      fontSize: 16,
      fontFamily: 'BricolageGrotesque_400Regular',
      color: '#ffffff',
      opacity: 0.88,
      textAlign: 'center',
      marginTop: short ? 8 : 12,
      lineHeight: 25,
    },
    // Short screens get tighter cards so all three fit without clipping.
    cards: { paddingHorizontal: 24, paddingTop: short ? 20 : 32, gap: short ? 10 : 14 },
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: '#ffffff',
      borderRadius: 20,
      padding: short ? 12 : 16,
      gap: 14,
      // Soft lift so the cards read as tappable, not flat white boxes.
      shadowColor: '#000000',
      shadowOpacity: 0.18,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
      elevation: 4,
    },
    // Amber icon circle with a dark icon — pops on the white card and
    // ties the cards to the amber CTA theme.
    iconCircle: {
      width: short ? 48 : 56,
      height: short ? 48 : 56,
      borderRadius: short ? 24 : 28,
      backgroundColor: c.crimson,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cardText: { flex: 1 },
    cardName: {
      fontSize: 18,
      fontFamily: 'BricolageGrotesque_700Bold',
      color: c.splashGreen,
    },
    cardDesc: {
      fontSize: 14,
      fontFamily: 'BricolageGrotesque_400Regular',
      // Sage (the light textMuted value) as a literal: the cards are
      // white in BOTH modes, so the theme token would flip unreadable in
      // dark mode. Never the slate #475569 — off-theme.
      color: colors.sage,
      marginTop: 2,
      lineHeight: 20,
    },
    // Single breathing band below the cards.
    breather: { flex: 1, minHeight: short ? 8 : 24 },
  });
};
