// CATEGORY-FIRST FLOW (2026-12-04, Worker B): the first-install front
// screen after the 1s boot splash — three role cards, Customer first, then
// Farmer, then Rider. Splash style (deep green + crimson circle + white
// copy, same as SplashScreen), no dots. Tapping a card plays that role's
// 4 story screens; Skip goes to login.
import React from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/theme/ThemeContext';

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
      <View style={S.redCircle} />
      <View style={S.topRow}>
        <View style={S.spacer} />
        <Pressable
          onPress={onSkip}
          accessibilityRole="button"
          accessibilityLabel="Skip welcome"
          hitSlop={16}
          style={S.skipButton}
        >
          <Text style={S.skipText}>{skipLabel}</Text>
        </Pressable>
      </View>

      <View style={S.copy}>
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
            style={S.card}
          >
            <View style={S.iconCircle}>
              <Ionicons name={card.icon} size={30} color="#ffffff" />
            </View>
            <View style={S.cardText}>
              <Text style={S.cardName}>{card.name}</Text>
              <Text style={S.cardDesc}>{card.desc}</Text>
            </View>
            <Ionicons name="chevron-forward" size={24} color="#94a3b8" />
          </Pressable>
        ))}
      </View>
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
  return StyleSheet.create({
    // Same fixed brand surface as SplashScreen: deep green + crimson
    // circle; overflow hidden contains the off-canvas circle.
    root: { flex: 1, backgroundColor: c.splashGreen, overflow: 'hidden' },
    redCircle: {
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
      borderRadius: 999,
      backgroundColor: 'rgba(0,0,0,0.28)',
      zIndex: 10,
    },
    skipText: { fontSize: 17, fontFamily: 'BricolageGrotesque_700Bold', color: '#ffffff' },
    copy: {
      flex: 1,
      flexShrink: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 32,
      paddingTop: short ? 72 : 96,
    },
    headline: {
      fontSize: narrow ? 25 : 28,
      fontFamily: 'BricolageGrotesque_700Bold',
      color: '#ffffff',
      textAlign: 'center',
      lineHeight: narrow ? 32 : 36,
    },
    body: {
      fontSize: 16,
      fontFamily: 'BricolageGrotesque_400Regular',
      color: '#ffffff',
      opacity: 0.85,
      textAlign: 'center',
      marginTop: 12,
      lineHeight: 24,
    },
    cards: { paddingHorizontal: 24, paddingBottom: short ? 24 : 44, gap: 14 },
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: '#ffffff',
      borderRadius: 20,
      padding: 16,
      gap: 14,
    },
    iconCircle: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: c.splashGreen,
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
      color: '#475569',
      marginTop: 2,
      lineHeight: 20,
    },
  });
};
