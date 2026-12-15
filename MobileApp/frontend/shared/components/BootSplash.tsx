// ApnaDairySplash v1.1.4 — ORIGINAL bottle (Hasnat's logo,
// assets/boot-bottle-v123.png, same bottle as app icon/adaptive/favicon/
// native splash) shown FULL and large, smooth descend + soft land,
// golden silk waves, Apna (cream) Dairy (amber), tagline EN+Urdu.
// All animation on the native driver (transform/opacity only) so it
// stays smooth. SINGLE splash timer owned here via onFinish.
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { AppImage } from '@shared/components/common/AppImage';
import { useReducedMotion } from '@shared/components/common/Animated';
import { TAGLINE } from '@shared/components/BubbleWordmark';

const BOTTLE = require('../../assets/boot-bottle-v123.png');
export const SPLASH_DURATION_MS = 3400;

export function ApnaDairySplash({ onFinish }: { onFinish?: () => void }): React.JSX.Element {
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const drop = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const glow = useRef(new Animated.Value(0)).current;
  const wave = useRef(new Animated.Value(0)).current;
  const apnaIn = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const dairyIn = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const tagIn = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const ripple = useRef(new Animated.Value(0)).current;
  const finished = useRef(false);

  useEffect(() => {
    const t = setTimeout(() => {
      if (!finished.current) { finished.current = true; onFinish?.(); }
    }, reduced ? 900 : SPLASH_DURATION_MS);
    if (reduced) {
      drop.setValue(1); apnaIn.setValue(1); dairyIn.setValue(1); tagIn.setValue(1); glow.setValue(0.7);
      return () => clearTimeout(t);
    }
    const nd = true; // native driver everywhere = smooth 60fps
    const landing = Animated.sequence([
      // Smooth descend, gentle spring land (no bounce easing).
      Animated.spring(drop, { toValue: 1, damping: 15, stiffness: 62, mass: 0.9, useNativeDriver: nd }),
      Animated.parallel([
        Animated.timing(apnaIn, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: nd }),
        Animated.sequence([
          Animated.delay(180),
          Animated.timing(dairyIn, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: nd }),
        ]),
        Animated.sequence([
          Animated.delay(420),
          Animated.timing(tagIn, { toValue: 1, duration: 450, easing: Easing.out(Easing.cubic), useNativeDriver: nd }),
        ]),
      ]),
    ]);
    const loops = [
      Animated.loop(Animated.sequence([
        Animated.timing(glow, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.quad), useNativeDriver: nd }),
        Animated.timing(glow, { toValue: 0.35, duration: 1500, easing: Easing.inOut(Easing.quad), useNativeDriver: nd }),
      ])),
      Animated.loop(Animated.sequence([
        Animated.timing(wave, { toValue: 1, duration: 3200, easing: Easing.inOut(Easing.sin), useNativeDriver: nd }),
        Animated.timing(wave, { toValue: 0, duration: 3200, easing: Easing.inOut(Easing.sin), useNativeDriver: nd }),
      ])),
      Animated.loop(Animated.timing(ripple, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: nd })),
    ];
    landing.start(); loops.forEach((l) => l.start());
    return () => { clearTimeout(t); landing.stop(); loops.forEach((l) => l.stop()); };
  }, [drop, glow, wave, apnaIn, dairyIn, tagIn, ripple, reduced, onFinish]);

  // FULL picture: original bottle large and clear, never cropped.
  const bottleSize = Math.min(width * 0.8, height * 0.42, 360);
  const glowSize = width * 1.25;
  const shift = wave.interpolate({ inputRange: [0, 1], outputRange: [-22, 22] });
  const shiftBack = wave.interpolate({ inputRange: [0, 1], outputRange: [22, -22] });
  const rise = (v: Animated.Value, from: number) => ({
    opacity: v,
    transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }],
  });
  const silkOpacity = glow.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0.85] });

  return (
    <LinearGradient colors={['#04241a', '#07301f', '#0a4530']} locations={[0, 0.55, 1]} style={S.root}>
      {/* Golden glow behind the bottle */}
      <Animated.View pointerEvents="none" style={[S.glow, {
        width: glowSize, height: glowSize, borderRadius: glowSize / 2, top: height * 0.04,
        opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.4, 0.85] }),
        transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.05] }) }],
      }]}>
        <LinearGradient colors={['rgba(255,217,122,0.9)', 'rgba(245,166,35,0.38)', 'transparent']} style={[S.fill, { borderRadius: glowSize / 2 }]} />
      </Animated.View>

      {/* Golden silk waves sweeping in from both sides */}
      <Animated.View pointerEvents="none" style={[S.silk, S.silkLeft, { opacity: silkOpacity, transform: [{ rotate: '-26deg' }, { translateX: shift }] }]}>
        <LinearGradient colors={['transparent', '#f5a623', '#ffd97a', 'transparent']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={S.fill} />
      </Animated.View>
      <Animated.View pointerEvents="none" style={[S.silk, S.silkRight, { opacity: silkOpacity, transform: [{ rotate: '26deg' }, { translateX: shiftBack }] }]}>
        <LinearGradient colors={['transparent', '#ffd97a', '#f5a623', 'transparent']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={S.fill} />
      </Animated.View>
      <Animated.View pointerEvents="none" style={[S.silkThin, S.silkLeftThin, { opacity: silkOpacity, transform: [{ rotate: '-16deg' }, { translateX: shift }] }]}>
        <LinearGradient colors={['transparent', '#e2a93b', 'transparent']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={S.fill} />
      </Animated.View>
      <Animated.View pointerEvents="none" style={[S.silkThin, S.silkRightThin, { opacity: silkOpacity, transform: [{ rotate: '16deg' }, { translateX: shiftBack }] }]}>
        <LinearGradient colors={['transparent', '#e2a93b', 'transparent']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={S.fill} />
      </Animated.View>

      <View style={S.content}>
        {/* Original bottle descends + lands */}
        <Animated.View style={[S.bottleWrap, {
          opacity: drop.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 1] }),
          transform: [
            { translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [-height * 0.38, 0] }) },
            { scale: drop.interpolate({ inputRange: [0, 0.85, 1], outputRange: [0.86, 1.02, 1] }) },
          ],
        }]}>
          <AppImage source={BOTTLE} style={{ width: bottleSize, height: bottleSize }} resizeMode="contain" accessibilityLabel="Apna Dairy milk bottle" />
        </Animated.View>
        <Animated.View pointerEvents="none" style={[S.landRing, {
          opacity: drop.interpolate({ inputRange: [0, 0.8, 1], outputRange: [0, 0, 0.85] }),
          transform: [{ scaleX: drop.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }],
        }]} />

        <View style={S.wordmark}>
          <Animated.Text style={[S.apna, rise(apnaIn, 26)]}>Apna</Animated.Text>
          <Animated.Text style={[S.dairy, rise(dairyIn, 26)]}>Dairy</Animated.Text>
        </View>
        <Animated.View style={rise(tagIn, 16)}>
          <Text style={S.tagline}>{TAGLINE.en}</Text>
          <Text style={S.taglineUr}>{TAGLINE.ur}</Text>
        </Animated.View>

        <View style={S.dropWrap} pointerEvents="none">
          <Animated.View style={[S.ripple, {
            opacity: ripple.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }),
            transform: [{ scale: ripple.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.6] }) }],
          }]} />
          <View style={S.dropDot} />
        </View>
      </View>
    </LinearGradient>
  );
}

/** Back-compat name used by layout/index. */
export function BootSplash({ onFinish }: { onFinish?: () => void }): React.JSX.Element {
  return <ApnaDairySplash onFinish={onFinish} />;
}

const S = StyleSheet.create({
  root: { flex: 1, overflow: 'hidden' },
  fill: { flex: 1, borderRadius: 999 },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 32, zIndex: 2 },
  glow: { position: 'absolute', alignSelf: 'center' },
  silk: { position: 'absolute', width: '120%', height: 84, top: '18%', borderRadius: 999, overflow: 'hidden' },
  silkLeft: { left: '-48%' },
  silkRight: { right: '-48%' },
  silkThin: { position: 'absolute', width: '112%', height: 34, top: '32%', borderRadius: 999, overflow: 'hidden' },
  silkLeftThin: { left: '-44%' },
  silkRightThin: { right: '-44%' },
  bottleWrap: { alignItems: 'center', zIndex: 2 },
  landRing: { width: 220, height: 28, borderRadius: 999, borderWidth: 2, borderColor: '#ffd97a', marginTop: -18 },
  wordmark: { alignItems: 'center', marginTop: 30 },
  apna: { fontSize: 64, lineHeight: 66, fontWeight: '800', fontFamily: 'BricolageGrotesque_800ExtraBold', color: '#fff6e3' },
  dairy: { fontSize: 64, lineHeight: 66, fontWeight: '800', fontFamily: 'BricolageGrotesque_800ExtraBold', color: '#f2b63d' },
  tagline: { marginTop: 16, fontSize: 17, fontWeight: '600', fontFamily: 'BricolageGrotesque_600SemiBold', color: '#fff6e3', textAlign: 'center' },
  taglineUr: { marginTop: 5, fontSize: 17, fontWeight: '600', color: '#ffd97a', textAlign: 'center' },
  dropWrap: { marginTop: 34, alignItems: 'center', justifyContent: 'center', width: 90, height: 40 },
  ripple: { position: 'absolute', width: 72, height: 24, borderRadius: 999, borderWidth: 2, borderColor: '#ffd97a' },
  dropDot: { width: 12, height: 16, borderRadius: 8, backgroundColor: '#fff6e3' },
});
