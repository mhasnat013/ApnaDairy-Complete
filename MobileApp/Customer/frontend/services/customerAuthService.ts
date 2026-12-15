// Customer (B2C) auth service — real API calls to the customer backend.
// The customer backend base URL comes from EXPO_PUBLIC_B2C_API_URL.
// Sessions are saved with role='customer' via the shared session store,
// so the rest of the app (401 handling, role gating) works unchanged.
//
// ACCOUNT verification vs SuperAdmin verification: this file concerns the
// Supabase account (email ownership) ONLY. A confirmation link click sets
// email_confirmed_at in Supabase Auth. It NEVER writes
// verification_status and NEVER approves buying — that is the SuperAdmin
// KYC state and only SuperAdmin approval changes it. The
// verification_status field below appears only as a READ-ONLY value in
// the backend's link-profile response type.
import { saveSession, getSupabaseClient, sendEmailVerificationLink, EMAIL_NOT_CONFIRMED_MESSAGE, isEmailNotConfirmedText } from '@shared/api/client';
import { getB2CBaseUrl as getSharedB2CBaseUrl } from '@shared/api/b2cClient';

// FIX: this file previously read the env directly and threw when it was
// unset, while the rest of the customer app works through b2cClient's
// production fallback. Delegate to b2cClient so the base URL (direct
// process.env access + production fallback, trailing slash trimmed) is the
// same everywhere. Export name and signature are unchanged.
export function getB2CBaseUrl(): string {
  return getSharedB2CBaseUrl();
}

// FIX: requests previously had no timeout and could hang a loading state
// forever on a stalled network. Abort after 20 seconds (same as b2cClient)
// and reject with a specific timeout error instead of hanging.
async function b2cPost<T>(path: string, body: unknown, token?: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  let res: Response;
  try {
    res = await fetch(`${getB2CBaseUrl()}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw new Error('Request timeout');
    throw err;
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = (data as { detail?: unknown }).detail;
    throw new Error(
      typeof detail === 'string' ? detail : `Request failed (${res.status}). Please try again.`
    );
  }
  return data as T;
}

export interface CustomerLoginOut {
  access_token: string;
  refresh_token: string;
  user_id: string;
  email: string;
}

/**
 * Real customer login via the customer backend.
 * Saves the session with role='customer' and returns.
 *
 * Unverified email is surfaced distinctly: the backend answers HTTP 403
 * with "Your email is not verified yet..." and this function rethrows that
 * exact message (EMAIL_NOT_CONFIRMED_MESSAGE) so screens can offer a
 * resend (sendVerificationLink in services/customer/authService) instead
 * of a generic login failure.
 */
export async function loginCustomer(email: string, password: string): Promise<void> {
  let out: CustomerLoginOut;
  try {
    out = await b2cPost<CustomerLoginOut>('/api/v1/auth/login', {
      email: email.trim(),
      password,
    });
  } catch (e) {
    if (e instanceof Error && isEmailNotConfirmedText(e.message)) {
      throw new Error(EMAIL_NOT_CONFIRMED_MESSAGE);
    }
    throw e;
  }
  if (!out.access_token) {
    throw new Error('Login failed. Please try again.');
  }
  await saveSession(out.access_token, 'customer', out.refresh_token ?? null);
}

export interface CustomerSignupInput {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  password: string;
}

/**
 * Real customer signup via the customer backend.
 * The backend creates the Supabase user UNCONFIRMED and Supabase sends the
 * confirmation email — a clickable LINK (apnadairy://auth/callback) when
 * the project email template is link-based, the 6-digit code otherwise.
 * The app must then complete verification (link click, handled by the
 * app/auth/callback route, or the code on the verify screen) before the
 * account is usable.
 */
export async function signupCustomer(input: CustomerSignupInput): Promise<void> {
  await b2cPost('/api/v1/auth/signup', {
    email: input.email.trim(),
    password: input.password,
    first_name: input.firstName.trim(),
    last_name: input.lastName.trim(),
    phone: input.phone.trim(),
    role: 'customer',
  });
}

export interface CustomerVerifyOut {
  access_token: string;
  refresh_token: string;
  user_id: string;
  email: string;
  verified: boolean;
  login_required: boolean;
}

/**
 * Verify the 6-digit email OTP from customer signup.
 * When the backend returns session tokens, they are saved with
 * role='customer' (or 'rider' when the signup was a rider signup —
 * REDESIGN v4, third role). When login_required is true, the user
 * must log in.
 */
export async function verifyCustomerEmail(
  email: string,
  code: string,
  role: 'customer' | 'rider' = 'customer'
): Promise<{ loginRequired: boolean }> {
  const out = await b2cPost<CustomerVerifyOut>('/api/v1/auth/verify-email', {
    email: email.trim(),
    token: code.trim(),
  });
  if (out.access_token) {
    await saveSession(out.access_token, role, out.refresh_token ?? null);
  }
  return { loginRequired: out.login_required === true };
}

/** Resend the signup email OTP. */
export async function resendCustomerVerification(email: string): Promise<void> {
  await b2cPost('/api/v1/auth/resend-verification', { email: email.trim() });
}

/**
 * (Re-)send the Supabase signup confirmation LINK to a customer email.
 * The link points at the platform-aware callback URL (see
 * getAuthCallbackUrl); clicking it verifies the account (email
 * ownership) automatically in Supabase. It never grants SuperAdmin KYC
 * verification and never changes verification_status.
 * This is the "send it again" path — the confirmation email sent at
 * signup comes from the customer backend, so do not call this right
 * after signup.
 */
export async function sendCustomerVerificationLink(email: string): Promise<void> {
  await sendEmailVerificationLink(getSupabaseClient(), email, 'customer');
}

export interface CustomerLinkOut {
  user_id: string;
  role: string;
  verification_status: string;
  created: boolean;
}

/**
 * Link a Google-OAuth user as a customer (Continue-as flow).
 * Call with the Supabase access token from the Google session; the backend
 * validates the JWT server-side and reads the email from the token.
 */
export async function linkCustomerGoogleProfile(
  firstName: string,
  lastName: string,
  phone: string,
  supabaseAccessToken: string,
  role: 'customer' | 'rider' = 'customer'
): Promise<CustomerLinkOut> {
  return b2cPost<CustomerLinkOut>(
    '/api/v1/auth/link-profile',
    {
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      phone: phone.trim(),
      role,
    },
    supabaseAccessToken
  );
}
