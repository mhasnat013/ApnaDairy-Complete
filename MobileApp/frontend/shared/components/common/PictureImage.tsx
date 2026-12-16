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
import { AppImage, registerPictureUrl } from './AppImage';

// Static requires (Metro needs literal paths — no dynamic require).
// BUNDLED-FIRST (2026-12-16, Hasnat: bottles in everything, whole app):
// card art is the bundled file inside the APK (works offline, no network
// dependency), with its exact public Vercel URL registered as fallback.
// The three milk product photos and the bottle-crate card are NOT used
// on any card any more: they are literally bottle pictures, and with
// live image_url null for every product they made every milk card,
// marketplace thumb and rider order thumb a bottle. Milk cards now
// rotate distinct farm/people scenes; the bottle is logo-only.
const PIC = 'https://apnadairy-mobile-web.vercel.app/pictures';
function art(bundled: number, file: string) {
  registerPictureUrl(bundled, `${PIC}/${file}`);
  return { bundled, uri: `${PIC}/${file}` };
}
const ART = {
  cow: art(require('../../../assets/splash-cow-v123.png'), 'splash-cow-v123.png'),
  customer1: art(require('../../../assets/splash-customer-1-v123.png'), 'splash-customer-1-v123.png'),
  customer2: art(require('../../../assets/splash-customer-2-v123.png'), 'splash-customer-2-v123.png'),
  customer3: art(require('../../../assets/splash-customer-3-v123.png'), 'splash-customer-3-v123.png'),
  customer4: art(require('../../../assets/splash-customer-4-v123.png'), 'splash-customer-4-v123.png'),
  farmer1: art(require('../../../assets/splash-farmer-1-v123.png'), 'splash-farmer-1-v123.png'),
  farmer2: art(require('../../../assets/splash-farmer-2-v123.png'), 'splash-farmer-2-v123.png'),
  farmer3: art(require('../../../assets/splash-farmer-3-v123.png'), 'splash-farmer-3-v123.png'),
  farmer4: art(require('../../../assets/splash-farmer-4-v123.png'), 'splash-farmer-4-v123.png'),
  riderWelcome: art(require('../../../assets/splash-rider-welcome-v123.png'), 'splash-rider-welcome-v123.png'),
  riderVerify: art(require('../../../assets/splash-rider-verify-v123.png'), 'splash-rider-verify-v123.png'),
  riderEarn: art(require('../../../assets/splash-rider-earn-v123.png'), 'splash-rider-earn-v123.png'),
  riderChat: art(require('../../../assets/splash-rider-chat-v123.png'), 'splash-rider-chat-v123.png'),
  shopfront: art(require('../../../assets/card-shopfront-v123.png'), 'card-shopfront-v123.png'),
  managerCounter: art(require('../../../assets/card-manager-counter-v123.png'), 'card-manager-counter-v123.png'),
  buffaloFarm: art(require('../../../assets/card-buffalo-farm-v123.png'), 'card-buffalo-farm-v123.png'),
  welcomeFarm: art(require('../../../assets/welcome-farm-v123.png'), 'welcome-farm-v123.png'),
  lassi: art(require('../../../assets/products/lassi-v123.png'), 'products/lassi-v123.png'),
  yogurt: art(require('../../../assets/products/yogurt-v123.png'), 'products/yogurt-v123.png'),
  cream: art(require('../../../assets/products/cream-v123.png'), 'products/cream-v123.png'),
  butter: art(require('../../../assets/products/butter-v123.png'), 'products/butter-v123.png'),
  cheese: art(require('../../../assets/products/cheese-v123.png'), 'products/cheese-v123.png'),
  desiGhee: art(require('../../../assets/products/desi-ghee-v123.png'), 'products/desi-ghee-v123.png'),
} as const;

const POOLS = {
  // Home partner-shop banner: shopfront / loading / handover scenes.
  partner: [ART.shopfront, ART.customer2, ART.welcomeFarm, ART.customer4, ART.farmer1, ART.cow, ART.managerCounter, ART.buffaloFarm],
  // Home nearby-shops rail: different scenes from the partner banner.
  nearby: [ART.customer3, ART.buffaloFarm, ART.customer1, ART.farmer2, ART.farmer4, ART.managerCounter, ART.shopfront, ART.cow],
  // Generic shop card / shop header.
  shop: [ART.farmer1, ART.shopfront, ART.customer1, ART.cow, ART.customer3, ART.welcomeFarm, ART.buffaloFarm],
  // Farmer's area-manager cards: counter / weighing / ledger scenes.
  manager: [ART.managerCounter, ART.farmer3, ART.farmer4, ART.customer4, ART.farmer1, ART.shopfront, ART.cow],
  // Farm banners.
  farm: [ART.buffaloFarm, ART.cow, ART.farmer2, ART.customer1, ART.farmer4],
  // Rider cards/avatars/heroes.
  rider: [ART.riderWelcome, ART.riderEarn, ART.riderChat, ART.riderVerify, ART.customer3],
  // Milk/product thumb: farm/people scenes + byproduct photos, never a
  // bottle photo (real product photo still wins on detail screens).
  milk: [ART.cow, ART.buffaloFarm, ART.welcomeFarm, ART.farmer1, ART.farmer2, ART.shopfront, ART.managerCounter, ART.customer1, ART.yogurt, ART.desiGhee],
  // Home hero artwork.
  hero: [ART.buffaloFarm, ART.welcomeFarm, ART.cow, ART.customer2, ART.farmer1],
  // Story/welcome accents.
  story: [ART.cow, ART.shopfront, ART.buffaloFarm, ART.customer1, ART.farmer1, ART.riderWelcome],
} as const;

export type PictureKind = keyof typeof POOLS;

/** Stable string hash (FNV-1a) — same seed, same picture, every render. */
export function pictureHash(seed: string): number {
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
): { bundled: number; uri: string } {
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
      source={real && !failed ? { uri: real } : art.bundled}
      fallbackSource={[{ uri: art.uri }, art.bundled]}
      style={style}
      resizeMode="cover"
      accessibilityLabel={label ?? (real ? 'Photo' : 'ApnaDairy picture')}
    />
  );
}
