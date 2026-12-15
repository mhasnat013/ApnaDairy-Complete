import type { Session, SupabaseClient, User } from '@supabase/supabase-js';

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
    throw new Error(errorDescription || 'Google sign-in failed. Please try again.');
  }
  return {
    code: params.get('code') ?? fragParams.get('code'),
    flowId: params.get('sb_flow_id') ?? fragParams.get('sb_flow_id'),
  };
}
