// Customer profile-photo upload + save.
// Upload goes through the backend POST /api/v1/profile/photo (service-key
// storage into customer-avatars/{customer_id}/) — direct client storage
// upload failed live with RLS policy error because SQL 19 policies were
// never applied. Backend creates bucket if missing, saves photo_url.
import { b2cPostForm } from '@shared/api/b2cClient';
import { getPref, setPref } from '@shared/utils/prefStorage';

export const CUSTOMER_AVATAR_BUCKET = 'customer-avatars';

export async function uploadCustomerPhoto(
  customerId: string,
  compressedLocalUri: string,
): Promise<string> {
  const res = await b2cPostForm<{ photo_url: string }>(
    '/api/v1/profile/photo',
    {},
    { file: { uri: compressedLocalUri, name: 'profile.jpg', mimeType: 'image/jpeg' } },
  );
  if (!res?.photo_url) throw new Error('Photo upload failed. Please try again.');
  await setPref(customerPhotoKey(customerId), res.photo_url);
  return res.photo_url;
}

export function customerPhotoKey(customerId: string): string {
  return `apnadairy.customer_photo.${customerId}`;
}

export async function cachedCustomerPhoto(customerId: string): Promise<string | null> {
  return getPref(customerPhotoKey(customerId));
}
