// AppImage — shared picture loader for the whole app.
// ROOT FIX 2026-12-15 (Hasnat: grey shapes / missing pictures on
// EVERY screen incl. login logo, 5-6 builds): bundled pictures were
// routed through expo-image/Glide with disk cache + recyclingKey +
// transition. On his phone Glide failed to decode the large bundled
// PNGs (1600x1600 art, 1920x1280 products) and every card/logo showed
// a grey fallback shape. Bundled (numeric require) sources now render
// with React Native's native Image — no Glide, no cache, no recycling
// — which decodes local assets directly. Remote URIs keep expo-image
// (disk cache) and fall back to the bundled bottle via native Image
// on error, so a failed remote picture can never grey out the frame.
// Assets are also downscaled to <=800px in the repo (51MB -> ~10MB).
import React, { useEffect, useState } from 'react';
import { Image as ExpoImage, type ImageProps } from 'expo-image';
import {
  Image as NativeImage,
  View,
  type ImageStyle,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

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

function sourceKey(source: ImageProps['source']): string {
  if (typeof source === 'number') return `asset:${source}`;
  if (source && typeof source === 'object' && 'uri' in source) {
    return `uri:${String((source as { uri?: unknown }).uri ?? '')}`;
  }
  return 'source';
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
  const key = sourceKey(source);
  useEffect(() => { setFailed(false); setFallbackFailed(false); }, [key]);

  if (fallbackFailed) {
    return <View style={[style as StyleProp<ViewStyle>, { backgroundColor: '#e3efe0' }]} accessibilityLabel={accessibilityLabel} />;
  }

  // Bundled asset (or remote failed -> bundled fallback): native Image.
  if (typeof source === 'number' || failed) {
    return (
      <NativeImage
        source={failed ? FALLBACK : (source as number)}
        style={style}
        resizeMode={failed ? 'contain' : resizeMode}
        accessibilityLabel={accessibilityLabel}
        onLoad={onLoad}
        onError={() => { setFallbackFailed(true); onError?.(); }}
      />
    );
  }

  // Remote picture: expo-image with disk cache.
  return (
    <ExpoImage
      source={source}
      style={style as ImageProps['style']}
      contentFit={resizeMode === 'stretch' ? 'fill' : resizeMode === 'center' ? 'none' : resizeMode}
      cachePolicy="disk"
      priority="normal"
      recyclingKey={key}
      accessibilityLabel={accessibilityLabel}
      onLoad={onLoad}
      onError={() => { setFailed(true); onError?.(); }}
    />
  );
}
