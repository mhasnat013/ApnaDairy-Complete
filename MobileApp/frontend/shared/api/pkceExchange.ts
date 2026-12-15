import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
// One PKCE code, one exchange: warm flow (openAuthSessionAsync) and the
// deep-link callback route can both see the same code; exchanging twice
// yields GoTrue "invalid flow state". Share the in-flight/result promise,
// and if a session already exists (the other path won), use it.
const inflight = new Map<string, Promise<{ session: Session; user: User | null }>>();
export function exchangeCodeOnce(client: SupabaseClient, code: string) {
  const existing = inflight.get(code);
  if (existing) return existing;
  const p = (async () => {
    const { data, error } = await client.auth.exchangeCodeForSession(code);
    if (!error && data.session) return { session: data.session, user: data.session.user ?? null };
    const { data: sess } = await client.auth.getSession();
    if (sess.session) return { session: sess.session, user: sess.session.user ?? null };
    throw new Error('Google sign-in could not finish. Please tap Continue with Google again.');
  })();
  inflight.set(code, p);
  p.catch(() => inflight.delete(code));
  return p;
}
