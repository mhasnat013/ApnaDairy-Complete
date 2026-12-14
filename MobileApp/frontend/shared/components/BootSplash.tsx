// BOOT SPLASH (v1.1.1) — exact scene from Hasnat's reference image:
// dark forest-green background, golden light waves + glow behind the
// bottle, bottle descends and lands with a milk-splash ripple, big
// "Apna" (cream) / "Dairy" (amber) wordmark, tagline EN + Urdu, milk
// drop ripple at the bottom. Native splash.png is his image itself
// (1080x1920); this animated version plays right after it so the
// bottle landing + golden light movement are seen. RN Animated only,
// no new deps; reduced-motion shows the final frame instantly.
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { AppImage } from '@shared/components/common/AppImage';
import { useReducedMotion } from '@shared/components/common/Animated';
import { TAGLINE } from '@shared/components/BubbleWordmark';

const BOTTLE = require('../../assets/boot-bottle.png');
const GREEN = '#07301f';
const GREEN_DEEP = '#04241a';
const GOLD = '#f5a623';
const GOLD_LIGHT = '#ffd97a';
const CREAM = '#fff6e3';

export function BootSplash(): React.JSX.Element {
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const drop = useRef(new Animated.Value(reduced ? 1 : 0)).current;   // bottle landing
  const glow = useRef(new Animated.Value(0)).current;                  // golden light pulse
  const wave = useRef(new Animated.Value(0)).current;                  // light waves drift
  const textIn = useRef(new Animated.Value(reduced ? 1 : 0)).current;  // wordmark/tagline
  const ripple = useRef(new Animated.Value(0)).current;                // milk drop ripple

  useEffect(() => {
    if (reduced) { drop.setValue(1); textIn.setValue(1); glow.setValue(0.7); return; }
    const landing = Animated.sequence([
      Animated.timing(drop, { toValue: 1, duration: 850, easing: Easing.out(Easing.bounce), useNativeDriver: false }),
      Animated.timing(textIn, { toValue: 1, duration: 500, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
    ]);
    const glowLoop = Animated.loop(Animated.sequence([
      Animated.timing(glow, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
      Animated.timing(glow, { toValue: 0.35, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
    ]));
    const waveLoop = Animated.loop(Animated.sequence([
      Animated.timing(wave, { toValue: 1, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
      Animated.timing(wave, { toValue: 0, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
    ]));
    const rippleLoop = Animated.loop(
      Animated.timing(ripple, { toValue: 1, duration: 1600, easing: Easing.out(Easing.quad), useNativeDriver: false }),
    );
    landing.start(); glowLoop.start(); waveLoop.start(); rippleLoop.start();
    return () => { landing.stop(); glowLoop.stop(); waveLoop.stop(); rippleLoop.stop(); };
  }, [drop, glow, wave, textIn, ripple, reduced]);

  const bottleSize = Math.min(width * 0.58, 250);
  const glowSize = width * 1.15;
  const waveShift = wave.interpolate({ inputRange: [0, 1], outputRange: [-18, 18] });
  const fadeUp = (from: number) => ({
    opacity: textIn,
    transform: [{ translateY: textIn.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }],
  });

  return (
    <View style={S.root}>
      <View pointerEvents="none" style={[S.deepBand, { height: height * 0.34 }]} />

      {/* Golden light waves sweeping from both sides */}
      <Animated.View pointerEvents="none" style={[S.wave, S.waveLeft, {
        opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.75] }),
        transform: [{ rotate: '-24deg' }, { translateX: waveShift }],
      }]} />
      <Animated.View pointerEvents="none" style={[S.wave, S.waveRight, {
        opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.75] }),
        transform: [{ rotate: '24deg' }, { translateX: wave.interpolate({ inputRange: [0, 1], outputRange: [18, -18] }) }],
      }]} />
      <Animated.View pointerEvents="none" style={[S.waveThin, S.waveLeftThin, {
        opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.6] }),
        transform: [{ rotate: '-16deg' }, { translateX: waveShift }],
      }]} />
      <Animated.View pointerEvents="none" style={[S.waveThin, S.waveRightThin, {
        opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.6] }),
        transform: [{ rotate: '16deg' }, { translateX: wave.interpolate({ inputRange: [0, 1], outputRange: [14, -14] }) }],
      }]} />

      {/* Golden glow halo behind the bottle */}
      <Animated.View pointerEvents="none" style={[S.glow, {
        width: glowSize, height: glowSize, borderRadius: glowSize / 2,
        top: height * 0.1,
        opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.8] }),
        transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.06] }) }],
      }]} />
      <Animated.View pointerEvents="none" style={[S.glowCore, {
        width: glowSize * 0.55, height: glowSize * 0.55, borderRadius: glowSize * 0.275,
        top: height * 0.17,
        opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0.95] }),
      }]} />

      {/* Light beams rising from the bottle cap */}
      <Animated.View pointerEvents="none" style={[S.beam, {
        top: height * 0.04,
        opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.3, 0.85] }),
        transform: [{ scaleY: glow.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.15] }) }],
      }]} />

      {/* Bottle descends and lands */}
      <Animated.View style={[S.bottleWrap, {
        marginTop: height * 0.13,
        opacity: drop.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0, 1, 1] }),
        transform: [
          { translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [-height * 0.34, 0] }) },
          { scale: drop.interpolate({ inputRange: [0, 0.8, 1], outputRange: [0.82, 1.03, 1] }) },
        ],
      }]}>
        <AppImage source={BOTTLE} style={{ width: bottleSize, height: bottleSize }}
          resizeMode="contain" accessibilityLabel="Apna Dairy milk bottle" />
      </Animated.View>

      {/* Landing splash ring under the bottle */}
      <Animated.View pointerEvents="none" style={[S.landRing, {
        opacity: drop.interpolate({ inputRange: [0, 0.75, 1], outputRange: [0, 0, 0.85] }),
        transform: [{ scaleX: drop.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }],
      }]} />

      <Animated.View style={[S.wordmark, fadeUp(34)]}>
        <Text style={S.apna}>Apna</Text>
        <Text style={S.dairy}>Dairy</Text>
      </Animated.View>

      <Animated.View style={[S.taglineWrap, fadeUp(22)]}>
        <Text style={S.tagline}>{TAGLINE.en}</Text>
        <Text style={S.taglineUr}>{TAGLINE.ur}</Text>
      </Animated.View>

      {/* Milk drop + expanding ripple */}
      <Animated.View style={[S.dropWrap, fadeUp(14)]}>
        <View style={S.dropDot} />
        <Animated.View pointerEvents="none" style={[S.ripple, {
          opacity: ripple.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0] }),
          transform: [{ scaleX: ripple.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1.5] }) }],
        }]} />
        <View style={S.rippleBase} />
      </Animated.View>
    </View>
  );
}

const S = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', overflow: 'hidden', backgroundColor: GREEN, paddingHorizontal: 20 },
  deepBand: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: GREEN_DEEP, borderTopLeftRadius: 220, borderTopRightRadius: 220, opacity: 0.75 },
  wave: { position: 'absolute', width: '85%', height: 92, borderRadius: 60, backgroundColor: GOLD },
  waveLeft: { top: '24%', left: '-48%' },
  waveRight: { top: '24%', right: '-48%' },
  waveThin: { position: 'absolute', width: '75%', height: 34, borderRadius: 24, backgroundColor: GOLD_LIGHT },
  waveLeftThin: { top: '35%', left: '-44%' },
  waveRightThin: { top: '35%', right: '-44%' },
  glow: { position: 'absolute', alignSelf: 'center', backgroundColor: GOLD },
  glowCore: { position: 'absolute', alignSelf: 'center', backgroundColor: GOLD_LIGHT },
  beam: { position: 'absolute', alignSelf: 'center', width: 54, height: 130, borderRadius: 30, backgroundColor: GOLD_LIGHT },
  bottleWrap: { alignItems: 'center', justifyContent: 'center', zIndex: 2 },
  landRing: { width: 190, height: 26, borderRadius: 95, borderWidth: 3, borderColor: GOLD_LIGHT, marginTop: -16 },
  wordmark: { marginTop: 18, alignItems: 'center', zIndex: 2 },
  apna: { fontSize: 64, lineHeight: 66, fontFamily: 'BricolageGrotesque_800ExtraBold', color: CREAM, textAlign: 'center' },
  dairy: { fontSize: 64, lineHeight: 66, fontFamily: 'BricolageGrotesque_800ExtraBold', color: GOLD, textAlign: 'center' },
  taglineWrap: { marginTop: 14, alignItems: 'center', zIndex: 2 },
  tagline: { fontSize: 17, fontFamily: 'BricolageGrotesque_600SemiBold', color: CREAM, textAlign: 'center' },
  taglineUr: { fontSize: 17, fontFamily: 'BricolageGrotesque_600SemiBold', color: GOLD_LIGHT, textAlign: 'center', marginTop: 5 },
  dropWrap: { marginTop: 30, alignItems: 'center', zIndex: 2 },
  dropDot: { width: 13, height: 17, borderRadius: 8, backgroundColor: CREAM },
  ripple: { width: 74, height: 18, borderRadius: 40, borderWidth: 2, borderColor: GOLD, marginTop: 5, position: 'absolute', top: 20 },
  rippleBase: { width: 52, height: 13, borderRadius: 30, borderWidth: 2, borderColor: GOLD, marginTop: 6 },
});
