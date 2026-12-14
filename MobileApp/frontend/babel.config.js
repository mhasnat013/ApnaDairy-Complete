// Babel config for the ApnaDairy unified Expo app (Customer + Farmer + Rider).
// NativeWind v4: 'nativewind/babel' is a PRESET (not a plugin) — it wires
// the className transform (react-native-css-interop) plus the JSX runtime.
// jsxImportSource: 'nativewind' keeps babel-preset-expo's JSX transform
// aligned with NativeWind's runtime.
//
// CRASH FIX 2026-12-14: react-native-css-interop's NATIVE runtime imports
// react-native-reanimated, which requires the Worklets Babel plugin.
// Without it the Android app crashed instantly on launch ("closed because
// this app has a bug") while web worked fine. The plugin must be LAST.
module.exports = function (api) {
  api.cache(true);
  return {
    presets: [
      ['babel-preset-expo', { jsxImportSource: 'nativewind' }],
      'nativewind/babel',
    ],
    plugins: ['react-native-worklets/plugin'],
  };
};
