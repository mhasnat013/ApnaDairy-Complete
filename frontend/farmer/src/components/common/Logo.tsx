// Logo — the official ApnaDairy brand lockup (milk bottle with the
// "Apna Dairy" label, theme colors). Wide 3:1 artwork, so it renders
// width = size * 3, height = size (no rounding — the lockup is a
// full-bleed rectangle).
// It is a PNG because react-native-svg and expo-image are not in
// package.json and metro.config.js has no SVG transformer, so the raw .svg
// cannot be bundled or typechecked.
import React from 'react';
import { Image, ImageStyle, StyleProp } from 'react-native';

const logo = require('../../../assets/logo.png');

interface Props {
  size?: number;
  style?: StyleProp<ImageStyle>;
}

/** Brand lockup (wide 3:1). Defaults to 40px tall. */
export function Logo({ size = 40, style }: Props) {
  return (
    <Image
      source={logo}
      resizeMode="contain"
      style={[{ width: size * 3, height: size }, style]}
    />
  );
}
