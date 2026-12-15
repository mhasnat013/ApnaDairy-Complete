// AppImage — every app picture through expo-image (Glide on Android).
// Why: product photos are 1920x1280 PNGs (1.5-2.8 MB each); React
// Native's built-in Image decodes them at full size and Android left
// the cards blank when many large bitmaps mounted in one list
// (phone test 2026-12-14, v1.0.3). Glide downsamples to the view size
// and caches, so pictures actually show. Same props shape as RN Image
// for the usages in this app: source, style, resizeMode -> contentFit.
import React, { useEffect, useState } from 'react';
import { Image, type ImageProps } from 'expo-image';
import type { ImageStyle, StyleProp } from 'react-native';

const FALLBACK = require('../../../assets/boot-bottle-v123.png');

interface Props {
  source: ImageProps['source'];
  style?: StyleProp<ImageStyle>;
  resizeMode?: 'cover' | 'contain' | 'stretch' | 'center';
  accessibilityLabel?: string;
  accessibilityIgnoresInvertColors?: boolean;
  onLoad?: () => void;
  onError?: () => void;
}

export function AppImage({
  source,
  style,
  resizeMode = 'cover',
  accessibilityLabel,
  onLoad,
  onError,
}: Props) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [source]);
  return (
    <Image
      source={failed ? FALLBACK : source}
      style={style as ImageProps['style']}
      contentFit={failed ? 'contain' : resizeMode === 'stretch' ? 'fill' : resizeMode === 'center' ? 'none' : resizeMode}
      cachePolicy="memory-disk"
      transition={0}
      accessibilityLabel={accessibilityLabel}
      onLoad={onLoad}
      onError={() => { if (!failed) setFailed(true); onError?.(); }}
    />
  );
}
