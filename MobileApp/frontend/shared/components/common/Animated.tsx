// Animations restored 2026-12-15 (Hasnat: pictures/animations not
// showing). ROOT CAUSE: useReducedMotion() was hardcoded to true and
// FadeSlideIn/Pulse/AnimatedTabIcon were static Views, so the splash
// bottle animation and every screen/card animation were silently
// disabled in every build. Now reduced-motion comes from the OS
// accessibility setting (default: animations ON), and the wrappers
// run real native-driver animations (transform/opacity only, no
// Reanimated/Worklets — those crashed Android startup, never re-add).
import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleProp,
  ViewStyle,
} from 'react-native';

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => { if (alive) setReduced(!!v); })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (v) => setReduced(!!v),
    );
    return () => { alive = false; sub.remove(); };
  }, []);
  return reduced;
}

export function FadeSlideIn({ children, delay = 0, style }: {
  children: React.ReactNode; delay?: number; style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) { v.setValue(1); return; }
    const anim = Animated.timing(v, {
      toValue: 1,
      duration: 420,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [v, delay, reduced]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: v,
          transform: [
            { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

export function Pulse({ children, style, min = 0.97 }: {
  children: React.ReactNode; style?: StyleProp<ViewStyle>; min?: number;
}) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduced) { v.setValue(1); return; }
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(v, {
          toValue: min, duration: 800,
          easing: Easing.inOut(Easing.quad), useNativeDriver: true,
        }),
        Animated.timing(v, {
          toValue: 1, duration: 800,
          easing: Easing.inOut(Easing.quad), useNativeDriver: true,
        }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [v, min, reduced]);
  return (
    <Animated.View style={[style, { transform: [{ scale: v }] }]}>
      {children}
    </Animated.View>
  );
}

export function AnimatedTabIcon({ focused, children }: {
  focused: boolean; children: React.ReactNode;
}) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(focused ? 1.12 : 1)).current;
  useEffect(() => {
    if (reduced) { v.setValue(focused ? 1.12 : 1); return; }
    const anim = Animated.spring(v, {
      toValue: focused ? 1.12 : 1,
      damping: 14, stiffness: 220, mass: 0.7,
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [v, focused, reduced]);
  return (
    <Animated.View style={{ transform: [{ scale: v }] }}>
      {children}
    </Animated.View>
  );
}
