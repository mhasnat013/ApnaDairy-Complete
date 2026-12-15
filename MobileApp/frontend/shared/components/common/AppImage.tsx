// AppImage — shared picture loader for the whole app.
// FIX 2026-12-15 (giant black X / giant arrow / grey triangle instead
// of pictures on Samsung A06): bundled require() pictures were handed
// to React Native Image as numeric asset ids. On that phone those ids
// resolved to wrong native drawable resources (icon glyphs scaled to
// fill the frame), while the PNG files themselves are correct.
// Now every bundled picture is resolved through expo-asset to a real
// file URI (Asset.fromModule + downloadAsync) and rendered from that
// URI, bypassing numeric drawable-id lookup entirely. Remote URIs
// render directly. A failed picture falls back to the bundled bottle
// (also file-URI resolved); if even that fails, a soft green frame
// shows — never a glyph, triangle or X.
import React, { useEffect, useState } from 'react';
import {
  Image as NativeImage,
  View,
  type ImageSourcePropType,
  type ImageStyle,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Asset } from 'expo-asset';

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

// Resolved file URIs, cached per bundled asset id for the app run.
const uriCache = new Map<number, string>();

async function resolveBundledUri(moduleId: number): Promise<string> {
  const cached = uriCache.get(moduleId);
  if (cached) return cached;
  const asset = Asset.fromModule(moduleId);
  if (!asset.localUri) await asset.downloadAsync();
  const uri = asset.localUri ?? asset.uri;
  if (!uri) throw new Error('asset uri unavailable');
  uriCache.set(moduleId, uri);
  return uri;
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
  const [resolvedUri, setResolvedUri] = useState<string | null>(null);
  const key = sourceKey(source);
  const active: ImageSourcePropType = failed ? FALLBACK : source;

  useEffect(() => { setFailed(false); setFallbackFailed(false); }, [key]);

  useEffect(() => {
    let alive = true;
    if (typeof active !== 'number') {
      setResolvedUri(null);
      return () => { alive = false; };
    }
    const cached = uriCache.get(active);
    if (cached) {
      setResolvedUri(cached);
      return () => { alive = false; };
    }
    setResolvedUri(null);
    resolveBundledUri(active)
      .then((uri) => { if (alive) setResolvedUri(uri); })
      .catch(() => {
        if (!alive) return;
        if (!failed) { setFailed(true); onError?.(); }
        else setFallbackFailed(true);
      });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, failed]);

  if (fallbackFailed) {
    return <View style={[style as StyleProp<ViewStyle>, { backgroundColor: '#e3efe0' }]} accessibilityLabel={accessibilityLabel} />;
  }

  // Bundled picture still resolving to its file URI: soft frame only,
  // never the numeric-id drawable that rendered as a giant glyph.
  if (typeof active === 'number' && !resolvedUri) {
    return <View style={[style as StyleProp<ViewStyle>, { backgroundColor: '#e3efe0' }]} accessibilityLabel={accessibilityLabel} />;
  }

  return (
    <NativeImage
      source={typeof active === 'number' ? { uri: resolvedUri as string } : active}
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
