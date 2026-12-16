// Customer auth service — B2C backend (/auth) + shared Supabase session.
// Passwords never touch our backend on login: supabase-js talks to Supabase
// Auth directly; the access token is saved via saveSession() and sent as
// Authorization: Bearer on every B2C call. Google sign-in uses the MOBILE
// Supabase project directly (the customer backend validates mobile-project
// JWTs) — see signInWithGoogle().
//
// ACCOUNT verification vs SuperAdmin verification: everything in this file
// concerns the Supabase account (email ownership) ONLY. Clicking the email
// confirmation link sets email_confirmed_at in Supabase Auth. It NEVER
// writes verification_status and NEVER approves buying — that is the
// SuperAdmin KYC state (name / phone / CNIC / photo) and only SuperAdmin
// approval changes it. This file never imports or calls the KYC
// verification services.
import { exchangeCodeOnce, openGoogleAuthSession, parseOAuthRedirect } from '@shared/api/pkceExchange';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { b2cPost, getB2CBaseUrl } from '@shared/api/b2cClient';
import {
  saveSession,
  clearSession,
  getSupabaseClient,
  getAuthCallbackUrl,
  savePendingAuthRole,
  clearPendingAuthRole,
  sendEmailVerificationLink,
  EMAIL_NOT_CONFIRMED_MESSAGE,
  isEmailNotConfirmedText,
} from '@shared/api/client';
import type { CustomerProfile } from '@customer/types/customerModels';
import { markWelcomeSeen } from '@shared/utils/welcomeSeen';

// Completes any pending web-auth session when the app cold-starts from the
// OAuth redirect (required on Android). Idempotent — googleAuth.ts calls
// it too.
WebBrowser.maybeCompleteAuthSession();

/** The exact redirect URI Supabase returns to after Google consent.
 *  Native: the literal apnadairy://auth/callback deep link. Web: this
 *  deployment's origin + /auth/callback, so the
 *  browser lands back in the app. The web origin must be allowlisted in
 *  the mobile Supabase project (Authentication -> URL Configuration ->
 *  Redirect URLs). */
function customerRedirectUri(): string {
  // Literal callback (native: apnadairy://auth/callback) — see
  // googleAuth.googleRedirectUri for why makeRedirectUri is not used.
  return getAuthCallbackUrl();
}


const PROFILE_CHECK_TIMEOUT_MS = 45000;

/** Existing profile role for this Google user ('customer' | 'rider'), or null.
 *  Raw fetch on purpose: the 404 "no profile" answer is EXPECTED here and
 *  must never trip the global 401 logout watcher, and no app session is
 *  saved yet so the shared b2cPost header helper cannot be used. */
async function customerProfileRole(
  accessToken: string,
): Promise<'customer' | 'rider' | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROFILE_CHECK_TIMEOUT_MS);
  try {
    const res = await fetch(`${getB2CBaseUrl()}/api/v1/auth/me`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const body = (await res.json().catch(() => ({}))) as { role?: string };
    // Riders live on this same backend/project: an existing rider Google
    // user must land on the rider home, never be saved as a customer.
    return body.role === 'rider' ? 'rider' : 'customer';
  } catch {
    // Customer backend unreachable — treat as "no profile known".
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Customer Google sign-in via Supabase OAuth (PKCE) on the MOBILE project.
 * No Google client ID lives in this code: Supabase holds the OAuth client
 * (Google Cloud Client ID + Secret) in the mobile project's dashboard, so
 * there is nothing to invent or hardcode here. When the provider is not
 * enabled there, Supabase returns a readable error ("Provider not enabled")
 * which is thrown as-is.
 *
 * Flow: signInWithOAuth -> system browser -> platform-aware callback URL
 * (apnadairy://auth/callback on native, this deployment's origin +
 * /auth/callback on web) -> exchangeCodeForSession -> real Supabase
 * session. Google verifies the email, so no confirmation link is needed
 * for Google users. On web the browser does a full-page redirect (the
 * popup flow cannot return from the deep link); the /auth/callback route
 * exchanges the code.
 *
 * Contract is Promise<void> (Track 1 screens own routing):
 * - Existing customer profile -> the app session is saved (role='customer')
 *   and the caller routes to the customer home.
 * - Brand-new Google user (no customer profile row yet) -> resolves with
 *   NO app session saved; the Supabase (Google) session is established and
 *   the pending role stays stored as 'customer'. The caller detects this
 *   by checking the Supabase session directly (see
 *   /(auth)/continue-as, which creates the profile row via
 *   linkCustomerGoogleProfile()).
 */
let googleInFlight: Promise<void> | null = null;

/** Guarded entry: a double tap must not start a second OAuth flow that
 *  overwrites the first flow's PKCE verifier ("invalid flow state"). */
export function signInWithGoogle(): Promise<void> {
  if (!googleInFlight) {
    googleInFlight = signInWithGoogleOnce().finally(() => {
      googleInFlight = null;
    });
  }
  return googleInFlight;
}

async function signInWithGoogleOnce(): Promise<void> {
  const redirectTo = customerRedirectUri();
  const supabase = getSupabaseClient();
  // Stored BEFORE the browser opens so the cold-start callback route knows
  // this flow belongs to the mobile (customer) project.
  await savePendingAuthRole('customer');
  // The user already passed the splash to reach login/signup: a
  // relaunch after account select must never replay welcome/splash.
  await markWelcomeSeen();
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

    // Prefer the flow id signInWithOAuth returned for THIS flow; the
    // redirect only carries sb_flow_id when that experimental option
    // is on, and without a flow id the exchange reads the most recent
    // flow's verifier (wrong after any second flow starts).
    const oauthFlowId = (data as { flowId?: string }).flowId ?? null;
    const { session } = await exchangeCodeOnce(supabase, code, flowId ?? oauthFlowId);

    const profileRole = await customerProfileRole(session.access_token);
    if (profileRole) {
      await saveSession(session.access_token, profileRole, session.refresh_token ?? undefined);
      await clearPendingAuthRole();
    }
    // No customer profile yet: resolve with the Google session established
    // but no app session saved (see the doc comment above). The pending
    // role stays stored so the Continue-as screen and the callback route
    // know this is the customer lane.
  } catch (e) {
    await clearPendingAuthRole();
    throw e;
  }
}

/**
 * (Re-)send the Supabase signup confirmation LINK to a customer email.
 * The link points at the platform-aware callback URL (see
 * getAuthCallbackUrl); clicking it verifies the account (email
 * ownership) automatically in Supabase. It never grants SuperAdmin KYC
 * verification and never changes verification_status.
 *
 * This is the "send it again" path. The confirmation email sent at signup
 * comes from the customer backend (which passes the same deep link to
 * Supabase when the user is created), so do not call this right after
 * signup — the user would get two emails.
 */
export async function sendVerificationLink(email: string): Promise<void> {
  await sendEmailVerificationLink(getSupabaseClient(), email, 'customer');
}

/** Signup payload — creates the Supabase user + customer_profiles row. */
export interface CustomerSignupInput {
  email: string;
  password: string;
  first_name: string;
  last_name: string;
  phone: string;
}

interface SignupOut {
  user_id: string;
  email: string;
  verification_required?: boolean;
  role?: string;
  verification_status?: string;
}

interface LoginOut {
  access_token: string;
  refresh_token: string;
  user_id: string;
  email: string;
}

interface VerifyEmailOut {
  access_token?: string | null;
  refresh_token?: string | null;
  user_id: string;
  email: string;
  verified: boolean;
  login_required?: boolean;
}

/** Register a new customer via the REAL email flow.
 *
 * The backend creates the Supabase user UNCONFIRMED and Supabase sends the
 * confirmation email — a clickable LINK (apnadairy://auth/callback) when
 * the project email template is link-based, the 6-digit code otherwise.
 * No session tokens are returned here — the caller must route to the
 * verify-email screen next (code entry) or wait for the link click, which
 * the app/auth/callback route completes.
 */
export async function signupCustomer(input: CustomerSignupInput): Promise<SignupOut> {
  if (!input.email.trim() || !input.password || !input.first_name.trim() || !input.phone.trim()) {
    throw new Error('All fields are required.');
  }
  return b2cPost<SignupOut>('/api/v1/auth/signup', { ...input, role: 'customer' });
}

/** Verify the 6-digit email OTP. On success saves the session tokens and
 * returns the profile; throws a readable error for wrong/expired codes. */
export async function verifyEmail(email: string, token: string): Promise<CustomerProfile> {
  const clean = token.replace(/\D/g, '');
  if (clean.length < 4) throw new Error('Enter the complete code.');
  const res = await b2cPost<VerifyEmailOut>('/api/v1/auth/verify-email', {
    email: email.trim(),
    token: clean,
  });
  if (res.login_required || !res.access_token) {
    // Verified but no session issued — user logs in with their password.
    throw new Error('Your email has been verified. Please log in.');
  }
  await saveSession(res.access_token, 'customer', res.refresh_token ?? undefined);
  const profile = await getMyProfile();
  if (profile.role !== 'customer') {
    await clearSession();
    throw new Error('This account is not a customer account.');
  }
  return profile;
}

/**
 * Email+password login through the backend (returns Supabase session tokens).
 * Saves the access + refresh tokens so all later B2C calls are authenticated,
 * and verifies the linked profile is actually a customer account.
 *
 * Unverified email is surfaced distinctly: the backend answers HTTP 403
 * with "Your email is not verified yet..." and this function rethrows that
 * exact message (EMAIL_NOT_CONFIRMED_MESSAGE) so screens can offer a
 * resend (sendVerificationLink) instead of a generic login failure.
 */
export async function loginCustomer(email: string, password: string): Promise<CustomerProfile> {
  if (!email.trim()) throw new Error('Enter your email.');
  if (!password) throw new Error('Enter your password.');
  let res: LoginOut;
  try {
    res = await b2cPost<LoginOut>('/api/v1/auth/login', { email, password });
  } catch (e) {
    if (e instanceof Error && isEmailNotConfirmedText(e.message)) {
      throw new Error(EMAIL_NOT_CONFIRMED_MESSAGE);
    }
    throw e;
  }
  await saveSession(res.access_token, 'customer', res.refresh_token);
  let profile: CustomerProfile;
  try {
    profile = await getMyProfile();
  } catch (e) {
    // No customer profile row (e.g. a rider account: /auth/me answers
    // 404 "Profile not found."). This is not a customer account, so
    // clear the session and say so — the login screen then falls
    // through to the rider lane instead of showing a wrong-password
    // error. A real customer whose row is missing ends up with the
    // same generic error as before, after the rider + farmer lanes.
    await clearSession();
    throw new Error('This account is not a customer account.');
  }
  if (profile.role !== 'customer') {
    // Wrong portal: a farmer account must never enter the customer app.
    await clearSession();
    throw new Error('This account is not a customer account.');
  }
  return profile;
}

/** Current customer profile derived from the stored JWT (never a passed id). */
export async function getMyProfile(): Promise<CustomerProfile> {
  return b2cPost<CustomerProfile>('/api/v1/auth/me', {});
}
