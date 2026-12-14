// RiderSplash — rider welcome/verification splash in the v3 SplashScreen style
// (deep-green bg, big crimson circle top-right, white headline/body, red CTA).
// The shared src/components/SplashScreen.tsx hardcodes the cow art, so this
// small twin takes its picture as a prop instead. If the splash worker adds
// an `image` prop to the shared component, delete this file and use that one.
// Images (splash worker owns them — referenced here, NOT created here):
//   assets/splash-rider-welcome.png, assets/splash-rider-verify.png
import React from 'react';
import { AppImage } from '@shared/components/common/AppImage';
import { ImageSourcePropType, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';

const SPLASH_WHITE = '#ffffff';

export interface RiderSplashProps {
  image: ImageSourcePropType;
  imageLabel: string;
  headline: string;
  body: string;
  buttonLabel: string;
  onButton: () => void;
  dotIndex?: number;
  dotTotal?: number;
  skipLabel?: string;
  onSkip?: () => void;
}

export function RiderSplash({
  image,
  imageLabel,
  headline,
  body,
  buttonLabel,
  onButton,
  dotIndex,
  dotTotal,
  skipLabel,
  onSkip,
}: RiderSplashProps): React.JSX.Element {
  const { colors: c } = useTheme();
  const S = makeStyles(c);
  return (
    <View style={S.root}>
      <View style={S.redCircle} />
      {onSkip && skipLabel ? (
        <View style={S.topRow}>
          <View style={S.spacer} />
          <Pressable onPress={onSkip} accessibilityRole="button" hitSlop={16} style={S.skipButton}>
            <Text style={S.skipText}>{skipLabel}</Text>
          </Pressable>
        </View>
      ) : (
        <View style={S.topPad} />
      )}
      <View style={S.artWrap}>
        <AppImage source={image} style={S.art} resizeMode="contain" accessibilityLabel={imageLabel} />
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
        <Pressable onPress={onButton} accessibilityRole="button" style={S.button}>
          <Text style={S.buttonText}>{buttonLabel}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  root: { flex: 1, backgroundColor: c.splashGreen },
  redCircle: {
    position: 'absolute', top: -150, right: -150,
    width: 300, height: 300, borderRadius: 150, backgroundColor: c.crimson,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', paddingTop: 52, paddingHorizontal: 20 },
  topPad: { height: 104 },
  spacer: { flex: 1 },
  skipButton: { paddingVertical: 12, paddingHorizontal: 16 },
  skipText: { fontSize: 17, fontFamily: 'BricolageGrotesque_700Bold', color: SPLASH_WHITE },
  artWrap: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  art: { width: 300, height: 300 },
  copy: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  headline: {
    fontSize: 28, fontFamily: 'BricolageGrotesque_700Bold',
    color: SPLASH_WHITE, textAlign: 'center', lineHeight: 36,
  },
  body: {
    fontSize: 16, fontFamily: 'BricolageGrotesque_400Regular',
    color: SPLASH_WHITE, opacity: 0.85, textAlign: 'center', marginTop: 12, lineHeight: 24,
  },
  dots: { flexDirection: 'row', alignItems: 'center', marginTop: 28 },
  dot: { height: 10, borderRadius: 5, marginHorizontal: 5 },
  dotActive: { width: 32, backgroundColor: c.crimson },
  dotIdle: { width: 10, backgroundColor: SPLASH_WHITE, opacity: 0.4 },
  cta: { paddingHorizontal: 24, paddingBottom: 44, gap: 12 },
  button: {
    height: 56, borderRadius: 999, backgroundColor: c.crimson,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24,
  },
  // THEME 2026-12-04: button fill is the crimson token, now amber — dark
  // label (white on amber is 2.1:1).
  buttonText: { fontSize: 17, fontFamily: 'BricolageGrotesque_700Bold', color: c.primaryDeep },
});
