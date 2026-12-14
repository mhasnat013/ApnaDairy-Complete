// Golden silk waves (v1.1.2, Hasnat): yellow/golden silk ribbons like
// the boot splash, sweeping in from both sides, plus thinner Google
// blue/red/green silk ribbons for contrast colour. Decorative only,
// pointerEvents none, drifting slowly; reduced-motion = still frame.
// Place inside a relative/overflow-hidden parent behind content.
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';
import { useReducedMotion } from '@shared/components/common/Animated';

export function GoldenSilkWaves({ intensity = 1 }: { intensity?: number }): React.JSX.Element {
  const { colors: c } = useTheme();
  const reduced = useReducedMotion();
  const drift = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) return undefined;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(drift, { toValue: 1, duration: 3200, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
      Animated.timing(drift, { toValue: 0, duration: 3200, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [drift, reduced]);
  const shift = drift.interpolate({ inputRange: [0, 1], outputRange: [-14, 14] });
  const shiftBack = drift.interpolate({ inputRange: [0, 1], outputRange: [14, -14] });
  const o = (v: number) => v * intensity;
  return (
    <View pointerEvents="none" style={S.root}>
      {/* Golden silk main ribbons, both sides */}
      <Animated.View style={[S.silk, S.left, { backgroundColor: c.secondary, opacity: o(0.5), transform: [{ rotate: '-22deg' }, { translateX: shift }] }]} />
      <Animated.View style={[S.silk, S.right, { backgroundColor: c.gYellow, opacity: o(0.45), transform: [{ rotate: '22deg' }, { translateX: shiftBack }] }]} />
      <Animated.View style={[S.silkThin, S.leftThin, { backgroundColor: c.accent, opacity: o(0.55), transform: [{ rotate: '-14deg' }, { translateX: shift }] }]} />
      <Animated.View style={[S.silkThin, S.rightThin, { backgroundColor: c.secondary, opacity: o(0.5), transform: [{ rotate: '14deg' }, { translateX: shiftBack }] }]} />
      {/* Contrast silk: Google blue / red / green thin ribbons */}
      <Animated.View style={[S.ribbon, S.blue, { backgroundColor: c.gBlue, opacity: o(0.28), transform: [{ rotate: '-18deg' }, { translateX: shiftBack }] }]} />
      <Animated.View style={[S.ribbon, S.red, { backgroundColor: c.gRed, opacity: o(0.24), transform: [{ rotate: '18deg' }, { translateX: shift }] }]} />
      <Animated.View style={[S.ribbon, S.green, { backgroundColor: c.gGreen, opacity: o(0.26), transform: [{ rotate: '-10deg' }, { translateX: shift }] }]} />
      {/* Soft golden glow core */}
      <Animated.View style={[S.glow, { backgroundColor: c.gYellow, opacity: drift.interpolate({ inputRange: [0, 1], outputRange: [o(0.12), o(0.22)] }) }]} />
    </View>
  );
}

const S = StyleSheet.create({
  root: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' },
  silk: { position: 'absolute', width: '85%', height: 64, borderRadius: 999 },
  left: { top: '6%', left: '-38%' },
  right: { top: '10%', right: '-38%' },
  silkThin: { position: 'absolute', width: '80%', height: 26, borderRadius: 999 },
  leftThin: { top: '22%', left: '-34%' },
  rightThin: { top: '26%', right: '-34%' },
  ribbon: { position: 'absolute', width: '70%', height: 16, borderRadius: 999 },
  blue: { top: '38%', left: '-30%' },
  red: { top: '46%', right: '-30%' },
  green: { bottom: '14%', left: '-28%' },
  glow: { position: 'absolute', width: 320, height: 320, borderRadius: 160, alignSelf: 'center', top: '18%' },
});
