// Customer device location — one permission flow for checkout (fee
// quote), Addresses (saved pin) and the Rider tab map.
//
// Native rules this fixes:
// - Check the current permission first; only prompt when the OS will
//   still show a prompt (canAskAgain). A permanent denial returns
//   'blocked' so the screen can offer Settings instead of a button
//   that silently does nothing.
// - Check device location services (GPS toggle) before asking for a
//   fix; with services off, getCurrentPositionAsync can hang.
// - Race the fix against a timeout and fall back to a recent
//   last-known position (<= 5 min) rather than spinning forever.
// Coordinates are never invented: every failure is a typed reason the
// caller renders honestly (fee/map unavailable, manager confirms).
import { Linking, Platform } from 'react-native';
import * as Location from 'expo-location';
import type { Coordinates } from '@customer/services/deliveryFee';

export type CustomerLocationResult =
  | { ok: true; coords: Coordinates }
  | { ok: false; reason: 'denied' | 'blocked' | 'services_off' | 'unavailable' };

const FIX_TIMEOUT_MS = 15_000;
const LAST_KNOWN_MAX_AGE_MS = 5 * 60_000;

function valid(latitude: number, longitude: number): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

/**
 * Current customer coordinates. With `requestPermission: false` this
 * never prompts (Rider tab map: use the pin only if already granted);
 * the screen offers an explicit button that calls with prompting on.
 */
export async function getCustomerCoordinates(
  options: { requestPermission?: boolean } = {},
): Promise<CustomerLocationResult> {
  const requestPermission = options.requestPermission ?? true;
  try {
    if (Platform.OS !== 'web') {
      const servicesOn = await Location.hasServicesEnabledAsync().catch(() => true);
      if (!servicesOn) return { ok: false, reason: 'services_off' };
    }

    let permission = await Location.getForegroundPermissionsAsync();
    if (permission.status !== 'granted') {
      if (!requestPermission) return { ok: false, reason: 'denied' };
      if (!permission.canAskAgain) return { ok: false, reason: 'blocked' };
      permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        return { ok: false, reason: permission.canAskAgain ? 'denied' : 'blocked' };
      }
    }

    const fix = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), FIX_TIMEOUT_MS)),
    ]).catch(() => null);
    if (fix && valid(fix.coords.latitude, fix.coords.longitude)) {
      return { ok: true, coords: { latitude: fix.coords.latitude, longitude: fix.coords.longitude } };
    }

    // Timed out / no fix: a recent last-known position is still a real
    // pin for a fee quote or map centre; an old one is not used.
    const last = await Location.getLastKnownPositionAsync().catch(() => null);
    if (
      last &&
      Date.now() - last.timestamp <= LAST_KNOWN_MAX_AGE_MS &&
      valid(last.coords.latitude, last.coords.longitude)
    ) {
      return { ok: true, coords: { latitude: last.coords.latitude, longitude: last.coords.longitude } };
    }
    return { ok: false, reason: 'unavailable' };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/** Open the OS app settings (permanent denial / GPS off recovery). */
export function openLocationSettings(): void {
  void Linking.openSettings().catch(() => undefined);
}
