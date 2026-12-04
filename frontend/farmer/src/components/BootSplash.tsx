// BOOT SPLASH (2026-12-04): 1-second cold-start splash. The app's own milk
// bottle (assets/boot-bottle.png — transparent PNG rendered from the bottle
// in logo.svg; no raster bottle existed in assets) flies in from below and
// fades in, with a loading spinner under it. React Native Animated works on
// native and web (react-native-web), so one implementation serves both.
// useNativeDriver: false — the JS driver works everywhere; the animation
// is 700ms and the parent hides this screen after ~1s.
import React, { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';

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
        <Image
          source={BOTTLE}
          style={{ width: size, height: size }}
          resizeMode="contain"
          accessibilityLabel="ApnaDairy milk bottle"
        />
      </Animated.View>
      <Text style={S.word}>ApnaDairy</Text>
      <ActivityIndicator size="large" color="#ffffff" style={S.spinner} />
    </View>
  );
}

const S = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  bottleWrap: { alignItems: 'center', justifyContent: 'center' },
  word: { fontSize: 30, fontFamily: 'BricolageGrotesque_700Bold', color: '#ffffff', marginTop: 8 },
  spinner: { marginTop: 28 },
});
