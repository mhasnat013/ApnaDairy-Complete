// REDESIGN v3 (2026-12-04): shared splash screen in the Dribbble-video style —
// deep-green background, big crimson circle top-right, engraved cow-head
// line art, white headline, red CTA button. Used by the welcome flow for
// all four splash screens (customer A/B, farmer A/B). The splash is a fixed
// brand surface: it looks the same in light and dark mode, so the background
// comes from the theme (splashGreen + crimson, identical in both palettes)
// and the white text is a literal brand value, not a theme token.
import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';

const cowArt = require('../../assets/splash-cow.png');

/** Fixed white for the splash's headline/body/button text (brand surface). */
const SPLASH_WHITE = '#ffffff';

export interface SplashScreenProps {
  headline: string;
  body: string;
  buttonLabel: string;
  onButton: () => void;
  /** Current dot (0-based) and total dots; omit to hide the indicator. */
  dotIndex?: number;
  dotTotal?: number;
  /** Optional second button under the primary CTA (role picker). */
  secondButtonLabel?: string;
  onSecondButton?: () => void;
  /** Optional Skip link, top-right. */
  skipLabel?: string;
  onSkip?: () => void;
}

/** One v3 splash screen: green + red circle + cow art + white copy + red CTA. */
export function SplashScreen({
  headline,
  body,
  buttonLabel,
  onButton,
  dotIndex,
  dotTotal,
  secondButtonLabel,
  onSecondButton,
  skipLabel,
  onSkip,
}: SplashScreenProps): React.JSX.Element {
  const { colors: c } = useTheme();
  const S = makeStyles(c);
  return (
    <View style={S.root}>
      <View style={S.redCircle} />
      {onSkip && skipLabel ? (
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
      ) : (
        <View style={S.topPad} />
      )}

      <View style={S.artWrap}>
        <Image source={cowArt} style={S.cow} resizeMode="contain" accessibilityLabel="Cow" />
      </View>

      <View style={S.copy}>
        <Text style={S.headline}>{headline}</Text>
        <Text style={S.body}>{body}</Text>
        {dotTotal !== undefined && dotIndex !== undefined ? (
          <View style={S.dots}>
            {Array.from({ length: dotTotal }, (_, i) => (
              <View key={i} style={[S.dot, i === dotIndex ? S.dotActive : S.dotIdle]} />
            ))}
          </View>
        ) : null}
      </View>

      <View style={S.cta}>
        <Pressable
          onPress={onButton}
          accessibilityRole="button"
          style={S.button}
        >
          <Text style={S.buttonText}>{buttonLabel}</Text>
        </Pressable>
        {secondButtonLabel && onSecondButton ? (
          <Pressable
            onPress={onSecondButton}
            accessibilityRole="button"
            style={S.secondButton}
          >
            <Text style={S.secondButtonText}>{secondButtonLabel}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  root: { flex: 1, backgroundColor: c.splashGreen },
  // Big crimson circle, top-right, mostly off-canvas — same as the video.
  redCircle: {
    position: 'absolute',
    top: -150,
    right: -150,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: c.crimson,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', paddingTop: 52, paddingHorizontal: 20 },
  topPad: { height: 104 },
  spacer: { flex: 1 },
  skipButton: { paddingVertical: 12, paddingHorizontal: 16 },
  skipText: { fontSize: 17, fontFamily: 'BricolageGrotesque_700Bold', color: SPLASH_WHITE },
  artWrap: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  cow: { width: 300, height: 300 },
  copy: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  headline: {
    fontSize: 28,
    fontFamily: 'BricolageGrotesque_700Bold',
    color: SPLASH_WHITE,
    textAlign: 'center',
    lineHeight: 36,
  },
  body: {
    fontSize: 16,
    fontFamily: 'BricolageGrotesque_400Regular',
    color: SPLASH_WHITE,
    opacity: 0.85,
    textAlign: 'center',
    marginTop: 12,
    lineHeight: 24,
  },
  dots: { flexDirection: 'row', alignItems: 'center', marginTop: 28 },
  dot: { height: 10, borderRadius: 5, marginHorizontal: 5 },
  dotActive: { width: 32, backgroundColor: c.crimson },
  dotIdle: { width: 10, backgroundColor: SPLASH_WHITE, opacity: 0.4 },
  cta: { paddingHorizontal: 24, paddingBottom: 44, gap: 12 },
  button: {
    height: 56,
    borderRadius: 999,
    backgroundColor: c.crimson,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  buttonText: { fontSize: 17, fontFamily: 'BricolageGrotesque_700Bold', color: SPLASH_WHITE },
  secondButton: {
    height: 56,
    borderRadius: 999,
    backgroundColor: 'transparent',
    borderWidth: 2,
    borderColor: SPLASH_WHITE,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  secondButtonText: { fontSize: 17, fontFamily: 'BricolageGrotesque_700Bold', color: SPLASH_WHITE },
});
