// CATEGORY-FIRST FLOW (2026-12-04): the first-install front screen
// after the 1s boot splash — three role cards, Customer first, then
// Farmer, then Rider. Deep-blue splash surface + Google-hue circles + white
// copy, same as SplashScreen, no dots. Tapping a card plays that role's
// 4 story screens; Skip goes to login.
//
// REDESIGN 2026-12-04 ("make it the best"): the old layout centred the
// copy in a flex:1 area, which left a big dead green void between the
// headline and the cards. The new layout is a tight vertical rhythm:
// bottle lockup, headline + body, cards right below, one flex spacer
// absorbing leftover height, so the screen feels designed, not empty.
// Cards are role-tinted (blue/green/yellow) with hue icon circles; every pressable has the neutral opacity press state.
import React from 'react';
import { AppImage } from '@shared/components/common/AppImage';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@shared/theme/ThemeContext';

/** The app's logo lockup (bottle WITH "Apna Dairy" written on it). */
const LOCKUP = require('../../../assets/boot-bottle.png');
// Ink label on fillYellow fills (theme contract; no ink token exists).
const ON_YELLOW = '#14231a';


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
      <View style={S.redCircle} />
      <View style={S.greenCircle} />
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
        <AppImage
          source={LOCKUP}
          style={S.lockup}
          resizeMode="contain"
          accessibilityLabel="Apna Dairy"
        />
        <Text style={S.headline}>{headline}</Text>
        <Text style={S.body}>{body}</Text>
      </View>

      <View style={S.cards}>
        {cards.map((card) => {
          // Google-theme role colours: Customer blue, Farmer green,
          // Rider yellow (ink icon on the yellow fill).
          const roleStyle =
            card.role === 'customer'
              ? { tint: c.blueTint, fill: c.fillBlue, icon: c.white, name: c.blueText }
              : card.role === 'farmer'
                ? { tint: c.greenTint, fill: c.fillGreen, icon: c.white, name: c.greenText }
                : { tint: c.yellowTint, fill: c.fillYellow, icon: ON_YELLOW, name: c.yellowText };
          return (
            <Pressable
              key={card.role}
              onPress={() => onPick(card.role)}
              accessibilityRole="button"
              accessibilityLabel={`Choose ${card.role}`}
              style={({ pressed }) => [
                S.card,
                { backgroundColor: roleStyle.tint },
                pressed && S.pressed,
              ]}
            >
              <View style={[S.iconCircle, { backgroundColor: roleStyle.fill }]}>
                <Ionicons name={card.icon} size={30} color={roleStyle.icon} />
              </View>
              <View style={S.cardText}>
                <Text style={[S.cardName, { color: roleStyle.name }]}>{card.name}</Text>
                <Text style={S.cardDesc}>{card.desc}</Text>
              </View>
              <Ionicons name="chevron-forward" size={24} color={roleStyle.name} />
            </Pressable>
          );
        })}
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
    // Same fixed brand surface as SplashScreen: deep blue + Google-hue
    // circles; overflow hidden contains the off-canvas circles.
    root: { flex: 1, backgroundColor: c.splashGreen, overflow: 'hidden' },
    amberCircle: {
      position: 'absolute',
      top: -150,
      right: -150,
      width: 300,
      height: 300,
      borderRadius: 150,
      backgroundColor: c.gYellow,
    },
    redCircle: {
      position: 'absolute',
      bottom: -90,
      left: -90,
      width: 200,
      height: 200,
      borderRadius: 100,
      backgroundColor: c.gRed,
    },
    greenCircle: {
      position: 'absolute',
      bottom: 60,
      right: -70,
      width: 140,
      height: 140,
      borderRadius: 70,
      backgroundColor: c.gGreen,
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
      backgroundColor: c.fillBlue,
      zIndex: 10,
    },
    // NEUTRAL press state: subtle opacity only — never yellow, never
    // red, no coloured flash on the button or the content around it.
    pressed: { opacity: 0.7 },
    skipText: { fontSize: 17, fontFamily: 'BricolageGrotesque_700Bold', color: c.white },
    // Hero group: top-aligned under the Skip row (no flex centring, so
    // no dead void can open above the headline).
    hero: {
      alignItems: 'center',
      paddingHorizontal: 32,
      paddingTop: short ? 88 : 118,
    },
    lockup: { width: lockupSize, height: lockupSize, marginBottom: 4, opacity: 1 },
    headline: {
      fontSize: narrow ? 27 : 30,
      fontFamily: 'BricolageGrotesque_700Bold',
      color: c.white,
      textAlign: 'center',
      lineHeight: narrow ? 34 : 38,
      letterSpacing: -0.3,
    },
    body: {
      fontSize: 16,
      fontFamily: 'BricolageGrotesque_400Regular',
      color: c.white,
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
      borderRadius: 20,
      padding: short ? 12 : 16,
      gap: 14,
      // Soft lift so the cards read as tappable, not flat boxes.
      shadowColor: '#000000',
      shadowOpacity: 0.18,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
      elevation: 4,
    },
    // Hue icon circle (fill set per role at render).
    iconCircle: {
      width: short ? 48 : 56,
      height: short ? 48 : 56,
      borderRadius: short ? 24 : 28,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cardText: { flex: 1 },
    cardName: {
      fontSize: 18,
      fontFamily: 'BricolageGrotesque_700Bold',
    },
    cardDesc: {
      fontSize: 14,
      fontFamily: 'BricolageGrotesque_400Regular',
      color: c.textMuted,
      marginTop: 2,
      lineHeight: 20,
    },
    // Single breathing band below the cards.
    breather: { flex: 1, minHeight: short ? 8 : 24 },
  });
};
