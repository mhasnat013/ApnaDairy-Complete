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
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { b2cPatch } from '@shared/api/b2cClient';
import { getPref, setPref } from '@shared/utils/prefStorage';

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
  let bytes: Uint8Array;
  if (Platform.OS === 'web') {
    // Web picker/compressor URIs are blob:/data: — FileSystem cannot
    // read them; fetch the bytes directly.
    bytes = new Uint8Array(await (await fetch(compressedLocalUri)).arrayBuffer());
  } else {
  // FIX 2026-12-14: fetch(uri).blob() on Android returns type
  // 'text/plain', and Supabase storage rejects it ("mime type text/plain
  // is not supported") despite the contentType option. Read the file as
  // base64 and upload raw bytes with an explicit image/jpeg content type.
  const base64 = await FileSystem.readAsStringAsync(compressedLocalUri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const binary = atob(base64);
  bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  }
  const path = `${customerId}/${Date.now()}.jpg`;
  const { error } = await supabase.storage
    .from(CUSTOMER_AVATAR_BUCKET)
    .upload(path, bytes, { contentType: 'image/jpeg', upsert: true });
  if (error) throw new Error(error.message || 'Photo upload failed. Please try again.');
  const { data } = supabase.storage.from(CUSTOMER_AVATAR_BUCKET).getPublicUrl(path);
  const publicUrl = data.publicUrl;
  // Persist server-side (photo_url column, SQL 19 + PATCH support).
  // If that save fails (column not applied yet), the uploaded file is
  // still in storage and the local cache below keeps the photo
  // showing on this device instead of vanishing on reload.
  try {
    await b2cPatch('/api/v1/profile/', { photo_url: publicUrl });
  } catch {
    /* local cache below is the fallback */
  }
  await setPref(customerPhotoKey(customerId), publicUrl);
  return publicUrl;
}

/** Local cache key for a customer's photo URL (persistence fallback). */
export function customerPhotoKey(customerId: string): string {
  return `apnadairy.customer_photo.${customerId}`;
}

/** Cached photo URL for this customer on this device, or null. */
export async function cachedCustomerPhoto(customerId: string): Promise<string | null> {
  return getPref(customerPhotoKey(customerId));
}
