// IconMark - the square ApnaDairy brand mark (milk bottle, no text).
// Renders assets/icon.png 1:1. Use inside circular or square frames
// (welcome art, avatars, small headers) where the wide Logo lockup
// does not fit. The wide lockup stays reserved for wide surfaces only.
import React from 'react';
import { Image } from 'react-native';

const icon = require('../../../assets/icon.png');

interface Props {
  size?: number;
  style?: any;
}

/** Square brand mark (1:1). Defaults to 48px. */
export function IconMark({ size = 48, style }: Props) {
  return (
    <Image
      source={icon}
      resizeMode="contain"
      style={[{ width: size, height: size, alignSelf: 'center' }, style]}
    />
  );
}
