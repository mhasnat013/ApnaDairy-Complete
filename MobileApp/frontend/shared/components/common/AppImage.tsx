// AppImage — every app picture through expo-image (Glide on Android).
// PICTURE FIX 2026-12-15 (Hasnat: pictures blank / same bottle logo
// on cards, 5-6 builds): bundled art is 1600x1600 and product photos
// 1920x1280 PNGs, and home mounts dozens of them at once in one
// ScrollView. cachePolicy "memory-disk" kept every decoded bitmap in
// Glide's memory cache on a low-RAM phone, so loads failed/evicted
// and cards fell back to the bottle or a blank tinted box. Now:
// disk cache only (decoded bitmaps are not hoarded in RAM), a short
// fade transition so pictures visibly arrive, and a recyclingKey per
// source so a reused view never shows the previous picture.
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
      cachePolicy="disk"
      priority="normal"
      recyclingKey={failed ? 'fallback' : key}
      transition={180}
      accessibilityLabel={accessibilityLabel}
      onLoad={onLoad}
      onError={() => { if (!failed) setFailed(true); else setFallbackFailed(true); onError?.(); }}
    />
  );
}
