// AppImage — shared picture loader for the whole app.
// ROOT FIX 2026-12-15 (Hasnat: grey triangle / black X shapes instead
// of pictures on EVERY screen — splash, welcome, login, farmer,
// customer, rider): pictures were routed through expo-image/Glide,
// which failed to decode on his phone and substituted grey/black
// fallback shapes. v1.2.5 moved bundled pictures to React Native's
// native Image; remote URIs still went through Glide. Now EVERY
// source — bundled require, remote URI, local file URI — renders
// with React Native's native Image only. No Glide anywhere in the
// picture path, so the fallback-shape failure class is gone.
// A failed remote picture falls back to the bundled bottle via
// native Image; if even that fails, a soft green frame shows —
// never a grey shape. Assets are downscaled to <=800px in the repo.
import React, { useEffect, useState } from 'react';
import {
  Image as NativeImage,
  View,
  type ImageSourcePropType,
  type ImageStyle,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

const FALLBACK = require('../../../assets/boot-bottle-v123.png');

interface Props {
  source: ImageSourcePropType;
  style?: StyleProp<ImageStyle>;
  resizeMode?: 'cover' | 'contain' | 'stretch' | 'center';
  accessibilityLabel?: string;
  accessibilityIgnoresInvertColors?: boolean;
  onLoad?: () => void;
  onError?: () => void;
}

function sourceKey(source: ImageSourcePropType): string {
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

  return (
    <NativeImage
      source={failed ? FALLBACK : source}
      style={style}
      resizeMode={failed ? 'contain' : resizeMode}
      accessibilityLabel={accessibilityLabel}
      onLoad={onLoad}
      onError={() => {
        if (!failed) { setFailed(true); onError?.(); }
        else setFallbackFailed(true);
      }}
    />
  );
}
