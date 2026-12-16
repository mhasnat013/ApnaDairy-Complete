// ApnaDairy API client — the ONLY place that touches fetch.
// HTTP layer + session. Screens never call fetch directly — they use services,
// services use apiGet/apiPost/apiPut below.
//
// Wiring: set EXPO_PUBLIC_API_URL in mobile/.env (see .env.example).
// LIVE by default (per Hasnat 2026-10-07): the app talks to the real backend.
// Set EXPO_PUBLIC_API_URL in mobile/.env to the backend URL.

/** Base URL of the FastAPI backend. Direct `process.env.EXPO_PUBLIC_*`
 *  access is REQUIRED — Expo's babel transform only inlines this exact
 *  form. Env wins when present; otherwise the live farmer API on Vercel
 *  is used so the phone app never bricks on a missing env file and never
 *  points at an unreachable laptop address. */
const ENV_URL =
  process.env.EXPO_PUBLIC_API_URL ??
  'https://apnadairy-farmer-api.vercel.app';

/** Resolve the backend base URL, or throw a readable wiring error. */
function resolveBaseUrl(): string {
  if (ENV_URL) return ENV_URL;
  throw new Error(
    'Backend URL is not configured — set EXPO_PUBLIC_API_URL in mobile/.env (see .env.example).',
  );
}

/** Public getter for the farmer backend base URL (used by OAuth role lookup). */
export function getApiBaseUrl(): string {
  return resolveBaseUrl();
}

/** Abort any request that takes longer than this. */
const TIMEOUT_MS = 15000;

/** Callback fired on HTTP 401 (token expired/invalid) — screens redirect to login. */
type UnauthorizedHandler = () => void;
let onUnauthorized: UnauthorizedHandler | null = null;

/** Register the 401 handler (pass null to clear). */
export function setOnUnauthorized(cb: UnauthorizedHandler | null): void {
  onUnauthorized = cb;
}

// expo-secure-store is optional at runtime; loaded lazily so the memory fallback
// works where the native module is absent. Declared locally (no @types/node needed).
declare const require: { (id: string): any } | undefined;

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { supabaseSecureStoreAdapter, isWeb } from '@shared/api/supabaseStorage';

// Session storage: SecureStore when available, localStorage on web, memory fallback.
import { Platform } from 'react-native';

let memToken: string | null = null;
let memRole: string | null = null;
let memRefreshToken: string | null = null;
let memPendingRole: string | null = null;

function webLS(): Storage | null {
  try {
    if (Platform.OS === 'web' && typeof localStorage !== 'undefined') return localStorage;
  } catch {
    /* storage unavailable */
  }
  return null;
}

async function store() {
  // On web the native module object exists but its methods throw — skip it
  // and use localStorage instead.
  if (Platform.OS === 'web') return null;
  try {
    if (typeof require === 'undefined') return null;
    return require('expo-secure-store');
  } catch {
    return null;
  }
}

function memSet(key: string, value: string | null) {
  const ls = webLS();
  if (ls) {
    if (value === null) ls.removeItem(key);
    else ls.setItem(key, value);
    return;
  }
  if (key === 'ad_token') memToken = value;
  else if (key === 'ad_role') memRole = value;
  else if (key === 'ad_refresh_token') memRefreshToken = value;
  else if (key === 'ad_pending_auth_role') memPendingRole = value;
}

function memGet(key: string): string | null {
  const ls = webLS();
  if (ls) return ls.getItem(key);
  if (key === 'ad_token') return memToken;
  if (key === 'ad_role') return memRole;
  if (key === 'ad_refresh_token') return memRefreshToken;
  if (key === 'ad_pending_auth_role') return memPendingRole;
  return null;
}

/** Save auth session (token + immutable role + optional Supabase refresh token).
 *  REDESIGN v4: role union widened with 'rider' (third role). PendingAuthRole
 *  stays farmer/customer — riders use email+password only, no OAuth/link flow. */
export async function saveSession(token: string, role: 'farmer' | 'customer' | 'rider', refreshToken?: string | null) {
  const s = await store();
  if (s) {
    await s.setItemAsync('ad_token', token);
    await s.setItemAsync('ad_role', role);
    if (refreshToken) {
      await s.setItemAsync('ad_refresh_token', refreshToken);
    }
  } else {
    memSet('ad_token', token);
    memSet('ad_role', role);
    if (refreshToken) memSet('ad_refresh_token', refreshToken);
  }
}

/** Read auth session. Returns null when logged out. */
export async function getSession(): Promise<{ token: string; role: string } | null> {
  const s = await store();
  if (s) {
    const token = await s.getItemAsync('ad_token');
    const role = await s.getItemAsync('ad_role');
    return token && role ? { token, role } : null;
  }
  const token = memGet('ad_token');
  const role = memGet('ad_role');
  return token && role ? { token, role } : null;
}

/** Read the stored Supabase refresh token (null when absent). */
export async function getRefreshToken(): Promise<string | null> {
  const s = await store();
  if (s) return (await s.getItemAsync('ad_refresh_token')) ?? null;
  return memGet('ad_refresh_token');
}

/** Clear session on logout. */
export async function clearSession() {
  const s = await store();
  if (s) {
    await s.deleteItemAsync('ad_token');
    await s.deleteItemAsync('ad_role');
    await s.deleteItemAsync('ad_refresh_token');
  } else {
    memSet('ad_token', null);
    memSet('ad_role', null);
    memSet('ad_refresh_token', null);
  }
}

// ---------------------------------------------------------------------------
// Auth deep-link helpers (Google OAuth + email-link verification).
//
// Two Supabase projects exist: the MOBILE project serves customers and the
// WEB project serves farmers. A deep link (apnadairy://auth/callback) does
// not say which project issued it, so the flow that opens the browser or
// sends the link stores the pending role FIRST (savePendingAuthRole) and
// the callback route reads it back (getPendingAuthRole) to pick the right
// Supabase client. The value survives an app cold-start because it lives
// in the same SecureStore / localStorage / memory store as the session.
// It is cleared once the callback (or the warm flow) finishes.
// ---------------------------------------------------------------------------

/** Roles for the pending-auth store. Same values as the app session role. */
export type PendingAuthRole = 'farmer' | 'customer';

const PENDING_ROLE_KEY = 'ad_pending_auth_role';

/** Remember which lane (farmer = web project, customer = mobile project)
 *  the in-flight OAuth / email-link flow belongs to. Call BEFORE opening
 *  the browser or sending the verification link. */
export async function savePendingAuthRole(role: PendingAuthRole): Promise<void> {
  const s = await store();
  if (s) {
    await s.setItemAsync(PENDING_ROLE_KEY, role);
  } else {
    memSet(PENDING_ROLE_KEY, role);
  }
}

/** Read the pending-auth role, or null when no OAuth / link flow is in flight. */
export async function getPendingAuthRole(): Promise<PendingAuthRole | null> {
  const s = await store();
  if (s) {
    const role = await s.getItemAsync(PENDING_ROLE_KEY);
    return role === 'farmer' || role === 'customer' ? role : null;
  }
  const role = memGet(PENDING_ROLE_KEY);
  return role === 'farmer' || role === 'customer' ? role : null;
}

/** Clear the pending-auth role once the flow has finished. */
export async function clearPendingAuthRole(): Promise<void> {
  const s = await store();
  if (s) {
    await s.deleteItemAsync(PENDING_ROLE_KEY);
  } else {
    memSet(PENDING_ROLE_KEY, null);
  }
}

/** The URL Supabase redirects to after Google consent and after an email
 *  confirmation link is clicked.
 *
 *  Native: the apnadairy:// deep link (unchanged). Web: this deployment's
 *  origin + /auth/callback, so the browser lands back in the app instead
 *  of hitting a scheme it cannot open. Computed at call time so preview
 *  deployments use their own origin. The web origin must be allowlisted
 *  in both Supabase projects (Authentication -> URL Configuration ->
 *  Redirect URLs).
 *
 *  googleRedirectUri() returns exactly this URI. */
export function getAuthCallbackUrl(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/auth/callback`;
  }
  return 'apnadairy://auth/callback';
}

/**
 * Ask Supabase to (re-)send the signup confirmation LINK to an email.
 *
 * Uses supabase.auth.resend({ type: 'signup' }) on the CALLER's project
 * client, with emailRedirectTo set to the platform-aware app callback
 * URL (see getAuthCallbackUrl: deep link on native, this deployment's
 * origin + /auth/callback on web), so the email carries a clickable link
 * instead of a 6-digit code. The link verifies the account (email
 * ownership) in Supabase ONLY — it never writes verification_status and
 * never touches SuperAdmin KYC approval.
 *
 * The pending role is stored first so the callback route knows which
 * Supabase client must complete the link when the app cold-starts.
 *
 * NOTE: the confirmation email sent at signup comes from the backend
 * (which passes the same redirect to Supabase when the user is created).
 * This helper is the "send it again" path for screens, not a second
 * signup email — do not call it right after a backend signup.
 */
export async function sendEmailVerificationLink(
  supabase: SupabaseClient,
  email: string,
  role: PendingAuthRole,
): Promise<void> {
  const clean = email.trim();
  if (!clean || !clean.includes('@')) {
    throw new Error('Enter a valid email address.');
  }
  await savePendingAuthRole(role);
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: clean,
    options: { emailRedirectTo: getAuthCallbackUrl() },
  });
  if (error) {
    throw new Error(error.message || 'Could not send the verification link. Please try again.');
  }
}

/** The exact message login throws when the account exists but its email
 *  is not verified yet. Screens match on this string to offer a resend.
 *  It is the same wording the customer backend returns (HTTP 403) so the
 *  app shows one consistent message whichever side detects it. */
export const EMAIL_NOT_CONFIRMED_MESSAGE =
  'Your email is not verified yet. Open the verification link sent to your inbox, or enter the code.';

/** True when an auth error string means "email not confirmed". Used to
 *  turn a generic backend / Supabase failure into EMAIL_NOT_CONFIRMED_MESSAGE
 *  so screens can offer a resend instead of a generic login failure. */
export function isEmailNotConfirmedText(text: string): boolean {
  const t = text.toLowerCase();
  return (
    t.includes('email not confirmed') ||
    t.includes('email is not verified') ||
    t.includes('email not verified') ||
    t.includes('not verified yet') ||
    t.includes('email confirmation')
  );
}

let _sb: SupabaseClient | null = null;

/** Shared Supabase client (anon key only — safe to ship in-app).
 *  Used by auth flows that talk to Supabase directly (password reset, etc.). */
export function getSupabaseClient(): SupabaseClient {
  return supabaseClient();
}

/** Lazily build the Supabase client (anon key only — safe to ship in-app). */
function supabaseClient(): SupabaseClient {
  if (_sb) return _sb;
  // Direct process.env access — required for Expo's babel inline transform.
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
  const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';
  if (!url || !anonKey) {
    throw new Error(
      'Supabase not configured — set EXPO_PUBLIC_SUPABASE_URL and ' +
        'EXPO_PUBLIC_SUPABASE_ANON_KEY in mobile/.env (see .env.example).',
    );
  }
  _sb = createClient(url, anonKey, {
    auth: {
      storage: isWeb ? undefined : supabaseSecureStoreAdapter,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false, // native: the callback route owns the URL, not supabase-js
      // PKCE is REQUIRED for native OAuth: supabase-js defaults to the
      // implicit flow (#access_token=... fragment, no ?code=), so the
      // deep-link return carried no code to exchange and Google sign-in
      // always failed on Android.
      flowType: 'pkce',
    },
  });
  return _sb;
}

/**
 * Silently refresh the customer session with the stored Supabase refresh
 * token. Saves the new token pair and returns the fresh access token, or
 * null when refresh is impossible (no refresh token / revoked / expired).
 * Never throws — callers treat null as "re-login required".
 */
export async function refreshCustomerSession(): Promise<string | null> {
  const sess = await getSession();
  const rt = await getRefreshToken();
  if (!rt) return null;
  try {
    const { data, error } = await supabaseClient().auth.refreshSession({
      refresh_token: rt,
    });
    if (error || !data.session) return null;
    // Preserve the stored role verbatim — a rider/farmer refresh must
    // never be rewritten to 'customer'.
    const role = sess?.role === 'farmer' || sess?.role === 'rider' || sess?.role === 'customer' ? sess.role : 'customer';
    await saveSession(data.session.access_token, role, data.session.refresh_token ?? undefined);
    return data.session.access_token;
  } catch {
    return null;
  }
}

/** Refresh the stored session on its OWN Supabase lane (farmer = web
 *  project, customer/rider = mobile project) via the auth token endpoint.
 *  Returns the fresh access token or null. Never throws. This is what
 *  stops a single expired-token 401 during verification from logging
 *  the user out (2026-12-16): the request retries once with the fresh
 *  token, and only a failed refresh reaches the logout watcher. */
export async function refreshStoredSession(): Promise<string | null> {
  const sess = await getSession();
  const rt = await getRefreshToken();
  if (!sess || !rt) return null;
  const url = sess.role === 'farmer'
    ? process.env.EXPO_PUBLIC_WEB_SUPABASE_URL ?? ''
    : process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
  const anonKey = sess.role === 'farmer'
    ? process.env.EXPO_PUBLIC_WEB_SUPABASE_ANON_KEY ?? ''
    : process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';
  if (!url || !anonKey) return null;
  try {
    const res = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: anonKey },
      body: JSON.stringify({ refresh_token: rt }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { access_token?: string; refresh_token?: string };
    if (!body.access_token) return null;
    const role = sess.role === 'farmer' || sess.role === 'rider' ? sess.role : 'customer';
    await saveSession(body.access_token, role, body.refresh_token ?? undefined);
    return body.access_token;
  } catch {
    return null;
  }
}

/** Build the Authorization header from the stored session (empty when logged out). */
async function authHeaders(): Promise<Record<string, string>> {
  const sess = await getSession();
  return sess ? { Authorization: `Bearer ${sess.token}` } : {};
}

/** fetch() with a 15s abort timeout. Throws Error('Request timeout') on expiry. */
async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    const method = (init.method ?? 'GET').toUpperCase();
    if (method === 'GET' && !(init as any).__retried) {
      return fetchWithTimeout(url, { ...init, __retried: true } as RequestInit);
    }
    if ((err as Error).name === 'AbortError') throw new Error('Request timeout');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/** Throw on HTTP error; fire the 401 callback when the token is rejected. */
async function handleResponse<T>(res: Response, method: string, path: string): Promise<T> {
  // Verification status must never log the user out: a stale/lane-
  // mismatched token there shows the screen with a retry, session kept.
  if (res.status === 401 && onUnauthorized && !path.includes('verification-status')) {
    try {
      onUnauthorized();
    } catch {
      // A failing handler must never break the API call itself.
    }
  }
  if (!res.ok) {
    let detail = '';
    try {
      const body = (await res.json()) as { detail?: string };
      if (body && typeof body.detail === 'string') detail = body.detail;
    } catch {
      // Non-JSON error body — status code is enough.
    }
    throw new Error(`${method} ${path} failed: ${res.status}${detail ? ' — ' + detail : ''}`);
  }
  return res.json() as Promise<T>;
}

/** One authenticated request; on 401 refresh the session once and retry
 *  before the logout watcher ever fires (verification must not log out). */
async function apiRequest<T>(method: string, path: string, body?: unknown): Promise<T> {
  const init = async (): Promise<RequestInit> => ({
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(await authHeaders()),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  let res = await fetchWithTimeout(resolveBaseUrl() + path, await init());
  if (res.status === 401 && (await refreshStoredSession())) {
    res = await fetchWithTimeout(resolveBaseUrl() + path, await init());
  }
  return handleResponse<T>(res, method, path);
}

/** Authenticated GET. Throws on HTTP error or 15s timeout. */
export async function apiGet<T>(path: string): Promise<T> {
  return apiRequest<T>('GET', path);
}

/** Authenticated POST with JSON body. Throws on HTTP error or 15s timeout. */
export async function apiPost<T>(path: string, body: unknown): Promise<T> {
  return apiRequest<T>('POST', path, body);
}

/** Authenticated PUT with JSON body. Throws on HTTP error or 15s timeout. */
export async function apiPut<T>(path: string, body: unknown): Promise<T> {
  return apiRequest<T>('PUT', path, body);
}
