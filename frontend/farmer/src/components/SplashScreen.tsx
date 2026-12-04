// REDESIGN v4 (2026-12-04): shared splash screen, one layout for every
// role. Deep-green background, big crimson circle top-right, a DIFFERENT
// black-ink vintage-engraving line-art illustration per screen (v3 put the
// same cow on every screen — the user called that weird), white headline,
// red pill CTA, dots, Skip. The art is picked by key so the rider flow can
// reuse this component too (rider-welcome / rider-verify).
// Layout is fully flex-based with dimensions from useWindowDimensions: no
// fixed heights that clip on small (360px) screens — the art shrinks, the
// copy flexes, the CTA stays pinned at the bottom.
// The splash is a fixed brand surface: it looks the same in light and dark
// mode, so the background comes from the theme (splashGreen + crimson,
// identical in both palettes) and the white text is a literal brand value,
// not a theme token.
import React from 'react';
import { Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';

/** Fixed white for the splash's headline/body/button text (brand surface). */
const SPLASH_WHITE = '#ffffff';

/** One art key per splash screen. The ART map below only lists images that
 *  exist in assets/ — a key with no file yet falls back to the v3 cow so
 *  the bundle never breaks. When a missing image is generated, add its
 *  require line to ART (see the TODO there) and the screen picks it up. */
export type SplashArtKey =
  | 'cow'
  | 'customer-1'
  | 'customer-2'
  | 'customer-3'
  | 'customer-4'
  | 'farmer-1'
  | 'farmer-2'
  | 'farmer-3'
  | 'farmer-4'
  | 'rider-welcome'
  | 'rider-verify';

// Static requires (Metro needs literal paths — no dynamic require).
const ART: Record<string, number> = {
  cow: require('../../assets/splash-cow.png'),
  'customer-1': require('../../assets/splash-customer-1.png'),
  'customer-2': require('../../assets/splash-customer-2.png'),
  'farmer-1': require('../../assets/splash-farmer-1.png'),
  'farmer-2': require('../../assets/splash-farmer-2.png'),
  // (v4, coordinator): the 4 missing images are now made —
  'customer-3': require('../../assets/splash-customer-3.png'),
  'customer-4': require('../../assets/splash-customer-4.png'),
  'farmer-3': require('../../assets/splash-farmer-3.png'),
  'farmer-4': require('../../assets/splash-farmer-4.png'),
  // (v4, coordinator): rider images now made —
  'rider-welcome': require('../../assets/splash-rider-welcome.png'),
  'rider-verify': require('../../assets/splash-rider-verify.png'),
};

export interface SplashScreenProps {
  headline: string;
  body: string;
  buttonLabel: string;
  onButton: () => void;
  /** Which line-art illustration to show; defaults to the v3 cow. */
  art?: SplashArtKey;
  /** Accessibility label for the illustration. */
  artLabel?: string;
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

/** One v4 splash screen: green + red circle + per-screen art + white copy + red CTA. */
export function SplashScreen({
  headline,
  body,
  buttonLabel,
  onButton,
  art = 'cow',
  artLabel,
  dotIndex,
  dotTotal,
  secondButtonLabel,
  onSecondButton,
  skipLabel,
  onSkip,
}: SplashScreenProps): React.JSX.Element {
  const { colors: c } = useTheme();
  const { width, height } = useWindowDimensions();
  const S = makeStyles(c, width, height);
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
        <Image
          source={ART[art] ?? ART.cow}
          style={S.art}
          resizeMode="contain"
          accessibilityLabel={artLabel ?? 'Illustration'}
        />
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

const makeStyles = (
  c: ReturnType<typeof useTheme>['colors'],
  width: number,
  height: number,
) => {
  // Art scales with the screen so nothing clips on small phones: at 360px
  // wide the art is 264px; on larger screens it caps at 300px. Short
  // screens get a smaller top pad so the CTA still fits.
  const artSize = Math.min(300, Math.max(200, width - 96));
  const narrow = width < 380;
  const short = height < 700;
  return StyleSheet.create({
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
    topRow: { flexDirection: 'row', alignItems: 'center', paddingTop: short ? 40 : 52, paddingHorizontal: 20 },
    topPad: { height: short ? 72 : 104 },
    spacer: { flex: 1 },
    skipButton: { paddingVertical: 12, paddingHorizontal: 16 },
    skipText: { fontSize: 17, fontFamily: 'BricolageGrotesque_700Bold', color: SPLASH_WHITE },
    artWrap: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, flexShrink: 1 },
    art: { width: artSize, height: artSize },
    copy: { flex: 1, flexShrink: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingTop: 8 },
    headline: {
      fontSize: narrow ? 25 : 28,
      fontFamily: 'BricolageGrotesque_700Bold',
      color: SPLASH_WHITE,
      textAlign: 'center',
      lineHeight: narrow ? 32 : 36,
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
};
