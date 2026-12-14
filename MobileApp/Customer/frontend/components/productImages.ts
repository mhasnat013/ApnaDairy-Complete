// productImages.ts — local product photos for the customer home cards.
// One distinct photo per product type (assets/products/*.png); the card
// never falls back to a shared category bottle. Matching is by product
// name + category + milk_type, lowercased; anything unmatched (or with
// no type info at all) gets mixed milk.
import type { ImageSourcePropType } from 'react-native';

type ProductLike = {
  name?: string | null;
  category?: string | null;
  milk_type?: string | null;
};

const IMAGES = {
  mixedMilk: require('../../../frontend/assets/products/mixed-milk.png'),
  cowMilk: require('../../../frontend/assets/products/cow-milk.png'),
  buffaloMilk: require('../../../frontend/assets/products/buffalo-milk.png'),
  desiGhee: require('../../../frontend/assets/products/desi-ghee.png'),
  cheese: require('../../../frontend/assets/products/cheese.png'),
  butter: require('../../../frontend/assets/products/butter.png'),
  yogurt: require('../../../frontend/assets/products/yogurt.png'),
  cream: require('../../../frontend/assets/products/cream.png'),
  lassi: require('../../../frontend/assets/products/lassi.png'),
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

/** Local photo for a product: byproducts by name/category, milk by milk_type. */
export function productImageFor(product: ProductLike): ImageSourcePropType {
  const hay = [product.name, product.category, product.milk_type]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  const milkType = (product.milk_type ?? '').trim().toLowerCase();
  if (hay.includes('ghee')) return IMAGES.desiGhee;
  if (hay.includes('cheese')) return IMAGES.cheese;
  if (hay.includes('butter')) return IMAGES.butter;
  if (hay.includes('yogurt') || hay.includes('yoghurt') || hay.includes('curd')) {
    return IMAGES.yogurt;
  }
  if (hay.includes('cream')) return IMAGES.cream;
  if (hay.includes('lassi')) return IMAGES.lassi;
  if (milkType === 'cow' || hay.includes('cow')) return IMAGES.cowMilk;
  if (milkType === 'buffalo' || hay.includes('buffalo')) return IMAGES.buffaloMilk;
  return IMAGES.mixedMilk;
}
