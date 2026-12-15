// REDESIGN v2 (2026-12-04): premium restyle — theme tokens via useTheme(),
// EN/UR strings via useLanguage(). Logic, routes, service calls unchanged.
// OAuth + email-link callback route: handles apnadairy://auth/callback
//
// TWO entry points lead here:
//   WARM flow: WebBrowser.openAuthSessionAsync() (see src/api/googleAuth.ts
//   and src/services/customer/authService.ts) intercepts the redirect and
//   the sign-in finishes in-app — this screen is never shown.
//   COLD-START flow: Android kills the app while the system browser is
//   open (or the user taps an email link from their mail app), the
//   redirect re-launches the app fresh and Expo Router lands here.
//   WEB flow: on the web build the browser does a full-page redirect to
//   Google (openAuthSessionAsync cannot return from the deep link); the
//   browser lands on /auth/callback?code=... (or ?token_hash=... for
//   email links) and this screen exchanges the code. The PKCE verifier
//   survives the navigation in localStorage, and the pending role
//   (saved before the redirect) picks the right Supabase project. The
//   web redirect URL is this deployment's origin + /auth/callback (see
//   getAuthCallbackUrl) and must be allowlisted in both Supabase
//   projects (Authentication -> URL Configuration -> Redirect URLs).
//
// LINK KINDS handled (all English messages, no mocks):
//   - Google OAuth:            ?code=...                    (PKCE code)
//   - Email confirmation link: ?code=...&type=signup       (PKCE code) or
//                              ?token_hash=...&type=signup (token hash)
//   - Legacy implicit links:   #access_token=...&refresh_token=...
//   - Provider errors:         ?error=...&error_description=...
//   - Password recovery:       type=recovery — NOT handled here; the
//     RecoveryLinkHandler in app/_layout.tsx owns those links.
//
// WHICH SUPABASE PROJECT? A deep link does not say. The flow that opened
// the browser or sent the link stored the pending role first
// (savePendingAuthRole: 'customer' = mobile project, 'farmer' = web
// project) and this screen tries that client first, then the other
// project. A code / token_hash issued by one project simply fails on the
// other, so trying both is safe.
//
// WHAT "VERIFIED" MEANS HERE: clicking the link sets email_confirmed_at
// in Supabase Auth — account (email ownership) verification ONLY. This
// screen NEVER writes verification_status, never imports or calls the
// KYC verification services, and never grants SuperAdmin approval.
// Buying still needs verification_status == 'approved' from SuperAdmin.
// After the session is established the screen only checks whether a
// profile row already exists (POST /auth/me on the matching backend):
//   - profile exists -> save the app session, go home
//   - no profile, email signup (user_metadata has first_name) -> create
//     the row via the idempotent /auth/link-profile endpoint (which
//     writes verification_status 'pending', never 'approved'), then home
//   - no profile, Google OAuth (no first_name in metadata) -> the
//     Continue-as screen, where the user picks the role (immutable)
//
// NOTE (cold start on native): supabase-js keeps the PKCE verifier in
// memory unless a persistent storage adapter is configured. Both Supabase
// clients now pass the SecureStore-backed adapter from
// src/api/supabaseStorage.ts, so the verifier survives an app kill and a
// cold-start ?code= exchange can succeed on a physical phone.
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { useRouter, useLocalSearchParams, useGlobalSearchParams } from 'expo-router';
import * as Linking from 'expo-linking';
import type { SupabaseClient, Session, User } from '@supabase/supabase-js';
import { Screen } from '@shared/components/common/Screen';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { getWebSupabaseClient } from '@shared/services/authService';
import {
  getApiBaseUrl,
  getSupabaseClient,
  saveSession,
  getPendingAuthRole,
  clearPendingAuthRole,
  type PendingAuthRole,
} from '@shared/api/client';
import { getB2CBaseUrl } from '@shared/api/b2cClient';
import { linkCustomerGoogleProfile } from '@customer/services/customerAuthService';
import { exchangeCodeOnce, wasCodeExchanged } from '@shared/api/pkceExchange';
import { getSession } from '@shared/api/client';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  title: { en: 'Signing in', ur: 'سائن ان ہو رہا ہے' },
  subtitle: { en: 'Please wait', ur: 'براہ کرم انتظار کریں' },
};


/** One query/fragment value; expo-router may give string | string[]. */
function firstParam(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/** Everything this route can be given, from router params or the raw URL. */
interface CallbackParams {
  code?: string;
  flowId?: string;
  tokenHash?: string;
  type?: string;
  error?: string;
  errorDescription?: string;
  accessToken?: string;
  refreshToken?: string;
}

/** Parse a full callback URL (query string + #fragment) into CallbackParams. */
function parseCallbackUrl(url: string): CallbackParams {
  const out: CallbackParams = {};
  try {
    const parsed = Linking.parse(url);
    const q = (parsed.queryParams ?? {}) as Record<string, unknown>;
    if (typeof q.code === 'string') out.code = q.code;
    if (typeof q.sb_flow_id === 'string') out.flowId = q.sb_flow_id;
    if (typeof q.token_hash === 'string') out.tokenHash = q.token_hash;
    if (typeof q.type === 'string') out.type = q.type;
    if (typeof q.error === 'string') out.error = q.error;
    if (typeof q.error_description === 'string') out.errorDescription = q.error_description;
  } catch {
    // A malformed URL simply yields no params below.
  }
  const fragment = url.split('#')[1] ?? '';
  if (fragment) {
    const fragParams = Object.fromEntries(new URLSearchParams(fragment));
    if (typeof fragParams.access_token === 'string') out.accessToken = fragParams.access_token;
    if (typeof fragParams.refresh_token === 'string') out.refreshToken = fragParams.refresh_token;
    if (typeof fragParams.type === 'string' && !out.type) out.type = fragParams.type;
  }
  return out;
}

/** The Supabase client for a lane: 'customer' = mobile project, 'farmer' = web project. */
function clientForRole(role: PendingAuthRole): SupabaseClient {
  return role === 'farmer' ? getWebSupabaseClient() : getSupabaseClient();
}

/** Candidate lanes in try order: the stored pending role first (when the
 *  flow set one), then customer, then farmer. Deduped. */
function candidateRoles(pending: PendingAuthRole | null): PendingAuthRole[] {
  const roles: PendingAuthRole[] = [];
  if (pending) roles.push(pending);
  if (!roles.includes('customer')) roles.push('customer');
  if (!roles.includes('farmer')) roles.push('farmer');
  return roles;
}

const LINK_TIMEOUT_MS = 45000;

/** fetch with a hard timeout so a dead network can't hang this screen. */
async function fetchTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LINK_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw new Error('Request timeout');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/** A completed Supabase session plus the lane (project) it came from. */
interface EstablishedSession {
  session: Session;
  user: User | null;
  role: PendingAuthRole;
}

/**
 * Try `attempt` on each candidate client in order; return the first
 * success with the lane it succeeded on. A code / token issued by one
 * project fails cleanly on the other, so this is safe. Throws the last
 * error when every client fails.
 */
async function tryClients<T>(
  roles: PendingAuthRole[],
  attempt: (client: SupabaseClient) => Promise<T>,
): Promise<{ value: T; role: PendingAuthRole }> {
  let lastError: unknown = null;
  for (const role of roles) {
    try {
      const value = await attempt(clientForRole(role));
      return { value, role };
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Could not complete sign-in.');
}

/** Exchange a PKCE `code` for a session on the given client. The
 *  sb_flow_id from the redirect selects this flow's verifier slot —
 *  without it supabase-js reads the most-recent flow's verifier and
 *  GoTrue answers "invalid flow state" (see pkceExchange.ts). */
async function exchangeCode(
  client: SupabaseClient,
  code: string,
  flowId?: string,
): Promise<{ session: Session; user: User | null }> {
  return exchangeCodeOnce(client, code, flowId);
}

/** Verify an email-link token_hash on the given client. The confirmation
 *  email token verifies with type 'email' (same as the backend's
 *  verify-email endpoint). No email address is needed — GoTrue resolves
 *  the user from the hash. */
async function verifyTokenHash(
  client: SupabaseClient,
  tokenHash: string,
): Promise<{ session: Session; user: User | null }> {
  const { data, error } = await client.auth.verifyOtp({
    token_hash: tokenHash,
    type: 'email',
  });
  if (error || !data.session) {
    throw new Error(error?.message || 'The verification link is incorrect or has expired.');
  }
  return { session: data.session, user: data.user ?? data.session.user ?? null };
}

/** Establish a session from legacy implicit-flow fragment tokens. */
async function setFragmentSession(
  client: SupabaseClient,
  accessToken: string,
  refreshToken: string,
): Promise<{ session: Session; user: User | null }> {
  const { data, error } = await client.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  });
  if (error || !data.session) {
    throw new Error(error?.message || 'Could not complete sign-in.');
  }
  // setSession stores whatever it is given, so confirm the tokens really
  // belong to this project before trusting them.
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) {
    await client.auth.signOut().catch(() => {});
    throw new Error('Could not complete sign-in.');
  }
  return { session: data.session, user: userData.user };
}

/** Does this access token have a farmer profile row? Raw fetch on
 *  purpose: a 404 "no profile" is EXPECTED here and must never trip the
 *  global 401 logout watcher. */
async function hasFarmerProfile(accessToken: string): Promise<boolean> {
  try {
    const res = await fetchTimeout(`${getApiBaseUrl()}/api/v1/auth/me`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return false;
    const body = (await res.json().catch(() => ({}))) as { role?: string };
    return body.role === 'farmer';
  } catch {
    return false;
  }
}

/** Does this access token have a customer profile row? Same raw-fetch
 *  reasoning as hasFarmerProfile — no app session is saved yet. */
async function customerProfileRole(
  accessToken: string,
): Promise<'customer' | 'rider' | null> {
  try {
    const res = await fetchTimeout(`${getB2CBaseUrl()}/api/v1/auth/me`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return null;
    const body = (await res.json().catch(() => ({}))) as { role?: string };
    return body.role === 'rider' ? 'rider' : 'customer';
  } catch {
    return null;
  }
}

export default function AuthCallbackScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const router = useRouter();
  const params = useLocalSearchParams<{
    code?: string;
    sb_flow_id?: string;
    token_hash?: string;
    type?: string;
    error?: string;
    error_description?: string;
  }>();
  // Third param source: on an Android cold start the route params can
  // hydrate after this screen mounts, so the global params are read again
  // inside the effect alongside the local params and the launch URL.
  const globalParams = useGlobalSearchParams<{
    code?: string;
    sb_flow_id?: string;
    token_hash?: string;
    type?: string;
    error?: string;
    error_description?: string;
  }>();
  // Guard so the code is exchanged exactly once, even if the URL arrives
  // through more than one source (initial URL + 'url' event).
  const handledRef = useRef(false);
  const isEmailLink =
    firstParam(params.type) === 'signup' ||
    firstParam(params.type) === 'email' ||
    firstParam(params.type) === 'email_change';
  const [message, setMessage] = useState(
    isEmailLink ? 'Verifying your email...' : 'Completing Google sign-in...',
  );

  useEffect(() => {
    let alive = true;
    const fail = (e: unknown) => {
      if (!alive) return;
      setMessage(/invalid flow state|code verifier|pkce/i.test(e instanceof Error ? e.message : '') ? 'Google sign-in could not finish. Please try again.' : e instanceof Error ? e.message : 'Sign-in failed. Please try again.');
      setTimeout(() => {
        if (alive) router.replace('/(auth)/login');
      }, 2500);
    };

    // True when the merged params carry something this screen can act on
    // (a code / token, a provider error, or a recovery link to stand aside for).
    const hasSignal = (m: CallbackParams): boolean =>
      Boolean(m.code || m.tokenHash || m.accessToken || m.error || m.type === 'recovery');

    // Handle one complete set of callback params. Runs exactly once per
    // mount (handledRef): the URL can arrive through the initial read AND
    // a late 'url' event, and the code must be exchanged only once.
    const handleCallback = async (merged: CallbackParams) => {
      if (handledRef.current) return;
      handledRef.current = true;
      try {
        if (merged.error) {
          throw new Error(
            merged.errorDescription && merged.errorDescription.length > 0
              ? merged.errorDescription
              : 'Sign-in failed. Please try again.',
          );
        }

        // Password-recovery links are owned by RecoveryLinkHandler in
        // app/_layout.tsx — it exchanges the code and opens the reset
        // screen. This screen stands aside for them.
        if (merged.type === 'recovery') {
          if (alive) setMessage('Opening password reset...');
          return;
        }

        // LOOP FIX: this code was already exchanged by the warm flow
        // (login/Continue-as). This late callback mount must NOT show
        // "Completing Google sign-in..." and bounce the user back to
        // role selection. If a role was already picked (saved app
        // session), go straight to that role's home; otherwise the
        // warm flow owns routing to Continue-as, so just go there once.
        if (merged.code && wasCodeExchanged(merged.code)) {
          const saved = await getSession().catch(() => null);
          if (!alive) return;
          if (saved?.role === 'farmer') router.replace('/(tabs)/home');
          else if (saved?.role === 'rider') router.replace('/(rider)/home');
          else if (saved?.role === 'customer') router.replace('/(customer)/home');
          else router.replace('/(auth)/continue-as');
          return;
        }

        if (!merged.code && !merged.tokenHash && !merged.accessToken) {
          throw new Error('No authorization code received. Please try again.');
        }

        const pending = await getPendingAuthRole();
        const roles = candidateRoles(pending);

        // Establish the Supabase session from whichever link form arrived.
        let established: EstablishedSession;
        if (merged.tokenHash) {
          const { value, role } = await tryClients(roles, (client) =>
            verifyTokenHash(client, merged.tokenHash as string),
          );
          established = { ...value, role };
        } else if (merged.code) {
          const { value, role } = await tryClients(roles, (client) =>
            exchangeCode(client, merged.code as string, merged.flowId),
          );
          established = { ...value, role };
        } else {
          const { value, role } = await tryClients(roles, (client) =>
            setFragmentSession(
              client,
              merged.accessToken as string,
              merged.refreshToken ?? '',
            ),
          );
          established = { ...value, role };
        }
        const { session, role } = established;
        if (!alive) return;

        // The email is now verified in Supabase (email_confirmed_at is
        // set by the exchange above). Route on the profile row only.
        if (role === 'farmer') {
          if (await hasFarmerProfile(session.access_token)) {
            await saveSession(session.access_token, 'farmer', session.refresh_token ?? undefined);
            await clearPendingAuthRole();
            if (alive) {
              setMessage('Your email is verified. Signing you in...');
              router.replace('/(tabs)/home');
            }
          } else {
            await clearPendingAuthRole();
            if (alive) router.replace('/(auth)/continue-as');
          }
          return;
        }

        // Customer/rider lane (mobile project). An existing profile
        // routes directly to its own home — rider included.
        const profileRole = await customerProfileRole(session.access_token);
        if (profileRole) {
          await saveSession(session.access_token, profileRole, session.refresh_token ?? undefined);
          await clearPendingAuthRole();
          if (alive) {
            setMessage('Your email is verified. Signing you in...');
            router.replace(profileRole === 'rider' ? '/(rider)/home' : '/(customer)/home');
          }
          return;
        }

        // No customer profile row yet. Email signups carry first_name /
        // last_name / phone in user_metadata (set at signup), so the row
        // can be created now through the idempotent link-profile endpoint
        // — it writes verification_status 'pending', never 'approved'.
        // Google users carry full_name instead and no first_name: they
        // must pick a role on the Continue-as screen.
        const meta = (established.user?.user_metadata ?? {}) as Record<string, unknown>;
        const firstName =
          typeof meta.first_name === 'string' ? meta.first_name.trim() : '';
        if (firstName) {
          const lastName =
            typeof meta.last_name === 'string' ? meta.last_name.trim() : '';
          const phone = typeof meta.phone === 'string' ? meta.phone.trim() : '';
          const metaRole = meta.role === 'rider' ? 'rider' : 'customer';
          const linked = await linkCustomerGoogleProfile(
            firstName,
            lastName,
            phone,
            session.access_token,
            metaRole,
          );
          const finalRole = linked.role === 'rider' ? 'rider' : 'customer';
          await saveSession(session.access_token, finalRole, session.refresh_token ?? undefined);
          await clearPendingAuthRole();
          if (alive) {
            setMessage('Your email is verified. Signing you in...');
            router.replace(finalRole === 'rider' ? '/(rider)/home' : '/(customer)/home');
          }
          return;
        }

        await clearPendingAuthRole();
        if (alive) router.replace('/(auth)/continue-as');
      } catch (e) {
        fail(e);
      }
    };

    // Merge router params (local + global) with the raw launch URL (which
    // also carries the #fragment for implicit-flow links). Router params win.
    const collectMerged = async (): Promise<CallbackParams> => {
      const merged: CallbackParams = {
        code: firstParam(params.code) ?? firstParam(globalParams.code),
        flowId: firstParam(params.sb_flow_id) ?? firstParam(globalParams.sb_flow_id),
        tokenHash: firstParam(params.token_hash) ?? firstParam(globalParams.token_hash),
        type: firstParam(params.type) ?? firstParam(globalParams.type),
        error: firstParam(params.error) ?? firstParam(globalParams.error),
        errorDescription:
          firstParam(params.error_description) ?? firstParam(globalParams.error_description),
      };
      try {
        const initialUrl = await Linking.getInitialURL();
        if (initialUrl) {
          const fromUrl = parseCallbackUrl(initialUrl);
          return {
            code: merged.code ?? fromUrl.code,
            flowId: merged.flowId ?? fromUrl.flowId,
            tokenHash: merged.tokenHash ?? fromUrl.tokenHash,
            type: merged.type ?? fromUrl.type,
            error: merged.error ?? fromUrl.error,
            errorDescription: merged.errorDescription ?? fromUrl.errorDescription,
            accessToken: fromUrl.accessToken,
            refreshToken: fromUrl.refreshToken,
          };
        }
      } catch {
        // No launch URL available — router params alone are enough.
      }
      return merged;
    };

    // Wait for a late deep link before giving up: only fail with
    // "No authorization code received" once this wait expires with nothing.
    const waitTimer = setTimeout(() => {
      if (!handledRef.current) {
        void handleCallback({});
      }
    }, 10000);

    // A deep link can arrive AFTER this screen mounts (Android cold start:
    // Expo Router hydrates the route params asynchronously and the
    // redirect can land while the first read is still empty). Listen for
    // it instead of failing on the first empty read.
    const subscription = Linking.addEventListener('url', ({ url }) => {
      if (handledRef.current) return;
      const fromUrl = parseCallbackUrl(url);
      const merged: CallbackParams = {
        code: firstParam(params.code) ?? firstParam(globalParams.code) ?? fromUrl.code,
        flowId:
          firstParam(params.sb_flow_id) ??
          firstParam(globalParams.sb_flow_id) ??
          fromUrl.flowId,
        tokenHash:
          firstParam(params.token_hash) ??
          firstParam(globalParams.token_hash) ??
          fromUrl.tokenHash,
        type: firstParam(params.type) ?? firstParam(globalParams.type) ?? fromUrl.type,
        error: firstParam(params.error) ?? firstParam(globalParams.error) ?? fromUrl.error,
        errorDescription:
          firstParam(params.error_description) ??
          firstParam(globalParams.error_description) ??
          fromUrl.errorDescription,
        accessToken: fromUrl.accessToken,
        refreshToken: fromUrl.refreshToken,
      };
      if (hasSignal(merged)) {
        clearTimeout(waitTimer);
        void handleCallback(merged);
      }
    });

    void (async () => {
      const merged = await collectMerged();
      if (hasSignal(merged)) {
        clearTimeout(waitTimer);
        await handleCallback(merged);
      }
      // Otherwise the 'url' listener (or the wait timer) finishes the job.
    })();

    return () => {
      alive = false;
      clearTimeout(waitTimer);
      subscription.remove();
    };
  }, []);

  return (
    <Screen hideBack title={t(STR.title)} subtitle={t(STR.subtitle)}>
      <View style={S.center}>
        <ActivityIndicator size="large" color={c.success} />
        <Text style={S.message}>{message}</Text>
      </View>
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
  message: { fontSize: 15, color: c.textMuted, marginTop: 16, textAlign: 'center' },
});
