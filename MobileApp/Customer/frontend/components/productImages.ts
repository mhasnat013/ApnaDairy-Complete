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
import { registerPictureUrl } from '@shared/components/common/AppImage';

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

// BUNDLED-FIRST (2026-12-16, Hasnat: bottles in everything): pictures
// are the bundled files inside the APK, exact public URL registered as
// fallback. The cow/buffalo/mixed milk photos are bottle photos and
// live image_url is null for every product, so they made every milk
// card a bottle; milk now rotates distinct farm/people scenes and the
// bottle stays logo-only. Byproducts keep their exact type photo
// (ghee jar, yogurt bowl, butter, cheese, cream, lassi — no bottles).
const PIC = 'https://apnadairy-mobile-web.vercel.app/pictures';
function img(bundled: number, file: string): number {
  return registerPictureUrl(bundled, `${PIC}/${file}`);
}
const IMAGES = {
  cowScene: img(require('../../../frontend/assets/splash-cow-v123.png'), 'splash-cow-v123.png'),
  buffaloFarm: img(require('../../../frontend/assets/card-buffalo-farm-v123.png'), 'card-buffalo-farm-v123.png'),
  welcomeFarm: img(require('../../../frontend/assets/welcome-farm-v123.png'), 'welcome-farm-v123.png'),
  farmer1: img(require('../../../frontend/assets/splash-farmer-1-v123.png'), 'splash-farmer-1-v123.png'),
  farmer2: img(require('../../../frontend/assets/splash-farmer-2-v123.png'), 'splash-farmer-2-v123.png'),
  farmer3: img(require('../../../frontend/assets/splash-farmer-3-v123.png'), 'splash-farmer-3-v123.png'),
  shopfront: img(require('../../../frontend/assets/card-shopfront-v123.png'), 'card-shopfront-v123.png'),
  managerCounter: img(require('../../../frontend/assets/card-manager-counter-v123.png'), 'card-manager-counter-v123.png'),
  customer1: img(require('../../../frontend/assets/splash-customer-1-v123.png'), 'splash-customer-1-v123.png'),
  cowMilk: img(require('../../../frontend/assets/products/cow-milk-v123.png'), 'products/cow-milk-v123.png'),
  buffaloMilk: img(require('../../../frontend/assets/products/buffalo-milk-v123.png'), 'products/buffalo-milk-v123.png'),
  mixedMilk: img(require('../../../frontend/assets/products/mixed-milk-v123.png'), 'products/mixed-milk-v123.png'),
  desiGhee: img(require('../../../frontend/assets/products/desi-ghee-v123.png'), 'products/desi-ghee-v123.png'),
  cheese: img(require('../../../frontend/assets/products/cheese-v123.png'), 'products/cheese-v123.png'),
  butter: img(require('../../../frontend/assets/products/butter-v123.png'), 'products/butter-v123.png'),
  yogurt: img(require('../../../frontend/assets/products/yogurt-v123.png'), 'products/yogurt-v123.png'),
  cream: img(require('../../../frontend/assets/products/cream-v123.png'), 'products/cream-v123.png'),
  lassi: img(require('../../../frontend/assets/products/lassi-v123.png'), 'products/lassi-v123.png'),
} as const;

/** Category-keyed pictures for the Categories tab circles (DB enum values). */
export const productImages: Record<string, ImageSourcePropType> = {
  milk: IMAGES.cowMilk,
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
  // Milk: PRODUCT picture per type (Hasnat 2026-12-16: milk cards show
  // milk bottles, not farm scenes). Cow/buffalo/mixed each have their
  // own bottle shot, so neighbouring cards of different types differ;
  // unknown type rotates the three bottle shots by position/seed.
  if (hay.includes('buffalo')) return IMAGES.buffaloMilk;
  if (hay.includes('mixed')) return IMAGES.mixedMilk;
  if (hay.includes('cow')) return IMAGES.cowMilk;
  const milkPool = [IMAGES.cowMilk, IMAGES.buffaloMilk, IMAGES.mixedMilk];
  if (typeof index === 'number' && Number.isFinite(index)) {
    const step = Math.floor(index);
    return milkPool[((step % milkPool.length) + milkPool.length) % milkPool.length];
  }
  const seed = String(product.id ?? product.name ?? 'milk');
  return milkPool[pictureHash(`product:${seed}`) % milkPool.length];
}
