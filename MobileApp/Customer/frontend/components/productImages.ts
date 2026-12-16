// productImages.ts — product pictures for customer cards.
// VARIETY FIX (2026-12-15, screenshot: every card the same bottle):
// in a LIST (caller passes index) milk cards rotate the distinct
// bundled milk photos by position — seeded image_url gave every
// product the same bottle picture, so a real-photo-first rule made
// neighbouring cards identical. Single/detail (no index) keeps the
// product's real photo. Byproducts keep
// their exact type photo (ghee/cheese/butter/yogurt/cream/lassi are
// visually distinct), while milk rotates across the three unlabelled
// milk photos by stable product-id hash + list index, so a rail of
// five milk cards no longer repeats one identical bottle photo and
// neighbouring cards never match. Matching is by product name +
// category + milk_type, lowercased.
import type { ImageSourcePropType } from 'react-native';
import { isUsablePhoto, pictureHash } from '@shared/components/common/PictureImage';

type ProductLike = {
  id?: string | number | null;
  name?: string | null;
  category?: string | null;
  milk_type?: string | null;
  image_url?: string | null;
  photo_url?: string | null;
  product_image_url?: string | null;
  image_path?: string | null;
};

// Explicit public URLs: release asset names are hashed, so guessing
// the file name from the bundled asset failed on device and every
// card collapsed to the bottle fallback (2026-12-16).
const PIC = 'https://apnadairy-mobile-web.vercel.app/pictures/products';
const IMAGES = {
  mixedMilk: { uri: `${PIC}/mixed-milk-v123.png` },
  cowMilk: { uri: `${PIC}/cow-milk-v123.png` },
  buffaloMilk: { uri: `${PIC}/buffalo-milk-v123.png` },
  desiGhee: { uri: `${PIC}/desi-ghee-v123.png` },
  cheese: { uri: `${PIC}/cheese-v123.png` },
  butter: { uri: `${PIC}/butter-v123.png` },
  yogurt: { uri: `${PIC}/yogurt-v123.png` },
  cream: { uri: `${PIC}/cream-v123.png` },
  lassi: { uri: `${PIC}/lassi-v123.png` },
} as const;

/** Category-keyed pictures for the Categories tab circles (DB enum values). */
export const productImages: Record<string, ImageSourcePropType> = {
  milk: IMAGES.mixedMilk,
  ghee: IMAGES.desiGhee,
  cheese: IMAGES.cheese,
  butter: IMAGES.butter,
  yogurt: IMAGES.yogurt,
  cream: IMAGES.cream,
  lassi: IMAGES.lassi,
};

/**
 * Picture for a product: real photo first; else byproduct type photo,
 * else milk photo rotated by product seed + list index (adjacent
 * milk cards always differ when the caller passes its index).
 */
export function productImageFor(
  product: ProductLike,
  index?: number | null,
): ImageSourcePropType {
  const hay0 = [product.name, product.category, product.milk_type].filter(Boolean).join(' ').toLowerCase();
  if (hay0.includes('ghee')) return IMAGES.desiGhee;
  if (hay0.includes('cheese') || hay0.includes('paneer')) return IMAGES.cheese;
  if (hay0.includes('butter')) return IMAGES.butter;
  if (hay0.includes('yogurt') || hay0.includes('yoghurt') || hay0.includes('curd')) return IMAGES.yogurt;
  if (hay0.includes('cream')) return IMAGES.cream;
  if (hay0.includes('lassi')) return IMAGES.lassi;
  const inList = typeof index === 'number' && Number.isFinite(index);
  for (const v of inList ? [] : [product.image_url, product.photo_url, product.product_image_url, product.image_path]) {
    // Seeded placeholder art (black X / black arrow / grey triangle)
    // must never win over the bundled product photo below.
    if (isUsablePhoto(v)) return { uri: v.trim() };
    const local = v as string | null | undefined;
    if (typeof local === 'string' && /^(data:image\/(png|jpe?g|webp)|file:)/.test(local.trim())) return { uri: local.trim() };
  }
  const hay = [product.name, product.category, product.milk_type]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  if (hay.includes('ghee')) return IMAGES.desiGhee;
  if (hay.includes('cheese')) return IMAGES.cheese;
  if (hay.includes('butter')) return IMAGES.butter;
  if (hay.includes('yogurt') || hay.includes('yoghurt') || hay.includes('curd')) {
    return IMAGES.yogurt;
  }
  if (hay.includes('cream')) return IMAGES.cream;
  if (hay.includes('lassi')) return IMAGES.lassi;
  // Milk: rotate the three milk photos. The product's own milk_type
  // photo stays in the rotation; seed+index only picks which of the
  // three generic milk pictures this card shows.
  const milkPool = [IMAGES.cowMilk, IMAGES.buffaloMilk, IMAGES.mixedMilk];
  if (typeof index === 'number' && Number.isFinite(index)) {
    // Pure position rotation: neighbouring milk cards never match
    // (hash(seed)+index could still collide for adjacent seeds).
    const step = Math.floor(index);
    return milkPool[((step % milkPool.length) + milkPool.length) % milkPool.length];
  }
  const seed = String(product.id ?? product.name ?? 'milk');
  return milkPool[pictureHash(`product:${seed}`) % milkPool.length];
}
