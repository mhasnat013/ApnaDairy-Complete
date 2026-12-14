// PictureImage — cards carry PICTURES, not just colour (2026-12-14).
// Real photo URI from data wins; only when none exists does it fall
// back to bundled male-only dairy artwork (honest generic picture,
// never presented as that person's/shop's own photo).
import React from 'react';
import { StyleProp, ImageStyle } from 'react-native';
import { AppImage } from './AppImage';

const ART = {
  shop: require('../../../assets/splash-farmer-1.png'),
  farm: require('../../../assets/splash-farmer-2.png'),
  rider: require('../../../assets/splash-rider-welcome.png'),
  milk: require('../../../assets/products/cow-milk.png'),
  manager: require('../../../assets/splash-farmer-3.png'),
} as const;

export type PictureKind = keyof typeof ART;

/** First non-empty photo URL among candidate data fields, else null. */
export function pickPhoto(...candidates: Array<string | null | undefined>): string | null {
  for (const v of candidates) if (typeof v === 'string' && v.trim()) return v.trim();
  return null;
}

export function PictureImage({ uri, kind = 'shop', style, label }: {
  uri?: string | null;
  kind?: PictureKind;
  style?: StyleProp<ImageStyle>;
  label?: string;
}) {
  const real = typeof uri === 'string' && uri.trim() ? uri.trim() : null;
  return (
    <AppImage
      source={real ? { uri: real } : ART[kind]}
      style={style}
      resizeMode="cover"
      accessibilityLabel={label ?? (real ? 'Photo' : 'ApnaDairy picture')}
    />
  );
}
