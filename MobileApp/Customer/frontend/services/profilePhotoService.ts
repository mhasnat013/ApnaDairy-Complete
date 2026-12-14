// Customer profile-photo upload + save.
//
// Upload goes to Supabase storage bucket `customer-avatars` in the MOBILE
// project, via the existing mobile-project client getSupabaseClient()
// (src/api/client.ts, EXPO_PUBLIC_SUPABASE_URL) — the same client customer
// auth already uses. There was NO existing storage.from() upload pattern in
// the base tree to mirror, so this follows the standard supabase-js
// storage.upload + getPublicUrl flow. Bucket existence was NOT verifiable
// from the codebase: create `customer-avatars` in the mobile Supabase
// project (Dashboard -> Storage) before this works, and give it a public
// SELECT policy (see report) or avatars will upload but never display.
//
// ⚠️ FLAG — customer_profiles has NO photo_url column yet (verified
// 2026-12-04; columns are area_manager_id, auth_user_id, created_at,
// email, first_name, id, last_name, phone, role, updated_at,
// verification_status). Run database/customer/10_customer_photo_url.sql in
// the MOBILE Supabase project SQL editor first, and the B2C backend must
// accept + return `photo_url` on PATCH /api/v1/profile/ — until both are
// in place the PATCH below fails and the photo is not persisted (the
// uploaded file itself is still in storage).
import { getSupabaseClient } from '@shared/api/client';
import { b2cPatch } from '@shared/api/b2cClient';

export const CUSTOMER_AVATAR_BUCKET = 'customer-avatars';

/**
 * Upload a compressed local photo and save its public URL on the profile.
 * Returns the public URL. Throws a readable error on upload or save failure.
 */
export async function uploadCustomerPhoto(
  customerId: string,
  compressedLocalUri: string,
): Promise<string> {
  const supabase = getSupabaseClient();
  const blob = await (await fetch(compressedLocalUri)).blob();
  const path = `${customerId}/${Date.now()}.jpg`;
  const { error } = await supabase.storage
    .from(CUSTOMER_AVATAR_BUCKET)
    .upload(path, blob, { contentType: 'image/jpeg', upsert: true });
  if (error) throw new Error(error.message || 'Photo upload failed. Please try again.');
  const { data } = supabase.storage.from(CUSTOMER_AVATAR_BUCKET).getPublicUrl(path);
  const publicUrl = data.publicUrl;
  // Requires the photo_url column (see SQL file above) + backend support.
  await b2cPatch('/api/v1/profile/', { photo_url: publicUrl });
  return publicUrl;
}
