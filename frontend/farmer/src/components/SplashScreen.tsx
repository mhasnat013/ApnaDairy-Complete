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
//
// LOGIN FIX 2026-12-04:
//  * Art scales responsively — much larger on wide screens (was capped at
//    300px, ~200px in a 1920px viewport with huge empty green bands).
//  * The art shows a loading spinner until it arrives — never a blank
//    green screen while a 1–3 MB PNG is still downloading.
//  * The Skip button is a pill with its own background + zIndex, so the
//    red corner can never clip it.
//  * prefetchSplashArt() lets the welcome flow preload the NEXT screen's
//    art while the current one shows.
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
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

/** Preload a splash image so the next screen never shows blank green.
 *  Safe to call on web and native; failures are ignored. */
export function prefetchSplashArt(art: SplashArtKey) {
  try {
    const src = Image.resolveAssetSource(ART[art] ?? ART.cow);
    if (src?.uri) {
      Image.prefetch(src.uri).catch(() => undefined);
    }
  } catch {
    // Never break the splash flow over a preload.
  }
}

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
  // Loading state: show a spinner in the art area until the image
  // arrives, so the screen is never blank green. Reset per art key.
  const [artLoaded, setArtLoaded] = useState(false);
  useEffect(() => {
    setArtLoaded(false);
  }, [art]);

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
        {!artLoaded ? (
          <ActivityIndicator size="large" color={SPLASH_WHITE} style={S.artSpinner} />
        ) : null}
        <Image
          source={ART[art] ?? ART.cow}
          style={[S.art, !artLoaded && S.artHidden]}
          resizeMode="contain"
          accessibilityLabel={artLabel ?? 'Illustration'}
          onLoad={() => setArtLoaded(true)}
          onError={() => setArtLoaded(true)}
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
  // Art fills the space: ~78% of the width on phones, ~42% of the height
  // on wide screens, never above 560px (the source is 1024px, so 560px
  // on screen stays crisp) and never below 200px. Phone 360x640 -> ~268
  // (same as before); desktop 1920x1080 -> ~453 (was 300, looked tiny).
  // Short screens get a smaller top pad so the CTA still fits.
  const artSize = Math.round(Math.max(200, Math.min(width * 0.78, height * 0.42, 560)));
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
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingTop: short ? 40 : 52,
      paddingHorizontal: 20,
      zIndex: 10,
    },
    topPad: { height: short ? 72 : 104 },
    spacer: { flex: 1 },
    // Pill with its own dark background so the red corner can never clip
    // or wash it out — fully visible on every width.
    skipButton: {
      paddingVertical: 10,
      paddingHorizontal: 18,
      borderRadius: 999,
      backgroundColor: 'rgba(0,0,0,0.28)',
      zIndex: 10,
    },
    skipText: { fontSize: 17, fontFamily: 'BricolageGrotesque_700Bold', color: SPLASH_WHITE },
    artWrap: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, flexShrink: 1 },
    artSpinner: { position: 'absolute', zIndex: 1 },
    art: { width: artSize, height: artSize, zIndex: 2 },
    // Invisible but still laid out, so nothing jumps when the image pops in.
    artHidden: { opacity: 0 },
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
