// BOOT SPLASH (v1.0.8 redesign): green splash (c.splashGreen, brand
// moment in light + dark), bottle logo flies in, bubble-style
// "ApnaDairy" letter discs pop under it, tagline EN + UR
// ("Technology jo dairy samjhaye" / Urdu script), Google gloss dots,
// white loading spinner. Decorative gloss bubbles sit behind the
// lockup. React Native Animated works on native and web, so one
// implementation serves both. Shown while fonts load too — the
// wordmark then falls back to the system bold until Bricolage is ready.
// useNativeDriver: false — the JS driver works everywhere; the parent
// hides this screen after ~1s.
import React, { useEffect, useRef } from 'react';
import { AppImage } from '@shared/components/common/AppImage';
import { BubbleWordmark, GlossDots, TAGLINE } from '@shared/components/BubbleWordmark';
import {
  ActivityIndicator,
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';

const BOTTLE = require('../../assets/boot-bottle.png');

/** 1-second boot splash: bottle + bubble wordmark + tagline + spinner. */
export function BootSplash(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { width } = useWindowDimensions();
  const fly = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(fly, {
      toValue: 1,
      duration: 700,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [fly]);

  const size = Math.round(Math.min(width * 0.46, 200));
  // 9 letter discs + gaps must fit narrow phones without clipping.
  const discSize = Math.max(26, Math.min(40, Math.floor((width - 56) / 9) - 3));
  const rise = (from: number) => ({
    opacity: fly,
    transform: [
      { translateY: fly.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) },
      { scale: fly.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1] }) },
    ],
  });

  return (
    <View style={[S.root, { backgroundColor: c.splashGreen }]}>
      {/* Gloss bubbles behind the lockup (forest/amber/Google shades). */}
      <View pointerEvents="none" style={[S.bubble, S.bubbleA, { backgroundColor: c.onDarkSoft, borderColor: c.onDarkBorder }]} />
      <View pointerEvents="none" style={[S.bubble, S.bubbleB, { backgroundColor: c.accentTint, borderColor: c.sectionBorder }]} />
      <View pointerEvents="none" style={[S.bubble, S.bubbleC, { backgroundColor: c.blueTint, borderColor: c.onDarkBorder }]} />
      <View pointerEvents="none" style={[S.topGloss, { backgroundColor: c.gloss }]} />

      <Animated.View style={[S.bottleWrap, rise(120)]}>
        <AppImage
          source={BOTTLE}
          style={{ width: size, height: size }}
          resizeMode="contain"
          accessibilityLabel="Apna Dairy milk bottle"
        />
      </Animated.View>

      <Animated.View style={[S.wordmark, rise(40)]}>
        <BubbleWordmark discs discSize={discSize} />
      </Animated.View>

      <Animated.View style={[S.taglineWrap, rise(24)]}>
        <Text style={[S.tagline, { color: c.white }]}>{TAGLINE.en}</Text>
        <Text style={[S.taglineUr, { color: c.secondary }]}>{TAGLINE.ur}</Text>
        <View style={S.dots}>
          <GlossDots size={10} />
        </View>
      </Animated.View>

      <ActivityIndicator size="large" color={c.white} style={S.spinner} />
    </View>
  );
}

const S = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', paddingHorizontal: 20 },
  topGloss: { position: 'absolute', top: 0, left: 0, right: 0, height: '16%' },
  bubble: { position: 'absolute', borderWidth: 1.5, opacity: 0.55 },
  bubbleA: { width: 190, height: 190, borderRadius: 95, top: -60, right: -50 },
  bubbleB: { width: 130, height: 130, borderRadius: 65, bottom: 90, left: -45 },
  bubbleC: { width: 84, height: 84, borderRadius: 42, top: 120, left: 18 },
  bottleWrap: { alignItems: 'center', justifyContent: 'center' },
  wordmark: { marginTop: 14, alignItems: 'center' },
  taglineWrap: { marginTop: 16, alignItems: 'center' },
  tagline: { fontSize: 17, fontFamily: 'BricolageGrotesque_700Bold', textAlign: 'center' },
  taglineUr: { fontSize: 16, fontFamily: 'BricolageGrotesque_600SemiBold', textAlign: 'center', marginTop: 4 },
  dots: { marginTop: 14 },
  spinner: { marginTop: 26 },
});
