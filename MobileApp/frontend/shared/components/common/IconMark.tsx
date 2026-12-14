// IconMark - the square ApnaDairy brand mark (concept 01): green/gold bottle WITH
// "Apna Dairy" written on it (assets/boot-bottle.png, transparent
// 1024x1024, square 1:1). Use inside circular or
// square frames (small headers, avatars) where the full Logo does not
// fit; the same artwork, just smaller.
import React from 'react';
import { AppImage } from './AppImage';
import { Image } from 'react-native';

const icon = require('../../../assets/boot-bottle.png');

interface Props {
  size?: number;
  style?: any;
}

/** Square brand mark (1:1). Defaults to 48px. */
export function IconMark({ size = 48, style }: Props) {
  return (
    <AppImage
      source={icon}
      resizeMode="contain"
      style={[{ width: size, height: size, alignSelf: 'center' }, style]}
    />
  );
}
