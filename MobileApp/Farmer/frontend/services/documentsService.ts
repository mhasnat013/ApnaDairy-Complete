// Farmer document uploads — CNIC, profile photo, farm photo.
// Backend: POST /api/v1/farmer/documents
//   multipart form: kind in {cnic_front, cnic_back, profile_photo} + file
//          GET /api/v1/farmer/documents -> [{ kind, path }]
//
// Documents are uploaded individually; each upload returns immediately.
//
// Photos are compressed to max 500 KB before upload (Vercel serverless
// rejects bodies over 4.5 MB, and phone camera photos are 4-8 MB).

import { Platform } from 'react-native';
import { getApiBaseUrl, getSession } from '@shared/api/client';
import { get } from '@shared/services/http';
import { compressImage } from '@shared/utils/imageCompression';

/** Document slots accepted by the backend. */
export type DocumentKind = 'cnic_front' | 'cnic_back' | 'profile_photo' | 'farm_photo';

/** One stored document (path is null when that kind was never uploaded). */
export interface DocumentInfo {
  kind: DocumentKind;
  path: string | null;
}

const KINDS: DocumentKind[] = ['cnic_front', 'cnic_back', 'profile_photo', 'farm_photo'];

/**
 * Upload a document photo from a local file URI (camera roll / camera).
 * The image is compressed to max 500 KB before upload.
 * Throws Error with the backend's message when the upload fails.
 */
export async function uploadDocument(
  kind: DocumentKind,
  fileUri: string,
  fileName?: string,
): Promise<DocumentInfo> {
  if (!KINDS.includes(kind)) {
    throw new Error('Unknown document type.');
  }
  if (!fileUri) {
    throw new Error('Please choose a photo first.');
  }
  const sess = await getSession();

  // Shrink phone camera photos so the request stays under the 500 KB cap
  // (and far below Vercel's 4.5 MB serverless body limit).
  const uploadUri = await compressImage(fileUri);

  const form = new FormData();
  form.append('kind', kind);
  if (Platform.OS === 'web') {
    // On web a plain { uri, name, type } object stringifies inside
    // FormData, so the backend cannot parse it as a file (422). Convert
    // the picked URI to a real Blob first.
    let blob: Blob;
    try {
      blob = await (await fetch(uploadUri)).blob();
    } catch {
      throw new Error('Could not read the selected photo. Please try again.');
    }
    form.append('file', new Blob([blob], { type: 'image/jpeg' }), fileName ?? `${kind}.jpg`);
  } else {
    form.append('file', {
      uri: uploadUri,
      name: fileName ?? `${kind}.jpg`,
      type: 'image/jpeg',
    } as unknown as Blob);
  }

  // Uploads can stall on a slow or lost connection. Plain fetch has no
  // timeout, so a stalled upload would leave the slot on "Uploading..."
  // forever. Abort after 60s with a specific message.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  let res: Response;
  try {
    res = await fetch(getApiBaseUrl() + '/api/v1/farmer/documents', {
      method: 'POST',
      headers: sess ? { Authorization: `Bearer ${sess.token}` } : {},
      body: form,
      signal: controller.signal,
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') {
      throw new Error('Upload timed out. Please check your connection and try again.');
    }
    throw new Error('Could not reach the server. Check your connection and try again.');
  } finally {
    clearTimeout(timer);
  }
  const body = (await res.json().catch(() => null)) as {
    detail?: string;
    kind?: string;
    path?: string;
  } | null;
  if (res.status === 401) {
    throw new Error('Your session has expired. Please log in again.');
  }
  if (res.status === 413) {
    // Covers both the backend's own 5 MB rejection (JSON detail) and a
    // Vercel platform 413 (non-JSON body, no detail to read).
    throw new Error(
      body && typeof body.detail === 'string' && body.detail
        ? body.detail
        : 'This photo is too large. Please choose a smaller photo and try again.',
    );
  }
  if (!res.ok) {
    throw new Error(
      body && typeof body.detail === 'string' && body.detail
        ? body.detail
        : 'Upload failed. Please try again.',
    );
  }
  return { kind: (body?.kind as DocumentKind) ?? kind, path: body?.path ?? '' };
}

/** List the farmer's already-uploaded documents. */
export async function listDocuments(): Promise<DocumentInfo[]> {
  const docs = await get<DocumentInfo[]>('/api/v1/farmer/documents');
  // A null or non-array body must never reach a screen's .map/.length
  // in render (uncaught render throw). Return an empty list instead.
  return Array.isArray(docs) ? docs : [];
}
