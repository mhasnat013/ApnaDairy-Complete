// Phone push notifications (Expo) for order / ride / delivered /
// fresh-milk promo. The in-app list already exists (Profile →
// Notifications); this registers the device's Expo push token with
// the B2C backend so the same events also ring the phone, shows
// foreground banners, and routes a tap to the right screen.
//
// Needs a real build (not Expo Go on Android) plus, one-time on the
// laptop: `eas init` (writes extra.eas.projectId — without it no
// token can be minted and this module quietly no-ops), Firebase
// google-services.json, and the FCM V1 key uploaded via
// `eas credentials`. See Customer/database/54_push_tokens.sql.
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import type { Router } from 'expo-router';
import { getSession } from '@shared/api/client';
import { b2cPost } from '@shared/api/b2cClient';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

function projectId(): string | null {
  const extra = Constants.expoConfig?.extra as
    | { eas?: { projectId?: string } }
    | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? null;
}

let registeredFor: string | null = null; // "<role>:<token>" already sent

async function registerIfLoggedIn(): Promise<void> {
  if (Platform.OS === 'web') return;
  const session = await getSession().catch(() => null);
  // Farmer accounts live on the web project; order/ride/delivered/
  // promo pushes are customer (+ rider device) events on the B2C API.
  if (!session || (session.role !== 'customer' && session.role !== 'rider')) return;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'ApnaDairy updates',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#1f4d36',
    }).catch(() => {});
  }

  let perm = await Notifications.getPermissionsAsync();
  if (!perm.granted && perm.canAskAgain) {
    perm = await Notifications.requestPermissionsAsync();
  }
  if (!perm.granted) return;

  const id = projectId();
  if (!id) {
    // eas init not run yet — in-app notifications still work.
    console.warn('[push] no EAS projectId yet; run `eas init` to enable phone push.');
    return;
  }
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: id });
  const key = `${session.role}:${token}`;
  if (registeredFor === key) return;
  await b2cPost('/api/v1/notifications/push-token', {
    token,
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
  });
  registeredFor = key;
}

/** Where a tapped push lands, by the backend's notification kind. */
function routeForKind(kind: unknown): string {
  switch (kind) {
    case 'order':
    case 'ride':
    case 'delivery':
      return '/(customer)/orders';
    case 'promo':
      return '/(customer)/home';
    default:
      return '/(customer)/profile/notifications';
  }
}

/** Mount once in the root layout: registers the token after login
 *  (checked on launch, on foreground, and briefly polled so a fresh
 *  login registers without an app restart) and handles push taps. */
export function usePushNotifications(router: Router): void {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const tryRegister = () => {
      registerIfLoggedIn().catch(() => {
        // Offline / backend not migrated yet: retry on next foreground.
      });
    };
    tryRegister();
    const poll = setInterval(() => {
      if (registeredFor) {
        clearInterval(poll);
        return;
      }
      tryRegister();
    }, 20000);
    const appState = AppState.addEventListener('change', (s) => {
      if (s === 'active') tryRegister();
    });
    const tap = Notifications.addNotificationResponseReceivedListener((response) => {
      const kind = response.notification.request.content.data?.kind;
      router.push(routeForKind(kind) as never);
    });
    return () => {
      clearInterval(poll);
      appState.remove();
      tap.remove();
    };
  }, [router]);
}
