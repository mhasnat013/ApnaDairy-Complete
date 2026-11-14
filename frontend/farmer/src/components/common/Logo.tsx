// Logo - the official ApnaDairy brand lockup (milk bottle with the
// "Apna Dairy" label, theme colors). Wide artwork, 2688x864 px, so the
// true ratio is 2688 / 864 = 3.11:1 (not 3:1 - the old 3:1 ratio
// letterboxed ~1-2 px under resizeMode="contain").
// The rendered width is capped to the available screen width so the
// lockup can never overflow a narrow phone (a 360 px phone has only
// 320 px of content width once the Screen padding is removed).
// Use only on wide surfaces - never inside circles or cards
// (see IconMark for square frames).
// It is a PNG because react-native-svg and expo-image are not in
// package.json and metro.config.js has no SVG transformer, so the raw .svg
// cannot be bundled or typechecked.
import React from 'react';
import { Image, ImageStyle, StyleProp, useWindowDimensions } from 'react-native';

const logo = require('../../../assets/logo.png');

// True artwork ratio of assets/logo.png (2688x864).
const LOGO_ASPECT_RATIO = 2688 / 864;

// Horizontal inset of the Screen container (paddingHorizontal 20 each side).
const SCREEN_HORIZONTAL_INSET = 40;

interface Props {
  size?: number;
  style?: StyleProp<ImageStyle>;
}

/** Brand lockup (wide 3.11:1). Defaults to 40px tall. Width is capped to
 *  the available screen width, so it can never overflow its container. */
export function Logo({ size = 40, style }: Props) {
  const { width: windowWidth } = useWindowDimensions();
  const maxWidth = Math.max(0, windowWidth - SCREEN_HORIZONTAL_INSET);
  const width = Math.min(size * LOGO_ASPECT_RATIO, maxWidth);
  const height = width / LOGO_ASPECT_RATIO;
  return (
    <Image
      source={logo}
      resizeMode="contain"
      style={[{ width, height, maxWidth: '100%', alignSelf: 'center' }, style]}
    />
  );
}
