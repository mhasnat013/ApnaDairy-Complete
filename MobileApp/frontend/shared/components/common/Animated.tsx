// Shared animation helpers (v1.1.1) — RN Animated only, no new deps.
// FadeSlideIn: card/section entrance. Pulse: gentle loading/hero glow.
// AnimatedTabIcon: focused tab icon springs up. All respect the OS
// reduced-motion setting (instant, no movement).
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleProp, ViewStyle } from 'react-native';

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((v) => { if (alive) setReduced(!!v); })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v: boolean) => setReduced(!!v));
    return () => { alive = false; sub?.remove?.(); };
  }, []);
  return reduced;
}

export function FadeSlideIn({ children, delay = 0, style }: {
  children: React.ReactNode; delay?: number; style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { v.setValue(1); return; }
    const a = Animated.timing(v, {
      toValue: 1, duration: 380, delay, easing: Easing.out(Easing.cubic), useNativeDriver: false,
    });
    a.start();
    return () => a.stop();
  }, [v, delay, reduced]);
  return (
    <Animated.View style={[style, {
      opacity: v,
      transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
    }]}>
      {children}
    </Animated.View>
  );
}

export function Pulse({ children, style, min = 0.55 }: {
  children: React.ReactNode; style?: StyleProp<ViewStyle>; min?: number;
}) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduced) { v.setValue(1); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: min, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
      Animated.timing(v, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [v, min, reduced]);
  return <Animated.View style={[style, { opacity: v }]}>{children}</Animated.View>;
}

export function AnimatedTabIcon({ focused, children }: { focused: boolean; children: React.ReactNode }) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(focused ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { v.setValue(focused ? 1 : 0); return; }
    const a = Animated.spring(v, { toValue: focused ? 1 : 0, friction: 5, tension: 140, useNativeDriver: false });
    a.start();
    return () => a.stop();
  }, [v, focused, reduced]);
  return (
    <Animated.View style={{
      transform: [
        { scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] }) },
        { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -2] }) },
      ],
    }}>
      {children}
    </Animated.View>
  );
}
