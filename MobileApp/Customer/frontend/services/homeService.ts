// Home feed service — personalized customer home content.
// GET /home/feed/me (auth) with fallback to public /home/feed/.
import { b2cGet } from '@shared/api/b2cClient';
import { isExpiredProduct, type HomeFeed } from '@customer/types/customerModels';

/** Personalized home feed; falls back to the public feed when logged out. */
export async function getHomeFeed(): Promise<HomeFeed> {
  let feed: HomeFeed;
  try {
    feed = await b2cGet<HomeFeed>('/api/v1/home/feed/me');
  } catch {
    feed = await b2cGet<HomeFeed>('/api/v1/home/feed/');
  }
  // Expired products never appear on Home (2026-12-15).
  return {
    ...feed,
    featured: (feed?.featured ?? []).filter((item) => !isExpiredProduct(item)),
    value_picks: (feed?.value_picks ?? []).filter((item) => !isExpiredProduct(item)),
  };
}
