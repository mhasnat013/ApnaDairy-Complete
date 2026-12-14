// Babel config for the ApnaDairy unified Expo app (Customer + Farmer + Rider).
//
// CRASH FIX 2026-12-14 (round 3): NativeWind removed entirely. No screen
// uses className (verified: zero occurrences across Customer/Farmer/Rider/
// shared), yet the nativewind/babel preset + jsxImportSource pulled
// react-native-css-interop's native runtime — and through it
// react-native-reanimated/worklets — into the Android startup path, where
// the app crashed instantly on launch while web worked. All styling is
// StyleSheet/theme tokens, so plain babel-preset-expo is the whole config.
module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
  };
};
