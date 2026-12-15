// AppImage — every app picture through expo-image (Glide on Android).
// Why: product photos are 1920x1280 PNGs (1.5-2.8 MB each); React
// Native's built-in Image decodes them at full size and Android left
// the cards blank when many large bitmaps mounted in one list
// (phone test 2026-12-14, v1.0.3). Glide downsamples to the view size
// and caches, so pictures actually show. Same props shape as RN Image
// for the usages in this app: source, style, resizeMode -> contentFit.
import React, { useEffect, useState } from 'react';
import { Image, type ImageProps } from 'expo-image';
import { View, type ImageStyle, type StyleProp, type ViewStyle } from 'react-native';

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
  const [fallbackFailed, setFallbackFailed] = useState(false);
  useEffect(() => { setFailed(false); setFallbackFailed(false); }, [source]);
  // Both the picture AND the bundled fallback failed (e.g. a web deploy
  // missing the asset file): render a plain tinted box in the same frame
  // instead of the browser's broken-image X / grey triangle.
  if (fallbackFailed) {
    return <View style={[style as StyleProp<ViewStyle>, { backgroundColor: '#e3efe0' }]} accessibilityLabel={accessibilityLabel} />;
  }
  return (
    <Image
      source={failed ? FALLBACK : source}
      style={style as ImageProps['style']}
      contentFit={failed ? 'contain' : resizeMode === 'stretch' ? 'fill' : resizeMode === 'center' ? 'none' : resizeMode}
      cachePolicy="memory-disk"
      transition={0}
      accessibilityLabel={accessibilityLabel}
      onLoad={onLoad}
      onError={() => { if (!failed) setFailed(true); else setFallbackFailed(true); onError?.(); }}
    />
  );
}
