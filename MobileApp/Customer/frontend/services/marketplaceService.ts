// Marketplace service — public product browsing + customer wishlist.
// Products come from the WEB project (read-only); wishlist is customer-isolated
// server-side (identity from JWT).
import { b2cGet, b2cPost, b2cDelete, qs } from '@shared/api/b2cClient';
import { isExpiredProduct, type Product, type ProductList, type ShopDetail, type WishlistItem } from '@customer/types/customerModels';

export interface ProductFilters {
  category?: string;
  milk_type?: string;
  city?: string;
  min_price?: number;
  max_price?: number;
  q?: string;
  sort?: 'newest' | 'price_asc' | 'price_desc';
  page?: number;
  page_size?: number;
}

// FIX: a null or envelope-less product payload must never reach a screen as
// undefined items (search screen reads list.items then results.length).
function finiteNumber(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/** Paginated product list with optional filters. */
export async function listProducts(filters: ProductFilters = {}): Promise<ProductList> {
  const res = await b2cGet<ProductList>(
    '/api/v1/marketplace/products/' + qs({ ...filters }),
  );
  if (!res || typeof res !== 'object') {
    return { items: [], total: 0, page: 1, page_size: filters.page_size ?? 20 };
  }
  const items = Array.isArray(res.items) ? res.items : [];
  return {
    ...res,
    items,
    total: finiteNumber(res.total, items.length),
    page: finiteNumber(res.page, 1),
    page_size: finiteNumber(res.page_size, filters.page_size ?? 20),
  };
}

/**
 * Every product matching the filters, across all pages. The API caps
 * page_size at 100, so a single page silently hid products past the
 * first 50/100 on the Category tab; this walks pages until the
 * server-reported total is collected (deduped by product id, since a
 * shifting catalogue can repeat a row across pages). The page cap is a
 * runaway guard only — 50 pages x 100 = 5000 products.
 */
export async function listAllProducts(
  filters: Omit<ProductFilters, 'page' | 'page_size'> = {},
): Promise<ProductList> {
  const pageSize = 100;
  const items: Product[] = [];
  const seen = new Set<string>();
  let total = 0;
  for (let page = 1; page <= 50; page += 1) {
    const res = await listProducts({ ...filters, page, page_size: pageSize });
    total = res.total;
    for (const item of res.items) {
      const id = item.id || null;
      if (id !== null) {
        if (seen.has(id)) continue;
        seen.add(id);
      }
      items.push(item);
    }
    if (res.items.length < pageSize || items.length >= total) break;
  }
  // Expired products are hidden from every catalogue list (2026-12-15);
  // filtered after paging so page walks above stay exact. Cart/detail
  // still surface expiry so an already-carted item can be removed.
  const visible = items.filter((item) => !isExpiredProduct(item));
  return { items: visible, total: visible.length, page: 1, page_size: visible.length };
}

/** One shop storefront: the shop plus its products. */
export async function getShop(managerId: string): Promise<ShopDetail> {
  const res = await b2cGet<ShopDetail>(`/api/v1/marketplace/shops/${encodeURIComponent(managerId)}`);
  const products = (Array.isArray(res?.products) ? res.products : []).filter((item) => !isExpiredProduct(item));
  return { ...res, products, total: products.length };
}

/** Single product detail. */
export async function getProduct(productId: string): Promise<Product> {
  return b2cGet<Product>(`/api/v1/marketplace/products/${encodeURIComponent(productId)}`);
}

// FIX: the backend wishlist rows carry no stable row id, but WishlistItem.id
// is required. Synthesize a stable local id keyed by product id so callers
// never receive an undefined id, and drop rows without a product id (the
// wishlist screen keys and navigates by product_id, so such a row is
// unusable). A non-array payload normalizes to an empty list, never null.
function normalizeWishlistItem(item: WishlistItem): WishlistItem | null {
  if (!item || typeof item !== 'object') return null;
  if (typeof item.product_id !== 'string' || !item.product_id) return null;
  return {
    ...item,
    id: typeof item.id === 'string' && item.id ? item.id : `wishlist-${item.product_id}`,
  };
}

/** The customer's wishlist. */
export async function listWishlist(): Promise<WishlistItem[]> {
  const res = await b2cGet<{ items: WishlistItem[] }>('/api/v1/marketplace/wishlist/');
  const items = res && Array.isArray(res.items) ? res.items : [];
  const out: WishlistItem[] = [];
  for (const item of items) {
    const n = normalizeWishlistItem(item);
    if (n && !(n.product && isExpiredProduct(n.product))) out.push(n);
  }
  return out;
}

/** Add a product to the wishlist. */
export async function addToWishlist(productId: string): Promise<WishlistItem> {
  const item = await b2cPost<WishlistItem>('/api/v1/marketplace/wishlist/', { product_id: productId });
  return normalizeWishlistItem(item) ?? item;
}

/** Remove a product from the wishlist. */
export async function removeFromWishlist(productId: string): Promise<void> {
  await b2cDelete<void>(`/api/v1/marketplace/wishlist/${encodeURIComponent(productId)}`);
}
