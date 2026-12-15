// Logo - the NEW ApnaDairy brand lockup (concept 01, 2026-12-14): green/gold bottle WITH
// "Apna Dairy" written on it (assets/boot-bottle-v123.png, transparent
// 1232x1233, square 1:1; verified visually 2026-12-15 — logo-v123.png
// holds identical bytes, boot-bottle is the canonical name).
// `size` is the rendered height (= width, the artwork is square).
// Use on wide surfaces too — the lockup is a square bottle, so it fits
// headers, auth screens and empty states alike (see IconMark, the same
// artwork at small sizes for square frames).
import React from 'react';
import { AppImage } from './AppImage';
import { ImageStyle, StyleProp } from 'react-native';

const logo = require('../../../assets/boot-bottle-v123.png');

interface Props {
  size?: number;
  style?: StyleProp<ImageStyle>;
}

/** Brand lockup (square bottle, 1:1). Defaults to 40px. */
export function Logo({ size = 40, style }: Props) {
  return (
    <AppImage
      source={logo}
      resizeMode="contain"
      style={[{ width: size, height: size, maxWidth: '100%', alignSelf: 'center' }, style]}
    />
  );
}
