// REDESIGN v2 (2026-12-04): premium restyle — theme tokens via useTheme(),
// EN/UR strings via useLanguage(). Logic, routes, service calls unchanged.
// ApnaDairy — app entry. Restores the saved session and routes the user to
// the right first screen:
//
// LOGIN FIX 2026-12-04: a logged-out user opening the app must SEE the
// splash/welcome screens FIRST — never be thrown straight to /login.
//   no session, story unseen -> /welcome (ONE TIME, first install only)
//   no session, story seen   -> /(auth)/login (story never replays)
//   session, rider           -> /(rider)/home
//   session, customer        -> /(customer)/home
//   session, farmer, no profile -> /onboarding/personal (onboarding incomplete)
//   session, farmer, not verified -> /verification (SuperAdmin approval pending)
//   session, farmer, verified    -> /(tabs)/home
// Onboarding/verification state comes from the backend via POST /api/v1/auth/me
// (farmer_profile + verification.status). If that call fails while a session
// exists, fall back to /(tabs)/home rather than kicking the user out on a
// network error.
//
// BOOT SPLASH 2026-12-04: every cold start shows the 1-second boot splash
// (milk bottle flies in + loading indicator) before anything else —
// including the first-install story screens. The boot splash stays up for
// at least 1s AND until the session is resolved, whichever is later.
import React, { useCallback, useEffect, useState } from 'react';
import { Redirect } from 'expo-router';
import * as Linking from 'expo-linking';
import {
  clearPendingAuthRole,
  getPendingAuthRole,
  getSession,
  getSupabaseClient,
} from '@shared/api/client';
import { getMe, getWebSupabaseClient } from '@shared/services/authService';
import { BootSplash } from '@shared/components/BootSplash';
import { isWelcomeSeen, markWelcomeSeen } from '@shared/utils/welcomeSeen';

type EntryTarget =
  | '/(auth)/login'
  | '/onboarding/personal'
  | '/verification'
  | '/(tabs)/home'
  | '/(customer)/home'
  | '/(rider)/home'
  | '/welcome'
  | { pathname: '/auth/callback'; params: Record<string, string> };

/** Auth-callback params from a cold-start deep link, or null when the
 *  launch URL is not an OAuth / email-link callback. Android can deliver
 *  apnadairy://auth/callback?code=... to the ROOT route instead of
 *  /auth/callback (activity relaunch after the Custom Tab closes); the
 *  code must still reach the callback screen, never the splash/welcome. */
function callbackParamsFromUrl(url: string | null): Record<string, string> | null {
  if (!url || !url.includes('auth/callback')) return null;
  const params: Record<string, string> = {};
  const query = url.split('?')[1]?.split('#')[0] ?? '';
  const fragment = url.split('#')[1] ?? '';
  for (const part of [query, fragment]) {
    for (const [key, value] of new URLSearchParams(part)) {
      if (value && !(key in params)) params[key] = value;
    }
  }
  const hasSignal = Boolean(
    params.code || params.token_hash || params.access_token || params.error,
  );
  if (!hasSignal || params.type === 'recovery') return null;
  return params;
}

/** True when either Supabase project already holds a Google session
 *  (warm flow exchanged the code, then the app relaunched at root). */
async function hasGoogleSession(): Promise<boolean> {
  for (const getClient of [getSupabaseClient, getWebSupabaseClient]) {
    try {
      const { data } = await getClient().auth.getSession();
      if (data.session) return true;
    } catch {
      // Project not configured / storage unavailable — try the other lane.
    }
  }
  return false;
}

export default function Index() {
  const [target, setTarget] = useState<EntryTarget | null>(null);
  const [bootDone, setBootDone] = useState(false);
  // Stable callback: an inline arrow restarted BootSplash's timer on
  // every re-render, stretching the splash well past its duration.
  const handleBootFinish = useCallback(() => setBootDone(true), []);

  // Single splash timer lives in ApnaDairySplash (onFinish below).

  useEffect(() => {
    let alive = true;
    (async () => {
      // Logged out: splash -> first story -> role's 4 story screens ->
      // login/signup, ONE TIME only (seen flag set on finish/skip).
      // Returning logged-out users go straight to login.
      let next: EntryTarget = '/(auth)/login';
      const sess = await getSession().catch(() => null);
      // GOOGLE SPLASH-LOOP FIX: a returning OAuth deep link that lands
      // on this root route goes straight to the callback screen with
      // its code — never to the boot splash / welcome stories. But a
      // saved app session means the code was already exchanged and
      // routed in a previous run: forwarding the burned code to the
      // callback only errors back to login, so a signed-in user
      // routes by role below and the stale link is ignored.
      const callbackParams = sess
        ? null
        : callbackParamsFromUrl(
            await Linking.getInitialURL().catch(() => null),
          );
      if (callbackParams) {
        await markWelcomeSeen();
        if (alive) {
          setTarget({ pathname: '/auth/callback', params: callbackParams });
        }
        return;
      }
      if (sess) {
        // A signed-in user never sees the story splash again.
        await markWelcomeSeen();
      } else if (await getPendingAuthRole().catch(() => null)) {
        // A Google/email flow was in flight when the app relaunched.
        // With a live Google session the callback screen finishes it
        // (existing profile -> home, new user -> Continue-as role
        // pick); without one the flow died in the browser, so clear
        // the stale flag and land on login. Never welcome/splash.
        await markWelcomeSeen();
        if (await hasGoogleSession()) {
          next = { pathname: '/auth/callback', params: {} };
        } else {
          await clearPendingAuthRole().catch(() => {});
          next = '/(auth)/login';
        }
      } else if (!(await isWelcomeSeen().catch(() => true))) {
        next = '/welcome';
      }
      if (sess) {
        // REDESIGN v4: route by the saved session role. The farmer
        // getMe() below validates against the WEB project, so a
        // customer/rider token (mobile project) can never pass it —
        // without this branch they landed on the farmer tabs on every
        // cold start. Rider sessions go straight to rider home (the
        // rider's own verification state lives in rider-portal, not
        // in the farmer onboarding flow).
        if (sess.role === 'rider') {
          next = '/(rider)/home';
        } else if (sess.role === 'customer') {
          next = '/(customer)/home';
        } else {
          next = '/(tabs)/home';
          try {
            const me = await getMe();
            if (!me.farmer_profile) {
              next = '/onboarding/personal';
            } else if (me.verification?.status !== 'verified') {
              next = '/verification';
            } else {
              next = '/(tabs)/home';
            }
          } catch {
            // Network/backend hiccup with a valid session: stay logged in,
            // let the home tab surface the error itself.
            next = '/(tabs)/home';
          }
        }
      }
      if (alive) setTarget(next);
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Returning from Google/email callback: no boot splash at all.
  if (target && typeof target === 'object') {
    return <Redirect href={target} />;
  }
  // Boot splash until the 1s is up AND the target is known.
  if (!bootDone || !target) {
    return <BootSplash onFinish={handleBootFinish} />;
  }
  return <Redirect href={target} />;
}
