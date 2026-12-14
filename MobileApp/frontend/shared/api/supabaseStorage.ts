import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/** supabase-js auth storage adapter. Native: SecureStore (survives app kill,
 *  which is what the PKCE code_verifier needs). Web: localStorage (supabase-js
 *  default behaviour — this adapter is only passed on native).
 *
 *  Chunking: Android SecureStore rejects/warns on values over ~2048 bytes,
 *  and a persisted Supabase session JSON (tokens + user metadata) routinely
 *  exceeds that — the write then fails and the Google session is lost.
 *  Values over the chunk size are split across `${key}.chunk.N` entries
 *  with a small manifest stored under the key itself. Plain values written
 *  by older builds still read back unchanged. */

const CHUNK_SIZE = 1800;
const MANIFEST_PREFIX = 'ad-chunked:';

async function removeChunks(key: string, count: number): Promise<void> {
  for (let i = 0; i < count; i += 1) {
    await SecureStore.deleteItemAsync(`${key}.chunk.${i}`);
  }
}

async function getItem(key: string): Promise<string | null> {
  const raw = await SecureStore.getItemAsync(key);
  if (!raw || !raw.startsWith(MANIFEST_PREFIX)) return raw;
  const count = Number(raw.slice(MANIFEST_PREFIX.length));
  if (!Number.isInteger(count) || count <= 0) return null;
  let value = '';
  for (let i = 0; i < count; i += 1) {
    const part = await SecureStore.getItemAsync(`${key}.chunk.${i}`);
    if (part === null) return null; // incomplete write — treat as absent
    value += part;
  }
  return value;
}

async function setItem(key: string, value: string): Promise<void> {
  // Clear any previous chunked value first so stale chunks never linger.
  const previous = await SecureStore.getItemAsync(key).catch(() => null);
  if (previous?.startsWith(MANIFEST_PREFIX)) {
    const count = Number(previous.slice(MANIFEST_PREFIX.length));
    if (Number.isInteger(count) && count > 0) await removeChunks(key, count);
  }
  if (value.length <= CHUNK_SIZE) {
    await SecureStore.setItemAsync(key, value);
    return;
  }
  const count = Math.ceil(value.length / CHUNK_SIZE);
  for (let i = 0; i < count; i += 1) {
    await SecureStore.setItemAsync(
      `${key}.chunk.${i}`,
      value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE),
    );
  }
  await SecureStore.setItemAsync(key, `${MANIFEST_PREFIX}${count}`);
}

async function removeItem(key: string): Promise<void> {
  const raw = await SecureStore.getItemAsync(key).catch(() => null);
  if (raw?.startsWith(MANIFEST_PREFIX)) {
    const count = Number(raw.slice(MANIFEST_PREFIX.length));
    if (Number.isInteger(count) && count > 0) await removeChunks(key, count);
  }
  await SecureStore.deleteItemAsync(key);
}

export const supabaseSecureStoreAdapter = { getItem, setItem, removeItem };

export const isWeb = Platform.OS === 'web';
