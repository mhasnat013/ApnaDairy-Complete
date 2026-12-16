import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import * as WebBrowser from 'expo-web-browser';

// One PKCE code, one exchange — per Supabase client.
//
// Why "invalid flow state" kept happening: current supabase-js stores the
// code_verifier in a slot keyed by a flow id and appends `sb_flow_id` to
// the redirect URL. Exchanging with only the code reads the LEGACY
// verifier key, which mirrors the most recently STARTED flow. As soon as
// a second flow starts (double tap, customer lane then farmer lane from
// Continue-as, warm flow + deep-link callback), the first code is
// exchanged with the second flow's verifier -> GoTrue rejects it with
// "invalid flow state", and the failed exchange deletes the legacy
// verifier, so a retry of the same code can never succeed either.
// Fix: carry `sb_flow_id` from the redirect URL into
// exchangeCodeForSession(code, { flowId }) so each code uses its own
// verifier slot. A wrong-client attempt then misses its slot and fails
// BEFORE any request is sent, so it cannot burn the single-use code —
// the callback route can safely try the other project next.
//
// The cache is keyed by client AND code: the warm flow
// (openAuthSessionAsync) and the deep-link callback route can both see
// the same code, and exchanging twice burns it. Keying by code alone
// (the old version) also handed one project's result to the other
// project when the callback tried both clients.
// Codes already exchanged successfully in this app run. The deep link
// ALSO mounts the /auth/callback route (Expo Router), often AFTER the
// warm flow already routed to Continue-as — and sometimes after the
// user picked a role and reached home. That late callback mount showed
// "Completing Google sign-in..." again and bounced the user back to
// role selection in a loop. The callback checks this set first: an
// already-exchanged code never re-runs the completing flow.
const exchangedCodes = new Set<string>();

export function wasCodeExchanged(code: string): boolean {
  return exchangedCodes.has(code);
}

const inflight = new WeakMap<
  SupabaseClient,
  Map<string, Promise<{ session: Session; user: User | null }>>
>();

export function exchangeCodeOnce(
  client: SupabaseClient,
  code: string,
  flowId?: string | null,
) {
  let byCode = inflight.get(client);
  if (!byCode) {
    byCode = new Map();
    inflight.set(client, byCode);
  }
  const existing = byCode.get(code);
  if (existing) return existing;
  const p = (async () => {
    const { data, error } = await client.auth.exchangeCodeForSession(
      code,
      flowId ? { flowId } : undefined,
    );
    if (!error && data.session) {
      exchangedCodes.add(code);
      return { session: data.session, user: data.session.user ?? null };
    }
    // No getSession() fallback: a pre-existing session on this client is
    // not proof this code was exchanged (it may belong to another
    // account), and accepting it routed people into the wrong account.
    // The shared promise above already covers the warm/callback race.
    throw new Error(
      'Google sign-in could not finish. Please tap Continue with Google again.',
    );
  })();
  byCode.set(code, p);
  // A failed code is burned (verifier removed by supabase-js); drop it so
  // a fresh Google sign-in is never served the cached failure.
  p.catch(() => byCode.delete(code));
  return p;
}

/** Pull the PKCE `code` and `sb_flow_id` out of an OAuth redirect URL.
 *  Provider errors (?error=...&error_description=..., query or fragment)
 *  throw their readable description instead of a generic "no code". */
export function parseOAuthRedirect(url: string): {
  code: string | null;
  flowId: string | null;
} {
  const query = url.split('?')[1]?.split('#')[0] ?? '';
  const fragment = url.split('#')[1] ?? '';
  const params = new URLSearchParams(query);
  const fragParams = new URLSearchParams(fragment);
  const errorDescription =
    params.get('error_description') ?? fragParams.get('error_description');
  const error = params.get('error') ?? fragParams.get('error');
  if (errorDescription || error) {
    // Never show the provider's raw technical description (flow-state,
    // PKCE, redirect errors) to the user — one simple message only.
    throw new Error('Google sign-in could not finish. Please tap Continue with Google again.');
  }
  return {
    code: params.get('code') ?? fragParams.get('code'),
    flowId: params.get('sb_flow_id') ?? fragParams.get('sb_flow_id'),
  };
}

/** Open the Google auth session and guarantee the return to the app.
 *
 * CRASH/LOOP FIX (2026-12-16, Hasnat on v1.4.6: Google sign-in loops
 * and the APP CLOSES every time): the previous version raced
 * openAuthSessionAsync against a Linking 'url' listener, opened the
 * Custom Tab with { createTask: false } (same Android task as the
 * app) and then called WebBrowser.dismissBrowser() when the deep
 * link won the race. Dismissing a same-task Custom Tab finishes the
 * shared task — the whole app closed on return from Google, then a
 * relaunch replayed splash/index with the pending lane still stored,
 * which read as a loop. Plain openAuthSessionAsync is the designed
 * Android flow: expo-web-browser's auth activity intercepts the
 * apnadairy://auth/callback redirect, closes the tab itself and
 * resolves 'success' with the URL, in its own task. If the tab is
 * dismissed/cancelled instead, the deep link (when it lands) still
 * reaches the /auth/callback route via Expo Router, which finishes
 * the sign-in from the code/session — so no race listener is needed
 * and nothing here can throw uncaught or close the app. */
export async function openGoogleAuthSession(
  url: string,
  redirectTo: string,
): Promise<WebBrowser.WebBrowserAuthSessionResult> {
  try {
    return await WebBrowser.openAuthSessionAsync(url, redirectTo);
  } catch {
    return { type: 'dismiss' };
  }
}
