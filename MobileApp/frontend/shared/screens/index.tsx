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
import React, { useEffect, useState } from 'react';
import { Redirect } from 'expo-router';
import { getSession } from '@shared/api/client';
import { getMe } from '@shared/services/authService';
import { BootSplash } from '@shared/components/BootSplash';
import { isWelcomeSeen } from '@shared/utils/welcomeSeen';

type EntryTarget =
  | '/(auth)/login'
  | '/onboarding/personal'
  | '/verification'
  | '/(tabs)/home'
  | '/(customer)/home'
  | '/(rider)/home'
  | '/welcome';

export default function Index() {
  const [target, setTarget] = useState<EntryTarget | null>(null);
  const [bootDone, setBootDone] = useState(false);

  // 1-second boot splash on every cold start.
  useEffect(() => {
    const t = setTimeout(() => setBootDone(true), 1000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      // Logged out: splash -> first story -> role's 4 story screens ->
      // login/signup, ONE TIME only (seen flag set on finish/skip).
      // Returning logged-out users go straight to login.
      let next: EntryTarget = '/(auth)/login';
      const sess = await getSession().catch(() => null);
      if (!sess && !(await isWelcomeSeen().catch(() => true))) {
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

  // Boot splash until the 1s is up AND the target is known.
  if (!bootDone || !target) {
    return <BootSplash />;
  }
  return <Redirect href={target} />;
}
