// BOOT SPLASH (2026-12-04; restyled 2026-12-13 on Hasnat's order):
// 1-second cold-start splash = his bottle picture's look — the gold-cap
// Apna Dairy bottle (assets/boot-bottle.png) large and centred on the
// cream background of his reference image, dark-green "ApnaDairy"
// wordmark and loading spinner under it. Cream in both light and dark
// mode: the splash is his picture, not the app theme. The bottle flies
// in from below and fades in. React Native Animated works on native and
// web (react-native-web), so one implementation serves both.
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

const BOTTLE = require('../../assets/boot-bottle.png');

// Colours sampled from Hasnat's bottle picture (2026-12-13).
const SPLASH_CREAM = '#f5eee3';
const SPLASH_GREEN = '#26452e';

/** 1-second boot splash: gold-cap bottle on cream + wordmark + spinner. */
export function BootSplash(): React.JSX.Element {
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

  const size = Math.round(Math.min(width * 0.66, 320));
  return (
    <View style={S.root}>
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
          accessibilityLabel="Apna Dairy milk bottle"
        />
        <Text style={S.wordmark}>ApnaDairy</Text>
      </Animated.View>
      <ActivityIndicator size="large" color={SPLASH_GREEN} style={S.spinner} />
    </View>
  );
}

const S = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: SPLASH_CREAM,
  },
  bottleWrap: { alignItems: 'center', justifyContent: 'center' },
  wordmark: {
    marginTop: 4,
    fontSize: 34,
    letterSpacing: 0.5,
    fontFamily: 'BricolageGrotesque_700Bold',
    color: SPLASH_GREEN,
  },
  spinner: { marginTop: 24 },
});
