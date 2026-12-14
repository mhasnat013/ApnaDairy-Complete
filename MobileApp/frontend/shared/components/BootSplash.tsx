// BOOT SPLASH (2026-12-04; cream restyle reverted 2026-12-13 on
// Hasnat's order — splash keeps the in-app Google colour scheme):
// 1-second cold-start splash on the deep-blue splash background
// (c.splashGreen #173a28, same in light and dark). The bottle logo
// (assets/boot-bottle.png — the gold-cap bottle WITH "Apna Dairy"
// written on it, same artwork as the app icon/favicon, transparent
// background) flies in from below and fades in, with a white loading
// spinner under it. The lockup already carries the name, so no
// separate wordmark is rendered below it. React Native Animated works
// on native and web (react-native-web), so one implementation serves
// both.
// useNativeDriver: false — the JS driver works everywhere; the animation
// is 700ms and the parent hides this screen after ~1s.
import React, { useEffect, useRef } from 'react';
import { AppImage } from '@shared/components/common/AppImage';
import {
  ActivityIndicator,
  Animated,
  Easing,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';

const BOTTLE = require('../../assets/boot-bottle.png');

/** 1-second boot splash: bottle flies in + loading indicator. */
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

  const size = Math.round(Math.min(width * 0.5, 220));
  return (
    <View style={[S.root, { backgroundColor: c.splashGreen }]}>
      <Animated.View
        style={[
          S.bottleWrap,
          {
            opacity: fly,
            transform: [
              { translateY: fly.interpolate({ inputRange: [0, 1], outputRange: [120, 0] }) },
              { scale: fly.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) },
            ],
          },
        ]}
      >
        <AppImage
          source={BOTTLE}
          style={{ width: size, height: size }}
          resizeMode="contain"
          accessibilityLabel="Apna Dairy milk bottle"
        />
      </Animated.View>
      <ActivityIndicator size="large" color={c.white} style={S.spinner} />
    </View>
  );
}

const S = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  bottleWrap: { alignItems: 'center', justifyContent: 'center' },
  spinner: { marginTop: 28 },
});
