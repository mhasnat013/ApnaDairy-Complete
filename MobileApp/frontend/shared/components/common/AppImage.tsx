// AppImage — shared picture loader for the whole app.
// FIX 2026-12-15 (grey triangle / giant X instead of pictures on
// Samsung A06, login logo included): bundled require() pictures handed
// to React Native Image as numeric asset ids resolved to wrong native
// drawable glyphs on that phone. Stage 1 resolves the bundled picture
// through expo-asset to a real file URI. If that fails, hangs, or the
// image errors, stage 2 loads the same picture from the internet
// (the project's own public Vercel copy at /pictures/, then
// /pictures/products/ — the GitHub repo is private, so raw
// repository URLs do not work; Vercel serves these publicly). A
// caller may pass fallbackSource (its own distinct bundled artwork):
// that is tried before the bottle logo, so a failed shop/product
// photo never collapses every card to the same bottle picture
// (screenshot fix 2026-12-15). The bottle is only the last resort
// for logo-type pictures. Only if every stage fails does a soft
// green frame show — never a glyph, triangle or X.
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

const INTERNET_BASE =
  'https://apnadairy-mobile-web.vercel.app/pictures';
const INTERNET_BOTTLE = `${INTERNET_BASE}/boot-bottle-v123.png`;

interface Props {
  source: ImageSourcePropType;
  /** Distinct bundled artwork to show if `source` fails to load. */
  fallbackSource?: ImageSourcePropType;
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

// Candidate URIs per bundled asset id, cached for the app run.
const candidateCache = new Map<number, string[]>();

function internetCandidates(asset: Asset): string[] {
  const rawName = String(asset.name ?? '').split('/').pop() ?? '';
  const name = rawName
    .replace(/\.(png|jpe?g|webp)$/i, '')
    .replace(/@\d+x$/i, '');
  const type = /^(png|jpe?g|webp)$/i.test(String(asset.type ?? ''))
    ? String(asset.type).toLowerCase()
    : 'png';
  if (!/^[a-z0-9-_]+$/i.test(name)) return [INTERNET_BOTTLE];
  return [
    `${INTERNET_BASE}/${name}.${type}`,
    `${INTERNET_BASE}/products/${name}.${type}`,
    INTERNET_BOTTLE,
  ];
}

async function bundledCandidates(moduleId: number): Promise<string[]> {
  const cached = candidateCache.get(moduleId);
  if (cached) return cached;
  const asset = Asset.fromModule(moduleId);
  const internet = internetCandidates(asset);
  let fileUri: string | null = null;
  try {
    if (!asset.localUri) {
      await Promise.race([
        asset.downloadAsync(),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('asset resolve timeout')), 3000),
        ),
      ]);
    }
    const uri = asset.localUri ?? '';
    // Only a real file/content URI is trusted. Anything else (resource
    // or drawable URIs) is what rendered as a grey triangle glyph.
    if (/^(file|content):\/\//.test(uri)) fileUri = uri;
  } catch {
    fileUri = null;
  }
  const candidates = fileUri ? [fileUri, ...internet] : internet;
  candidateCache.set(moduleId, candidates);
  return candidates;
}

export function AppImage({
  source,
  fallbackSource,
  style,
  resizeMode = 'cover',
  accessibilityLabel,
  onLoad,
  onError,
}: Props) {
  const [candidates, setCandidates] = useState<string[] | null>(null);
  const [stage, setStage] = useState(0);
  const key = `${sourceKey(source)}|${fallbackSource ? sourceKey(fallbackSource) : ''}`;

  useEffect(() => {
    let alive = true;
    setStage(0);
    setCandidates(null);
    (async () => {
      // Primary candidates first, then the caller's distinct fallback
      // artwork, then (last resort only) the bottle logo. De-duped so
      // a failing URL is never retried as the next stage.
      const primary: string[] =
        typeof source === 'number'
          ? await bundledCandidates(source).catch(() => [] as string[])
          : source && typeof source === 'object' && 'uri' in source
            ? [String((source as { uri?: unknown }).uri ?? '')].filter(Boolean)
            : [];
      const fallback: string[] =
        typeof fallbackSource === 'number' && fallbackSource !== source
          ? await bundledCandidates(fallbackSource).catch(() => [] as string[])
          : [];
      const list = [
        ...primary.filter((u) => u !== INTERNET_BOTTLE),
        ...fallback.filter((u) => u !== INTERNET_BOTTLE),
        INTERNET_BOTTLE,
      ].filter((u, i, all) => u && all.indexOf(u) === i);
      if (alive) setCandidates(list.length ? list : [INTERNET_BOTTLE]);
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const uri = candidates?.[stage];

  // Still resolving, or every stage failed: soft frame only.
  if (!uri) {
    return (
      <View
        style={[style as StyleProp<ViewStyle>, { backgroundColor: '#e3efe0' }]}
        accessibilityLabel={accessibilityLabel}
      />
    );
  }

  return (
    <NativeImage
      source={{ uri }}
      style={style}
      resizeMode={uri === INTERNET_BOTTLE && stage > 0 ? 'contain' : resizeMode}
      accessibilityLabel={accessibilityLabel}
      onLoad={onLoad}
      onError={() => {
        if (candidates && stage + 1 < candidates.length) {
          setStage(stage + 1);
        } else {
          setStage(candidates ? candidates.length : 0);
          onError?.();
        }
      }}
    />
  );
}
