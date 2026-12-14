// ApnaDairySplash (v1.1.3) — ChatGPT component integrated/adapted:
// expo-linear-gradient forest background, golden silk waves, bottle
// descends + lands, Apna (cream) Dairy (amber), tagline EN+Urdu.
// Correct asset path: frontend/assets/boot-bottle.png.
// SINGLE splash timer: this component owns it via onFinish (index.tsx
// has no parallel timer). Duration 3.8s; reduced-motion 0.9s still
// frame. Font: Bricolage if loaded, system fallback otherwise (RN
// falls back automatically + fontWeight set).
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { AppImage } from '@shared/components/common/AppImage';
import { useReducedMotion } from '@shared/components/common/Animated';
import { TAGLINE } from '@shared/components/BubbleWordmark';

const BOTTLE = require('../../assets/boot-bottle.png');
export const SPLASH_DURATION_MS = 3800;

export function ApnaDairySplash({ onFinish }: { onFinish?: () => void }): React.JSX.Element {
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const drop = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const glow = useRef(new Animated.Value(0)).current;
  const wave = useRef(new Animated.Value(0)).current;
  const textIn = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const ripple = useRef(new Animated.Value(0)).current;
  const finished = useRef(false);

  useEffect(() => {
    // The ONE splash timer.
    const t = setTimeout(() => {
      if (!finished.current) { finished.current = true; onFinish?.(); }
    }, reduced ? 900 : SPLASH_DURATION_MS);
    if (reduced) { drop.setValue(1); textIn.setValue(1); glow.setValue(0.7); return () => clearTimeout(t); }
    const landing = Animated.sequence([
      Animated.timing(drop, { toValue: 1, duration: 1100, easing: Easing.out(Easing.bounce), useNativeDriver: false }),
      Animated.timing(textIn, { toValue: 1, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
    ]);
    const loops = [
      Animated.loop(Animated.sequence([
        Animated.timing(glow, { toValue: 1, duration: 1200, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
        Animated.timing(glow, { toValue: 0.35, duration: 1200, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
      ])),
      Animated.loop(Animated.sequence([
        Animated.timing(wave, { toValue: 1, duration: 2800, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
        Animated.timing(wave, { toValue: 0, duration: 2800, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
      ])),
      Animated.loop(Animated.timing(ripple, { toValue: 1, duration: 1700, easing: Easing.out(Easing.quad), useNativeDriver: false })),
    ];
    landing.start(); loops.forEach((l) => l.start());
    return () => { clearTimeout(t); landing.stop(); loops.forEach((l) => l.stop()); };
  }, [drop, glow, wave, textIn, ripple, reduced, onFinish]);

  const bottleSize = Math.min(width * 0.58, 250);
  const glowSize = width * 1.15;
  const shift = wave.interpolate({ inputRange: [0, 1], outputRange: [-18, 18] });
  const shiftBack = wave.interpolate({ inputRange: [0, 1], outputRange: [18, -18] });
  const fadeUp = (from: number) => ({
    opacity: textIn,
    transform: [{ translateY: textIn.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }],
  });

  return (
    <LinearGradient colors={['#04241a', '#07301f', '#0a4530']} style={S.root}>
      {/* Golden silk waves */}
      <Animated.View pointerEvents="none" style={[S.silk, S.silkLeft, { opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.4, 0.8] }), transform: [{ rotate: '-24deg' }, { translateX: shift }] }]}>
        <LinearGradient colors={['transparent', '#f5a623', '#ffd97a', 'transparent']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={S.fill} />
      </Animated.View>
      <Animated.View pointerEvents="none" style={[S.silk, S.silkRight, { opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.4, 0.8] }), transform: [{ rotate: '24deg' }, { translateX: shiftBack }] }]}>
        <LinearGradient colors={['transparent', '#ffd97a', '#f5a623', 'transparent']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={S.fill} />
      </Animated.View>
      <Animated.View pointerEvents="none" style={[S.silkThin, S.silkLeftThin, { opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.3, 0.65] }), transform: [{ rotate: '-15deg' }, { translateX: shift }] }]}>
        <LinearGradient colors={['transparent', '#e2a93b', 'transparent']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={S.fill} />
      </Animated.View>
      <Animated.View pointerEvents="none" style={[S.silkThin, S.silkRightThin, { opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.3, 0.65] }), transform: [{ rotate: '15deg' }, { translateX: shiftBack }] }]}>
        <LinearGradient colors={['transparent', '#e2a93b', 'transparent']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={S.fill} />
      </Animated.View>

      {/* Golden glow */}
      <Animated.View pointerEvents="none" style={[S.glow, { width: glowSize, height: glowSize, borderRadius: glowSize / 2, top: height * 0.1, opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.8] }), transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.06] }) }] }]}>
        <LinearGradient colors={['rgba(255,217,122,0.85)', 'rgba(245,166,35,0.35)', 'transparent']} style={[S.fill, { borderRadius: glowSize / 2 }]} />
      </Animated.View>

      {/* Bottle descends + lands */}
      <Animated.View style={[S.bottleWrap, { marginTop: height * 0.13, opacity: drop.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0, 1, 1] }), transform: [{ translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [-height * 0.34, 0] }) }, { scale: drop.interpolate({ inputRange: [0, 0.8, 1], outputRange: [0.82, 1.03, 1] }) }] }]}>
        <AppImage source={BOTTLE} style={{ width: bottleSize, height: bottleSize }} resizeMode="contain" accessibilityLabel="Apna Dairy milk bottle" />
      </Animated.View>
      <Animated.View pointerEvents="none" style={[S.landRing, { opacity: drop.interpolate({ inputRange: [0, 0.75, 1], outputRange: [0, 0, 0.85] }), transform: [{ scaleX: drop.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }] }]} />

      <Animated.View style={[S.wordmark, fadeUp(24)]}>
        <Text style={S.apna}>Apna</Text>
        <Text style={S.dairy}>Dairy</Text>
      </Animated.View>
      <Animated.View style={fadeUp(16)}>
        <Text style={S.tagline}>{TAGLINE.en}</Text>
        <Text style={S.taglineUr}>{TAGLINE.ur}</Text>
      </Animated.View>

      {/* Milk drop ripple */}
      <View style={S.dropWrap} pointerEvents="none">
        <Animated.View style={[S.ripple, { opacity: ripple.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }), transform: [{ scale: ripple.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.6] }) }] }]} />
        <View style={S.dropDot} />
      </View>
    </LinearGradient>
  );
}

/** Back-compat name used by layout/index. */
export function BootSplash({ onFinish }: { onFinish?: () => void }): React.JSX.Element {
  return <ApnaDairySplash onFinish={onFinish} />;
}

const S = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', overflow: 'hidden' },
  fill: { flex: 1 },
  silk: { position: 'absolute', width: '110%', height: 72, top: '16%' },
  silkLeft: { left: '-45%' },
  silkRight: { right: '-45%' },
  silkThin: { position: 'absolute', width: '105%', height: 30, top: '30%' },
  silkLeftThin: { left: '-42%' },
  silkRightThin: { right: '-42%' },
  glow: { position: 'absolute', alignSelf: 'center' },
  bottleWrap: { alignItems: 'center', zIndex: 2 },
  landRing: { width: 190, height: 26, borderRadius: 999, borderWidth: 2, borderColor: '#ffd97a', marginTop: -14 },
  wordmark: { alignItems: 'center', marginTop: 26 },
  apna: { fontSize: 56, lineHeight: 58, fontWeight: '800', fontFamily: 'BricolageGrotesque_800ExtraBold', color: '#fff6e3' },
  dairy: { fontSize: 56, lineHeight: 58, fontWeight: '800', fontFamily: 'BricolageGrotesque_800ExtraBold', color: '#f2b63d' },
  tagline: { marginTop: 14, fontSize: 16, fontWeight: '600', fontFamily: 'BricolageGrotesque_600SemiBold', color: '#fff6e3', textAlign: 'center' },
  taglineUr: { marginTop: 4, fontSize: 16, fontWeight: '600', color: '#ffd97a', textAlign: 'center' },
  dropWrap: { marginTop: 30, alignItems: 'center', justifyContent: 'center', width: 90, height: 40 },
  ripple: { position: 'absolute', width: 72, height: 24, borderRadius: 999, borderWidth: 2, borderColor: '#ffd97a' },
  dropDot: { width: 12, height: 16, borderRadius: 8, backgroundColor: '#fff6e3' },
});
