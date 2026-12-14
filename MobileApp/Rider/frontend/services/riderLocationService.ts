// Rider live location — automatic GPS sending while a ride is active.
// The rider's phone is the GPS source: while a ride is active this module
// watches the device position and POSTs each fresh fix to the existing
// POST /rider-portal/rides/{ride_id}/location endpoint (via
// postRideLocation in riderService.ts), which the customer sees on their
// tracking screen. Polling on the customer side (5s) picks it up; no
// Supabase Realtime subscription is used (see LEDGER-frontend.md).
//
// Honesty rules (same as the rest of the app — no fake data):
// - A fix is only sent when it is fresh (timestamp within 60s of now) and
//   its accuracy is better than 100m. Stale/cached fixes are dropped,
//   never sent as live.
// - Coordinates are never invented. If permission is denied, GPS is off,
//   or no provider answers, the caller gets `unavailable` with a short
//   reason string and nothing is sent.
// - Sends are throttled to at most one POST per 5s even if the OS
//   delivers fixes faster.
// - On web, expo-location uses the browser geolocation API; if it throws
//   or is unavailable, we fall back to navigator.geolocation.watchPosition
//   with maximumAge 0 (no cached fix) and the same throttle.
import * as Location from 'expo-location';
import { postRideLocation } from '@rider/services/riderService';

/** Callbacks the navigation screen uses to render the live status line. */
export interface LiveLocationCallbacks {
  /** A fresh fix was sent. `at` is when it was shared. */
  onSharing?: (at: Date) => void;
  /** Each fresh, accurate fix (rider v2: Current screen draws the
   *  rider's own marker from the same GPS that is POSTed). */
  onLocation?: (latitude: number, longitude: number) => void;
  /** Sharing is not possible. `reason` is a short honest explanation. */
  onUnavailable?: (reason: string) => void;
}

export type LiveLocationState = 'idle' | 'starting' | 'sharing' | 'unavailable';

const MIN_ACCURACY_M = 100;
const MAX_FIX_AGE_MS = 60_000;
const SEND_INTERVAL_MS = 5_000;

let subscription: Location.LocationSubscription | null = null;
let webWatchId: number | null = null;
let currentRideId: string | null = null;
let lastSentAt = 0;
let stopped = true;

function isFresh(timestamp: number): boolean {
  return Date.now() - timestamp <= MAX_FIX_AGE_MS;
}

function isAccurate(accuracy: number | null | undefined): boolean {
  return typeof accuracy === 'number' && accuracy > 0 && accuracy < MIN_ACCURACY_M;
}

/** Send one fix if it is fresh, accurate, and the 5s throttle allows it. */
async function maybeSend(
  rideId: string,
  latitude: number,
  longitude: number,
  accuracy: number | null | undefined,
  timestamp: number,
  callbacks: LiveLocationCallbacks,
): Promise<void> {
  if (!isFresh(timestamp) || !isAccurate(accuracy)) return;
  callbacks.onLocation?.(latitude, longitude);
  const now = Date.now();
  if (now - lastSentAt < SEND_INTERVAL_MS) return;
  lastSentAt = now;
  try {
    await postRideLocation(rideId, latitude, longitude);
    callbacks.onSharing?.(new Date(now));
  } catch {
    // A failed POST is a transport error, not a location error: keep the
    // watcher running and let the next fix retry. Do not report the ride
    // as "unavailable" for a network hiccup.
  }
}

function stopWatchers(): void {
  if (subscription) {
    // FIX 2026-12-09 (rider UI verify): on web, expo-location's
    // subscription.remove() throws
    // "LocationEventEmitter.removeSubscription is not a function" — an
    // uncaught throw in the focus-effect cleanup unmounts the whole
    // screen (blank green page) when the ride status changes. Swallow
    // it: the watcher is dropped either way.
    try {
      subscription.remove();
    } catch {
      // Already stopped / web provider without remove — nothing to do.
    }
    subscription = null;
  }
  if (webWatchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
    navigator.geolocation.clearWatch(webWatchId);
    webWatchId = null;
  }
}

/**
 * Start sending live GPS fixes for `rideId`. Requests foreground location
 * permission first; if it is not granted, reports `unavailable` and sends
 * nothing. Safe to call again for another ride (the old watcher is
 * stopped first) or for the same ride (no-op while already sharing).
 */
export async function startLiveLocation(
  rideId: string,
  callbacks: LiveLocationCallbacks = {},
): Promise<void> {
  if (!stopped && currentRideId === rideId && (subscription || webWatchId !== null)) return;
  stopLiveLocation();
  stopped = false;
  currentRideId = rideId;
  lastSentAt = 0;

  // Primary path: expo-location (native GPS, browser geolocation on web).
  try {
    // Native: GPS toggle off or a permanent denial must surface as an
    // honest reason, not a watcher that never delivers a fix.
    const servicesOn = await Location.hasServicesEnabledAsync().catch(() => true);
    if (!servicesOn) {
      callbacks.onUnavailable?.('Location is off — turn on device location (GPS)');
      stopLiveLocation();
      return;
    }
    let permission = await Location.getForegroundPermissionsAsync();
    if (permission.status !== 'granted' && permission.canAskAgain) {
      permission = await Location.requestForegroundPermissionsAsync();
    }
    if (permission.status !== 'granted') {
      callbacks.onUnavailable?.(
        permission.canAskAgain
          ? 'Location permission denied'
          : 'Location permission blocked — allow it in Settings',
      );
      stopLiveLocation();
      return;
    }
    const sub = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.High,
        timeInterval: SEND_INTERVAL_MS,
        distanceInterval: 10,
      },
      (loc) => {
        if (stopped || currentRideId !== rideId) return;
        void maybeSend(
          rideId,
          loc.coords.latitude,
          loc.coords.longitude,
          loc.coords.accuracy,
          loc.timestamp,
          callbacks,
        );
      },
    );
    subscription = sub;
    return;
  } catch {
    // expo-location unavailable or threw (e.g. web without a provider):
    // fall through to the browser geolocation fallback below.
    stopWatchers();
  }

  // Fallback: browser geolocation directly. maximumAge 0 means the
  // browser must not hand us a cached fix.
  if (typeof navigator !== 'undefined' && navigator.geolocation) {
    try {
      webWatchId = navigator.geolocation.watchPosition(
        (pos) => {
          if (stopped || currentRideId !== rideId) return;
          void maybeSend(
            rideId,
            pos.coords.latitude,
            pos.coords.longitude,
            pos.coords.accuracy,
            pos.timestamp,
            callbacks,
          );
        },
        (err) => {
          const reason =
            err.code === err.PERMISSION_DENIED
              ? 'Location permission denied'
              : err.code === err.POSITION_UNAVAILABLE
                ? 'Location unavailable — GPS is off or has no signal'
                : 'Location timed out';
          callbacks.onUnavailable?.(reason);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
      );
      return;
    } catch {
      // Fall through to the unavailable report below.
    }
  }

  callbacks.onUnavailable?.('Live location is not available on this device');
  stopLiveLocation();
}

/** Stop sending live location. Safe to call when nothing is running. */
export function stopLiveLocation(): void {
  stopped = true;
  currentRideId = null;
  stopWatchers();
}
