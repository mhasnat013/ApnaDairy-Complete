// PictureImage — cards carry PICTURES, not just colour (2026-12-14).
// Single/detail pictures: a real photo URI from data wins. In a LIST
// (caller passes `index`) distinct bundled artwork wins instead:
// seeded data gave every shop/product the same bottle picture, so
// rails showed one identical bottle on every card (screenshot
// 2026-12-15). Artwork is honest generic dairy art (male-only),
// never presented as that person's/shop's own photo.
//
// VARIETY FIX (2026-12-14, Hasnat: "same cartoon picture repeating
// everywhere"): each kind now has a POOL of distinct bundled pictures
// (17 cartoon scenes + product photos), and the pick rotates by a
// stable hash of the card's seed (shop/manager/rider/product id) so
// different shops/managers get different pictures. When the caller
// also passes its list `index`, the pick advances by index, which
// guarantees two neighbouring cards in a list/carousel NEVER show the
// same picture — even when the same shop repeats in a marquee.
// Pools differ per screen type (partner banner vs nearby rail vs
// farmer manager vs rider vs hero vs story), and the kind is salted
// into the hash, so the same shop does not get the same artwork on
// two different screens.
import React, { useEffect, useState } from 'react';
import { StyleProp, ImageStyle } from 'react-native';
import { AppImage } from './AppImage';

// Static requires (Metro needs literal paths — no dynamic require).
// Explicit public picture URLs (2026-12-16): in a release APK the
// bundled asset's name is hashed, so deriving the internet file name
// from it failed and every card fell back to the same bottle. These
// exact URLs are verified 200 image/png on the public Vercel copy;
// the same files are bundled via assetBundlePatterns for offline.
const PIC = 'https://apnadairy-mobile-web.vercel.app/pictures';
const ART = {
  cow: { uri: `${PIC}/splash-cow-v123.png` },
  customer1: { uri: `${PIC}/splash-customer-1-v123.png` },
  customer2: { uri: `${PIC}/splash-customer-2-v123.png` },
  customer3: { uri: `${PIC}/splash-customer-3-v123.png` },
  customer4: { uri: `${PIC}/splash-customer-4-v123.png` },
  farmer1: { uri: `${PIC}/splash-farmer-1-v123.png` },
  farmer2: { uri: `${PIC}/splash-farmer-2-v123.png` },
  farmer3: { uri: `${PIC}/splash-farmer-3-v123.png` },
  farmer4: { uri: `${PIC}/splash-farmer-4-v123.png` },
  riderWelcome: { uri: `${PIC}/splash-rider-welcome-v123.png` },
  riderVerify: { uri: `${PIC}/splash-rider-verify-v123.png` },
  riderEarn: { uri: `${PIC}/splash-rider-earn-v123.png` },
  riderChat: { uri: `${PIC}/splash-rider-chat-v123.png` },
  shopfront: { uri: `${PIC}/card-shopfront-v123.png` },
  managerCounter: { uri: `${PIC}/card-manager-counter-v123.png` },
  buffaloFarm: { uri: `${PIC}/card-buffalo-farm-v123.png` },
  bottlesCrate: { uri: `${PIC}/card-bottles-crate-v123.png` },
  welcomeFarm: { uri: `${PIC}/welcome-farm-v123.png` },
  welcomeMilk: { uri: `${PIC}/welcome-milk-v123.png` },
  cowMilk: { uri: `${PIC}/products/cow-milk-v123.png` },
  buffaloMilk: { uri: `${PIC}/products/buffalo-milk-v123.png` },
  mixedMilk: { uri: `${PIC}/products/mixed-milk-v123.png` },
  lassi: { uri: `${PIC}/products/lassi-v123.png` },
  yogurt: { uri: `${PIC}/products/yogurt-v123.png` },
  cream: { uri: `${PIC}/products/cream-v123.png` },
  butter: { uri: `${PIC}/products/butter-v123.png` },
  cheese: { uri: `${PIC}/products/cheese-v123.png` },
  desiGhee: { uri: `${PIC}/products/desi-ghee-v123.png` },
} as const;

const POOLS = {
  // Home partner-shop banner: shopfront / crates / loading / handover.
  partner: [ART.shopfront, ART.bottlesCrate, ART.customer2, ART.welcomeFarm, ART.customer4, ART.farmer1, ART.cow, ART.welcomeMilk],
  // Home nearby-shops rail: different scenes from the partner banner.
  nearby: [ART.customer3, ART.buffaloFarm, ART.customer1, ART.farmer2, ART.welcomeMilk, ART.farmer4, ART.managerCounter, ART.shopfront],
  // Generic shop card / shop header.
  shop: [ART.farmer1, ART.shopfront, ART.customer1, ART.bottlesCrate, ART.cow, ART.customer3, ART.welcomeFarm],
  // Farmer's area-manager cards: counter / weighing / ledger scenes.
  manager: [ART.managerCounter, ART.farmer3, ART.farmer4, ART.customer4, ART.farmer1, ART.shopfront, ART.bottlesCrate],
  // Farm banners.
  farm: [ART.buffaloFarm, ART.cow, ART.farmer2, ART.customer1, ART.farmer4],
  // Rider cards/avatars/heroes.
  rider: [ART.riderWelcome, ART.riderEarn, ART.riderChat, ART.riderVerify, ART.customer3],
  // Generic milk/product thumb (real product photo wins when present).
  milk: [ART.cowMilk, ART.mixedMilk, ART.buffaloMilk, ART.lassi, ART.yogurt, ART.cream, ART.butter, ART.cheese, ART.desiGhee],
  // Home hero artwork (not the bottle logo repeated).
  hero: [ART.buffaloFarm, ART.welcomeFarm, ART.cow, ART.bottlesCrate, ART.customer2],
  // Story/welcome accents.
  story: [ART.cow, ART.shopfront, ART.buffaloFarm, ART.customer1, ART.farmer1, ART.riderWelcome],
} as const;

export type PictureKind = keyof typeof POOLS;

/** Stable string hash (FNV-1a) — same seed, same picture, every render. */
export function pictureHash(seed: string): { uri: string } {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Bundled artwork for a card: pool pick by hash(kind + seed), advanced
 * by list index when given (adjacent cards always differ).
 */
export function pictureArtFor(
  kind: PictureKind,
  seed?: string | number | null,
  index?: number | null,
): { uri: string } {
  const pool = POOLS[kind] ?? POOLS.shop;
  if (typeof index === 'number' && Number.isFinite(index)) {
    const offset = pictureHash(kind) % pool.length;
    const step = Math.floor(index);
    return pool[(((offset + step) % pool.length) + pool.length) % pool.length];
  }
  const base = pictureHash(`${kind}:${seed ?? ''}`) % pool.length;
  return pool[base];
}

/** First non-empty photo URL among candidate data fields, else null. */
export function isUsablePhoto(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  const u = v.trim();
  if (!/^https?:\/\//i.test(u)) return false;
  // Seeded placeholder art (black X / grey triangle) must never win over
  // bundled shop artwork.
  if (/placeholder|placehold|no[-_ ]?(image|photo)|default[-_ ]?(shop|avatar|image|photo)|\/x\.(png|jpe?g|webp)|black[-_ ]?(x|arrow)|gr[ae]y[-_ ]?triangle|broken[-_ ]?image|dummy[-_ ]?image|logo|boot[-_ ]?bottle|milk[-_ ]?bottle|(^|[/_-])bottle([._/-]|$)|app[-_ ]?icon|app[-_ ]?logo|brand[-_ ]?logo|missing[-_ ]?(image|photo)|image[-_ ]?not[-_ ]?found/i.test(u)) return false;
  return true;
}
export function pickPhoto(...candidates: Array<string | null | undefined>): string | null {
  for (const v of candidates) if (isUsablePhoto(v)) return v.trim();
  return null;
}

export function PictureImage({ uri, kind = 'shop', seed, index, style, label }: {
  uri?: string | null;
  kind?: PictureKind;
  /** Stable id of the shop/manager/rider/product — rotates the artwork. */
  seed?: string | number | null;
  /** Position in the list/carousel — neighbours never repeat a picture. */
  index?: number | null;
  style?: StyleProp<ImageStyle>;
  label?: string;
}) {
  const inList = typeof index === 'number' && Number.isFinite(index);
  const real = !inList && isUsablePhoto(uri) ? uri.trim() : null;
  const art = pictureArtFor(kind, seed ?? label, index);
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [real]);
  return (
    <AppImage
      onError={() => setFailed(true)}
      source={real && !failed ? { uri: real } : art}
      fallbackSource={art}
      style={style}
      resizeMode="cover"
      accessibilityLabel={label ?? (real ? 'Photo' : 'ApnaDairy picture')}
    />
  );
}
