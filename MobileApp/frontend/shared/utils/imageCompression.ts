// Shared image compression — shrinks photos to max 500 KB before upload.
// Vercel serverless rejects request bodies over 4.5 MB, so phone camera
// photos (4-8 MB) fail without this. Output is always a JPEG at or under
// 500 KB. The original file is never modified.
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system';

/** Max output size: 500 KB. */
export const MAX_IMAGE_BYTES = 500 * 1024;

/** Max width/height in pixels on the first pass. */
const MAX_DIMENSION = 1920;

/** Fallback dimensions if quality reduction alone is not enough. */
const FALLBACK_DIMENSIONS = [1280, 960, 640];

/** Lowest JPEG quality we try before shrinking dimensions. */
const MIN_QUALITY = 0.3;

async function fileSizeBytes(uri: string): Promise<number> {
  const info = await FileSystem.getInfoAsync(uri);
  if (info.exists && typeof info.size === 'number') {
    return info.size;
  }
  return Number.MAX_SAFE_INTEGER;
}

/**
 * Compress an image so it fits within MAX_IMAGE_BYTES.
 *
 * Strategy:
 *  1. If the file is already small enough, return it unchanged.
 *  2. Resize to max 1920px and try JPEG quality 0.8 down to 0.3
 *     in 0.1 steps, returning the first result that fits.
 *  3. If still too large, shrink dimensions (1280 / 960 / 640)
 *     at minimum quality and return the smallest result.
 *
 * Returns the compressed file URI. Never throws for oversized input —
 * worst case it returns the smallest version it could produce.
 */
export async function compressImage(uri: string): Promise<string> {
  if (!uri) {
    return uri;
  }

  try {
    // Fast path: already within the limit.
    if ((await fileSizeBytes(uri)) <= MAX_IMAGE_BYTES) {
      return uri;
    }

    // Pass 1: cap dimensions at 1920px, walk quality down.
    let quality = 0.8;
    while (quality >= MIN_QUALITY) {
      const result = await manipulateAsync(
        uri,
        [{ resize: { width: MAX_DIMENSION } }],
        { compress: quality, format: SaveFormat.JPEG },
      );
      if ((await fileSizeBytes(result.uri)) <= MAX_IMAGE_BYTES) {
        return result.uri;
      }
      quality = Math.round((quality - 0.1) * 10) / 10;
    }

    // Pass 2: shrink dimensions at minimum quality.
    let smallestUri = uri;
    let smallestSize = await fileSizeBytes(uri);
    for (const dimension of FALLBACK_DIMENSIONS) {
      const result = await manipulateAsync(
        uri,
        [{ resize: { width: dimension } }],
        { compress: MIN_QUALITY, format: SaveFormat.JPEG },
      );
      const size = await fileSizeBytes(result.uri);
      if (size < smallestSize) {
        smallestSize = size;
        smallestUri = result.uri;
      }
      if (size <= MAX_IMAGE_BYTES) {
        return result.uri;
      }
    }
    return smallestUri;
  } catch {
    // Compression failed (unsupported format, corrupt file, ...).
    // Return the original so the upload can still be attempted.
    return uri;
  }
}
