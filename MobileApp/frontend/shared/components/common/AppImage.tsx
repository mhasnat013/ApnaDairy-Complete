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

interface Props {
  source: ImageSourcePropType;
  /** Distinct artwork to show if `source` fails to load (one or many, tried in order). */
  fallbackSource?: ImageSourcePropType | ImageSourcePropType[];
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

// Explicit public URL per bundled asset id, registered by the modules
// that own the artwork (PictureImage, productImages). In a release APK
// the bundled asset's name may be hashed, so guessing the internet file
// name from it is unreliable; the registered URL is exact and verified.
const registeredUrls = new Map<number, string>();
export function registerPictureUrl(moduleId: number, uri: string): number {
  if (typeof moduleId === 'number' && uri) registeredUrls.set(moduleId, uri);
  return moduleId;
}

// EVERY bundled picture the app can show is registered here, once, at
// AppImage module load — the exact public URL for each (all verified
// HTTP 200 image/png on the public host 2026-12-16). Registration must
// NOT live only in PictureImage/productImages: those modules are not
// imported before the welcome/onboarding story slides, so their
// side-effect registrations never ran there and the story heroes +
// bottom milk picture showed a blank pale frame (Hasnat's v1.4.6
// screenshots 2026-12-16), exactly like the bottle logo before it was
// registered here. Without a registered URL the release build guesses
// the internet file name from the hashed bundled asset name, every
// candidate fails, and only the soft pale frame shows. Same Metro
// module id everywhere, so one registration covers every caller
// (splash, welcome/story, role selection, rider onboarding, cards).
const BUNDLED_PICTURES: Array<[number, string]> = [
  [require('../../../assets/boot-bottle-v123.png'), 'boot-bottle-v123.png'],
  [require('../../../assets/welcome-milk-v123.png'), 'welcome-milk-v123.png'],
  [require('../../../assets/welcome-farm-v123.png'), 'welcome-farm-v123.png'],
  [require('../../../assets/splash-cow-v123.png'), 'splash-cow-v123.png'],
  [require('../../../assets/splash-customer-1-v123.png'), 'splash-customer-1-v123.png'],
  [require('../../../assets/splash-customer-2-v123.png'), 'splash-customer-2-v123.png'],
  [require('../../../assets/splash-customer-3-v123.png'), 'splash-customer-3-v123.png'],
  [require('../../../assets/splash-customer-4-v123.png'), 'splash-customer-4-v123.png'],
  [require('../../../assets/splash-farmer-1-v123.png'), 'splash-farmer-1-v123.png'],
  [require('../../../assets/splash-farmer-2-v123.png'), 'splash-farmer-2-v123.png'],
  [require('../../../assets/splash-farmer-3-v123.png'), 'splash-farmer-3-v123.png'],
  [require('../../../assets/splash-farmer-4-v123.png'), 'splash-farmer-4-v123.png'],
  [require('../../../assets/splash-rider-welcome-v123.png'), 'splash-rider-welcome-v123.png'],
  [require('../../../assets/splash-rider-verify-v123.png'), 'splash-rider-verify-v123.png'],
  [require('../../../assets/splash-rider-earn-v123.png'), 'splash-rider-earn-v123.png'],
  [require('../../../assets/splash-rider-chat-v123.png'), 'splash-rider-chat-v123.png'],
  [require('../../../assets/card-shopfront-v123.png'), 'card-shopfront-v123.png'],
  [require('../../../assets/card-manager-counter-v123.png'), 'card-manager-counter-v123.png'],
  [require('../../../assets/card-buffalo-farm-v123.png'), 'card-buffalo-farm-v123.png'],
  [require('../../../assets/ai-cow-v123.png'), 'ai-cow-v123.png'],
  [require('../../../assets/products/cow-milk-v123.png'), 'products/cow-milk-v123.png'],
  [require('../../../assets/products/buffalo-milk-v123.png'), 'products/buffalo-milk-v123.png'],
  [require('../../../assets/products/mixed-milk-v123.png'), 'products/mixed-milk-v123.png'],
  [require('../../../assets/products/desi-ghee-v123.png'), 'products/desi-ghee-v123.png'],
  [require('../../../assets/products/cheese-v123.png'), 'products/cheese-v123.png'],
  [require('../../../assets/products/butter-v123.png'), 'products/butter-v123.png'],
  [require('../../../assets/products/yogurt-v123.png'), 'products/yogurt-v123.png'],
  [require('../../../assets/products/cream-v123.png'), 'products/cream-v123.png'],
  [require('../../../assets/products/lassi-v123.png'), 'products/lassi-v123.png'],
];
for (const [moduleId, file] of BUNDLED_PICTURES) {
  registerPictureUrl(moduleId, `${INTERNET_BASE}/${file}`);
}

function internetCandidates(asset: Asset): string[] {
  const rawName = String(asset.name ?? '').split('/').pop() ?? '';
  const name = rawName
    .replace(/\.(png|jpe?g|webp)$/i, '')
    .replace(/@\d+x$/i, '');
  const type = /^(png|jpe?g|webp)$/i.test(String(asset.type ?? ''))
    ? String(asset.type).toLowerCase()
    : 'png';
  if (!/^[a-z0-9-_]+$/i.test(name)) return [];
  // Product art lives under /products/; the root path returns the SPA
  // HTML shell (200 text/html) for product names, which wasted a stage
  // on every card. Try products first, then root. No bottle here:
  // the bottle must never mask a failed distinct picture.
  return [
    `${INTERNET_BASE}/products/${name}.${type}`,
    `${INTERNET_BASE}/${name}.${type}`,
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
  const registered = registeredUrls.get(moduleId);
  const candidates = [
    ...(registered ? [registered] : []),
    ...(fileUri ? [fileUri] : []),
    ...internet,
  ].filter((u, i, all) => u && all.indexOf(u) === i);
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
  const fallbackList = fallbackSource
    ? Array.isArray(fallbackSource) ? fallbackSource : [fallbackSource]
    : [];
  const key = `${sourceKey(source)}|${fallbackList.map(sourceKey).join(',')}`;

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
      const fallback: string[] = [];
      for (const fb of fallbackList) {
        if (typeof fb === 'number' && fb !== source) {
          fallback.push(...await bundledCandidates(fb).catch(() => [] as string[]));
        } else if (fb && typeof fb === 'object' && 'uri' in fb) {
          const u = String((fb as { uri?: unknown }).uri ?? '');
          if (u) fallback.push(u);
        }
      }
      // No universal bottle last resort (2026-12-16): it masked every
      // failed distinct picture as the same bottle on every card.
      // Logo callers pass the bottle itself as source, so they are
      // unaffected; a truly failed card shows the soft frame.
      const list = [...primary, ...fallback].filter(
        (u, i, all) => u && all.indexOf(u) === i,
      );
      if (alive) setCandidates(list);
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const uri = candidates?.[stage];
  const [loadedStage, setLoadedStage] = useState(-1);
  useEffect(() => {
    if (!uri || loadedStage === stage) return;
    const id = setTimeout(() => {
      if (candidates && stage + 1 < candidates.length) setStage(stage + 1);
    }, 3500);
    return () => clearTimeout(id);
  }, [uri, stage, candidates, loadedStage]);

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
      resizeMode={resizeMode}
      accessibilityLabel={accessibilityLabel}
      onLoad={() => { setLoadedStage(stage); onLoad?.(); }}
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
