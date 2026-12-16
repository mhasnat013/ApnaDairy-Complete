// Real Google OAuth via Supabase Auth (PKCE) — the ONLY Google sign-in.
//
// FARMER APP: the OAuth flow runs against the WEB Supabase project (the
// same project as farmer email/password login — see
// services/authService.getWebSupabaseClient), because the farmer backend
// validates web-project JWTs. The old B2C role lookup (./b2cClient) was
// removed with the B2C client — role detection here is farmer-only.
//
// Flow:
//   1. supabase.auth.signInWithOAuth({ provider: 'google',
//      options: { redirectTo, skipBrowserRedirect: true } })
//   2. Native: WebBrowser.openAuthSessionAsync(oauthUrl, redirectTo),
//      the system browser, then exchangeCodeForSession(code) in-app.
//      Web: full-page redirect to Google (the popup flow cannot return
//      from the apnadairy:// deep link); the browser lands on
//      /auth/callback and app/auth/callback.tsx exchanges the code.
//   3. Supabase redirects to the platform-aware callback URL
//      (apnadairy://auth/callback on native, this deployment's origin +
//      /auth/callback on web) with ?code=...
//   4. exchangeCodeForSession(code) -> real Supabase session (no mocks)
//   5. Role lookup: farmer backend POST /api/v1/auth/me -> 'farmer';
//      otherwise -> 'needs-role' -> the Continue-as screen (role is
//      IMMUTABLE once chosen there).
//
// No Google client ID lives in this code: Supabase holds the OAuth client
// (Google Cloud Client ID + Secret) in the web project's dashboard, so
// there is nothing to invent or hardcode here. When the provider is not
// enabled there, Supabase returns a readable error ("Provider not
// enabled") which is thrown as-is.
//
// ACCOUNT verification vs SuperAdmin verification: Google verifies the
// email, so a Google user is account-verified in Supabase automatically.
// That NEVER writes verification_status and NEVER approves buying — the
// farmer profile is created with status 'pending' and only SuperAdmin
// approval changes the KYC state. Nothing in this file imports or calls
// the KYC verification services.
//
// Dashboard prerequisites (user-side, see ~/workspace/audit/oauth-values.txt):
//   - Supabase dashboard: Authentication -> Providers -> Google ENABLED
//     (Client ID + Client Secret from Google Cloud console)
//   - Supabase dashboard: Authentication -> URL Configuration -> Redirect URLs
//     must contain  https://<project-ref>.supabase.co/auth/v1/callback
//   - Google Cloud console: the SAME callback URL in Authorized redirect URIs
import { exchangeCodeOnce, openGoogleAuthSession, parseOAuthRedirect } from '@shared/api/pkceExchange';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import {
  getApiBaseUrl,
  getAuthCallbackUrl,
  saveSession,
  savePendingAuthRole,
  clearPendingAuthRole,
  sendEmailVerificationLink,
} from '@shared/api/client';
import { getWebSupabaseClient } from '@shared/services/authService';
import { markWelcomeSeen } from '@shared/utils/welcomeSeen';

// Completes any pending web-auth session when the app cold-starts from the
// OAuth redirect (required on Android).
WebBrowser.maybeCompleteAuthSession();

/** Deep-link path Supabase redirects to after Google consent. */
export const GOOGLE_CALLBACK_PATH = 'auth/callback';

/** The exact redirect URI Supabase returns to after Google consent.
 *  Native: the literal apnadairy://auth/callback deep link. Web: this
 *  deployment's origin + /auth/callback, so the
 *  browser lands back in the app. The web origin must be allowlisted in
 *  the web Supabase project (Authentication -> URL Configuration ->
 *  Redirect URLs). */
export function googleRedirectUri(): string {
  // Literal, platform-aware callback (native: apnadairy://auth/callback,
  // web: origin + /auth/callback) — exactly the URI that must be
  // allowlisted in Supabase, and exactly what openAuthSessionAsync
  // listens for. makeRedirectUri could vary by build type and silently
  // mismatch the allowlist.
  return getAuthCallbackUrl();
}

// 'customer' is kept in the union so the shared login/signup screens still
// type-check; this farmer build never returns it (no B2C backend is wired).
export type GoogleOAuthOutcome =
  | { kind: 'customer'; accessToken: string }
  | { kind: 'farmer'; accessToken: string }
  | {
      kind: 'needs-role';
      userId: string;
      email: string | null;
      fullName: string | null;
    };


/** Readable detail from a failed link/me response. */
async function errorDetail(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { detail?: string };
    if (body && typeof body.detail === 'string' && body.detail) return body.detail;
  } catch {
    // Non-JSON body — fall through to the generic message.
  }
  return `${fallback} (HTTP ${res.status})`;
}

const OAUTH_TIMEOUT_MS = 45000;

/** fetch with a hard timeout so a dead network can't hang the login screen. */
async function fetchTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OAUTH_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw new Error('Request timeout');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Ask the farmer backend whether this Google user already has a farmer
 * profile. Raw fetch on purpose: the 404/403 "no profile" answers are
 * EXPECTED here and must never trip the global 401 logout watcher.
 */
async function detectRole(accessToken: string): Promise<'farmer' | null> {
  const headers = { Authorization: `Bearer ${accessToken}` };
  try {
    const res = await fetchTimeout(`${getApiBaseUrl()}/api/v1/auth/me`, {
      method: 'POST',
      headers,
    });
    if (res.ok) {
      const body = (await res.json().catch(() => ({}))) as { role?: string };
      // Trigger-created rows carry role 'customer' until Continue-as
      // links them as farmer — only a real farmer skips role pick.
      if (body.role === 'farmer') return 'farmer';
    }
  } catch {
    // Farmer backend unreachable — role stays unknown.
  }
  return null;
}

/**
 * Run the full real Google sign-in. Never returns mock data; every error is
 * a readable English message the login screen can show as-is.
 *
 * - User cancels the browser -> Error('Google sign-in was cancelled.')
 * - No code in the redirect -> readable error, no crash
 * - Existing farmer -> session saved, outcome tells the caller the portal
 * - No farmer profile yet -> outcome 'needs-role'; caller pushes
 *   /(auth)/continue-as to create it via linkGoogleProfile()
 *
 * The pending-auth role ('farmer') is stored before the browser opens so
 * the cold-start callback route (app/auth/callback.tsx) knows this flow
 * belongs to the web project, and cleared when the warm flow finishes.
 * If the app is killed while the browser is open the flag survives in
 * storage, which is exactly when the callback needs it.
 */
let googleInFlight: Promise<GoogleOAuthOutcome> | null = null;

/** Guarded entry: a double tap (or login + Continue-as racing) must not
 *  start a second OAuth flow that overwrites the first flow's verifier. */
export function startGoogleOAuth(): Promise<GoogleOAuthOutcome> {
  if (!googleInFlight) {
    googleInFlight = startGoogleOAuthOnce().finally(() => {
      googleInFlight = null;
    });
  }
  return googleInFlight;
}

async function startGoogleOAuthOnce(): Promise<GoogleOAuthOutcome> {
  const redirectTo = googleRedirectUri();
  const supabase = getWebSupabaseClient();
  await savePendingAuthRole('farmer');
  // The user already passed the splash to reach login/signup: a
  // relaunch after account select must never replay welcome/splash.
  await markWelcomeSeen();
  let keepPendingRole = false;
  try {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
    });
    if (error) throw new Error(error.message || 'Google sign-in could not start.');
    if (!data?.url) throw new Error('Google sign-in could not start.');

    if (Platform.OS === 'web') {
      // Web: full-page redirect to Google. The popup flow cannot return
      // from the apnadairy:// deep link, and a popup would race the
      // /auth/callback route for the one-time PKCE code. With a full
      // redirect the browser lands on /auth/callback and that route
      // alone exchanges the code (the PKCE verifier survives in
      // localStorage). This function never returns on web (the page
      // navigates away), so the pending role stays stored for the
      // callback route and the login screen never routes on a stale page.
      if (typeof window === 'undefined' || !window.location) {
        throw new Error('Google sign-in is not available in this browser. Please try again.');
      }
      window.location.assign(data.url);
      await new Promise<void>(() => {});
      throw new Error('Google sign-in could not start.'); // Unreachable: the page is navigating away.
    }

    const result = await openGoogleAuthSession(data.url, redirectTo);
    if (result.type === 'dismiss' || result.type === 'cancel') {
      throw new Error('Google sign-in was cancelled.');
    }
    if (result.type !== 'success') {
      throw new Error('Google sign-in failed. Please try again.');
    }

    const { code, flowId } = parseOAuthRedirect(result.url);
    if (!code) {
      throw new Error('Google sign-in could not finish. Please try again.');
    }

    // Prefer the flow id signInWithOAuth returned for THIS flow (see
    // the customer lane): without it the exchange reads the most
    // recent flow's verifier, which a second flow overwrites.
    const oauthFlowId = (data as { flowId?: string }).flowId ?? null;
    const { session } = await exchangeCodeOnce(supabase, code, flowId ?? oauthFlowId);

    const { data: userData, error: userError } = await supabase.auth.getUser();
    const user = userData?.user;
    if (userError || !user) {
      throw new Error(userError?.message || 'Could not retrieve the Google user information.');
    }

    const role = await detectRole(session.access_token);
    if (role === 'farmer') {
      await saveSession(session.access_token, 'farmer', session.refresh_token ?? undefined);
      return { kind: 'farmer', accessToken: session.access_token };
    }

    const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
    const fullName =
      (meta.full_name as string | undefined) ??
      (meta.name as string | undefined) ??
      null;
    // Keep the pending lane stored (like the customer lane): if the
    // app relaunches before Continue-as, the callback/index guard
    // still knows this Google session belongs to the farmer project
    // and resumes at role selection instead of splash/login.
    keepPendingRole = true;
    return {
      kind: 'needs-role',
      userId: user.id,
      email: user.email ?? null,
      fullName,
    };
  } finally {
    if (!keepPendingRole) await clearPendingAuthRole();
  }
}

/**
 * Farmer Google sign-in with a void contract (Track 1 screens own routing).
 * Runs the same real flow as startGoogleOAuth(): the Supabase session is
 * established and the app session is saved for a known farmer.
 *
 * - Existing farmer -> app session saved; caller routes to /(tabs)/home.
 * - Brand-new Google user (no farmer profile yet) -> resolves with NO app
 *   session saved; the Supabase (Google) session is established. The
 *   caller detects this with getSession() === null after the call and
 *   routes to /(auth)/continue-as, which creates the profile row via
 *   linkGoogleProfile().
 */
export async function signInWithGoogle(): Promise<void> {
  await startGoogleOAuth();
}

/** Role is chosen ONCE at first sign-up (2026-12-16): if a live web-lane
 *  Google session already belongs to an existing farmer, save the app
 *  session and return true so the caller goes DIRECT to farmer home —
 *  never the Continue-as role screen again. No browser is opened. */
export async function tryExistingFarmerSession(): Promise<boolean> {
  try {
    const supabase = getWebSupabaseClient();
    const { data } = await supabase.auth.getSession();
    const session = data.session;
    if (!session) return false;
    if ((await detectRole(session.access_token)) !== 'farmer') return false;
    await saveSession(session.access_token, 'farmer', session.refresh_token ?? undefined);
    return true;
  } catch {
    return false;
  }
}

/**
 * (Re-)send the Supabase signup confirmation LINK to a farmer email.
 * The link points at the platform-aware callback URL (see
 * getAuthCallbackUrl); clicking it verifies the account (email
 * ownership) automatically in Supabase. It never grants SuperAdmin KYC
 * verification and never changes the farmer profile status (which stays
 * 'pending' until SuperAdmin approval).
 *
 * This is the "send it again" path. The confirmation email sent at signup
 * comes from the farmer backend (which passes the same deep link to
 * Supabase when the user is created), so do not call this right after
 * signup — the user would get two emails.
 */
export async function sendVerificationLink(email: string): Promise<void> {
  await sendEmailVerificationLink(getWebSupabaseClient(), email, 'farmer');
}

/**
 * Create the farmer profile row for a Google user, then save the session.
 * Called ONCE from the Continue-as screen — after this the role is immutable.
 *
 * Backend: POST /api/v1/auth/google-link { full_name, phone } — idempotent;
 * an existing row returns created:false and the flow continues normally.
 */
export async function linkGoogleProfile(
  role: 'farmer' | 'customer',
  details: { fullName: string; phone: string },
): Promise<{ created: boolean }> {
  const fullName = details.fullName.trim();
  if (!fullName) throw new Error('Please enter your name.');
  const phone = details.phone.trim();

  if (role !== 'farmer') {
    throw new Error('Customer accounts are not supported in the farmer app.');
  }

  const supabase = getWebSupabaseClient();
  const { data } = await supabase.auth.getSession();
  const session = data.session;
  if (!session) {
    throw new Error('Google session is missing. Please sign in with Google again.');
  }
  const headers = {
    Authorization: `Bearer ${session.access_token}`,
    'Content-Type': 'application/json',
  };

  const res = await fetchTimeout(`${getApiBaseUrl()}/api/v1/auth/google-link`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ full_name: fullName, phone }),
  });
  if (!res.ok) throw new Error(await errorDetail(res, 'Failed to create the farmer profile'));
  const out = (await res.json()) as { created?: boolean };
  await saveSession(session.access_token, 'farmer', session.refresh_token ?? undefined);
  return { created: out.created !== false };
}
