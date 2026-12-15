// Rider live location — automatic GPS sending while a ride is active.
// The rider's phone is the GPS source: while a ride is active this module
// watches the device position and POSTs a fresh fix every 5s to
// POST /rider-portal/rides/{ride_id}/location (via postRideLocation in
// riderService.ts). The customer tracking screens and the manager (staff
// live-ride payload) poll that same store every 5s, so the rider marker,
// the rider -> customer route line and the rider distance stay live.
//
// Foreground + background (Expo):
// - Foreground: watchPositionAsync (5s / 0m) + a 5s heartbeat that forces
//   a fresh fix when the OS delivers none (stationary / slow rider), an
//   immediate fix on start, and an immediate fix when the app returns to
//   the foreground. Sharing is NOT tied to the Current screen staying
//   focused: leaving for chat/maps/home keeps it running.
// - Background (native dev/EAS build): expo-task-manager task +
//   startLocationUpdatesAsync with an Android foreground-service
//   notification, so fixes keep flowing with the app backgrounded or the
//   screen off. Needs "Allow all the time" background permission; if the
//   rider declines it, foreground sharing still works and nothing breaks.
//   The task is defined at module top level and this module is imported
//   by the root layout, so an OS headless relaunch can deliver fixes;
//   the active ride id is persisted in SecureStore for that case.
// - stopLiveLocation() (screen blur / delivered / cancelled) stops only
//   the foreground watcher and sends one final fix: if the ride has ended
//   the backend rejects it (422/404) and background sharing is torn down
//   too. If the ride is still active (rider just left the screen) the
//   background task keeps sharing. endLiveLocation() stops everything.
//
// Honesty rules (same as the rest of the app — no fake data):
// - A fix is only sent when fresh (timestamp within 60s) and accurate
//   (<100m). Stale/cached fixes are dropped, never sent as live.
// - Coordinates are never invented. Permission denied / GPS off reports
//   `unavailable` with a short reason and sends nothing.
// - Sends are throttled to at most one POST per 5s; a failed POST resets
//   the throttle so the next fix retries immediately.
// - Web: expo-location uses browser geolocation, falling back to
//   navigator.geolocation.watchPosition (maximumAge 0). No background
//   task on web (browsers do not allow it).
import * as Location from 'expo-location';
import { AppState, Platform, type AppStateStatus } from 'react-native';
import { postRideLocation } from '@rider/services/riderService';

/** Callbacks the navigation screen uses to render the live status line. */
export interface LiveLocationCallbacks {
  /** A fresh fix was sent. `at` is when it was shared. */
  onSharing?: (at: Date) => void;
  /** Each fresh, accurate fix (Current screen draws the rider's own
   *  marker from the same GPS that is POSTed). */
  onLocation?: (latitude: number, longitude: number) => void;
  /** Sharing is not possible. `reason` is a short honest explanation. */
  onUnavailable?: (reason: string) => void;
}

export type LiveLocationState = 'idle' | 'starting' | 'sharing' | 'unavailable';

const MIN_ACCURACY_M = 100;
const MAX_FIX_AGE_MS = 60_000;
const SEND_INTERVAL_MS = 5_000;
const BACKGROUND_TASK = 'apnadairy-rider-live-location';
const RIDE_ID_KEY = 'apnadairy.liveRideId';

let subscription: Location.LocationSubscription | null = null;
let webWatchId: number | null = null;
let heartbeat: ReturnType<typeof setInterval> | null = null;
let appStateSub: { remove: () => void } | null = null;
let currentRideId: string | null = null;
let callbacks: LiveLocationCallbacks = {};
let lastSentAt = 0;
let lastFixAt = 0;
let lastFix: { latitude: number; longitude: number; accuracy: number } | null = null;
let foregroundStopped = true;
let backgroundStarted = false;
let forcingFix = false;

function isFresh(timestamp: number): boolean {
  return Date.now() - timestamp <= MAX_FIX_AGE_MS;
}

function isAccurate(accuracy: number | null | undefined): boolean {
  return typeof accuracy === 'number' && accuracy > 0 && accuracy < MIN_ACCURACY_M;
}

/** SecureStore is native-only here; lazy require so web never loads it. */
function secureStore(): any | null {
  if (Platform.OS === 'web') return null;
  try {
    return require('expo-secure-store');
  } catch {
    return null;
  }
}

async function persistRideId(rideId: string | null): Promise<void> {
  const store = secureStore();
  if (!store) return;
  try {
    if (rideId) await store.setItemAsync(RIDE_ID_KEY, rideId);
    else await store.deleteItemAsync(RIDE_ID_KEY);
  } catch {
    // Persistence only matters for headless relaunch; never block sharing.
  }
}

async function persistedRideId(): Promise<string | null> {
  const store = secureStore();
  if (!store) return null;
  try {
    return await store.getItemAsync(RIDE_ID_KEY);
  } catch {
    return null;
  }
}

/** Send one fix if fresh, accurate, and the 5s throttle allows it. */
async function maybeSend(
  rideId: string,
  latitude: number,
  longitude: number,
  accuracy: number | null | undefined,
  timestamp: number,
): Promise<void> {
  if (!isFresh(timestamp) || !isAccurate(accuracy)) return;
  lastFix = { latitude, longitude, accuracy };
  lastFixAt = timestamp;
  if (rideId === currentRideId) callbacks.onLocation?.(latitude, longitude);
  const now = Date.now();
  if (now - lastSentAt < SEND_INTERVAL_MS) return;
  lastSentAt = now;
  try {
    await postRideLocation(rideId, latitude, longitude);
    if (rideId === currentRideId) callbacks.onSharing?.(new Date(now));
  } catch (e) {
    // Ride delivered/cancelled: backend rejects location posts for a
    // non-active ride — that is the signal to stop sharing everywhere,
    // foreground and background, so no location outlives the ride.
    const message = e instanceof Error ? e.message : '';
    if (/failed: (404|422)\b/.test(message)) {
      void endLiveLocation();
      return;
    }
    // Transport error: keep watching, next fix retries immediately.
    lastSentAt = 0;
  }
}

/** Force one fresh fix now (start, app-foreground, heartbeat gap). */
async function forceFreshFix(rideId: string): Promise<void> {
  if (forcingFix || Platform.OS === 'web') return;
  forcingFix = true;
  try {
    const loc = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });
    await maybeSend(
      rideId,
      loc.coords.latitude,
      loc.coords.longitude,
      loc.coords.accuracy,
      loc.timestamp,
    );
  } catch {
    // Watcher/heartbeat will deliver the next fix; nothing to report.
  } finally {
    forcingFix = false;
  }
}

// Background task: defined at top level so the OS can wake the app for
// it. Native only; on web expo-task-manager has no background delivery.
if (Platform.OS !== 'web') {
  try {
    const TaskManager = require('expo-task-manager');
    if (!TaskManager.isTaskDefined(BACKGROUND_TASK)) {
      TaskManager.defineTask(BACKGROUND_TASK, async ({ data, error }: any) => {
        if (error) return;
        const locations: Location.LocationObject[] = data?.locations ?? [];
        const latest = locations[locations.length - 1];
        if (!latest) return;
        const rideId = currentRideId ?? (await persistedRideId());
        if (!rideId) {
          await Location.stopLocationUpdatesAsync(BACKGROUND_TASK).catch(() => {});
          backgroundStarted = false;
          return;
        }
        await maybeSend(
          rideId,
          latest.coords.latitude,
          latest.coords.longitude,
          latest.coords.accuracy,
          latest.timestamp,
        );
      });
    }
  } catch {
    // Task manager unavailable (e.g. Expo Go): foreground sharing only.
  }
}

/** Start the background task if permission allows. Never blocks or
 *  breaks foreground sharing — a declined "Allow all the time" simply
 *  means sharing pauses while the app is backgrounded. */
async function startBackground(rideId: string): Promise<void> {
  if (Platform.OS === 'web' || backgroundStarted) return;
  try {
    let permission = await Location.getBackgroundPermissionsAsync();
    if (permission.status !== 'granted' && permission.canAskAgain) {
      permission = await Location.requestBackgroundPermissionsAsync();
    }
    if (permission.status !== 'granted') return;
    const already = await Location.hasStartedLocationUpdatesAsync(BACKGROUND_TASK)
      .catch(() => false);
    if (!already) {
      await Location.startLocationUpdatesAsync(BACKGROUND_TASK, {
        accuracy: Location.Accuracy.High,
        timeInterval: SEND_INTERVAL_MS,
        distanceInterval: 0,
        // Android ignores time/distanceInterval for background updates;
        // the deferred pair is what actually paces delivery there.
        deferredUpdatesInterval: SEND_INTERVAL_MS,
        deferredUpdatesDistance: 0,
        pausesUpdatesAutomatically: false,
        showsBackgroundLocationIndicator: true,
        activityType: Location.ActivityType.AutomotiveNavigation,
        foregroundService: {
          notificationTitle: 'ApnaDairy delivery in progress',
          notificationBody: 'Sharing your live location with the customer.',
          notificationColor: '#1f4d36',
          killServiceOnDestroy: false,
        },
      });
    }
    backgroundStarted = true;
    void rideId;
  } catch {
    // Background unavailable on this build/device: foreground continues.
  }
}

function stopForegroundWatchers(): void {
  if (subscription) {
    // On web, expo-location's subscription.remove() can throw; swallow
    // it so a focus-effect cleanup never unmounts the screen.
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
  if (heartbeat) {
    clearInterval(heartbeat);
    heartbeat = null;
  }
  if (appStateSub) {
    try {
      appStateSub.remove();
    } catch {
      // Already removed.
    }
    appStateSub = null;
  }
}

/**
 * Start sending live GPS fixes for `rideId` every 5s, foreground and
 * (native, permission allowing) background. Safe to call again for the
 * same ride (refreshes callbacks) or another ride (switches over).
 */
export async function startLiveLocation(
  rideId: string,
  nextCallbacks: LiveLocationCallbacks = {},
): Promise<void> {
  callbacks = nextCallbacks;
  if (!foregroundStopped && currentRideId === rideId && (subscription || webWatchId !== null)) {
    return;
  }
  stopForegroundWatchers();
  foregroundStopped = false;
  currentRideId = rideId;
  lastSentAt = 0;
  void persistRideId(rideId);

  try {
    const servicesOn = await Location.hasServicesEnabledAsync().catch(() => true);
    if (!servicesOn) {
      callbacks.onUnavailable?.('Location is off — turn on device location (GPS)');
      foregroundStopped = true;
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
      foregroundStopped = true;
      return;
    }
    const sub = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.High,
        timeInterval: SEND_INTERVAL_MS,
        // 0m: a slow/stopped rider still reports every 5s; the POST
        // throttle above caps network sends at one per 5s.
        distanceInterval: 0,
      },
      (loc) => {
        if (foregroundStopped || currentRideId !== rideId) return;
        void maybeSend(
          rideId,
          loc.coords.latitude,
          loc.coords.longitude,
          loc.coords.accuracy,
          loc.timestamp,
        );
      },
    );
    subscription = sub;
    // Marker appears immediately instead of after the first watch tick,
    // and background sharing starts alongside the foreground watcher.
    void forceFreshFix(rideId);
    void startBackground(rideId);
    // Heartbeat: if the OS delivers no fix for a full interval (rider
    // stationary, GPS reacquiring), force a fresh one so the customer
    // marker/distance and the manager view never go stale mid-ride.
    heartbeat = setInterval(() => {
      if (foregroundStopped || currentRideId !== rideId) return;
      if (Date.now() - lastFixAt >= SEND_INTERVAL_MS) void forceFreshFix(rideId);
    }, SEND_INTERVAL_MS);
    // Returning from Maps/chat/background: share a fix at once.
    appStateSub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active' && !foregroundStopped && currentRideId === rideId) {
        lastSentAt = 0;
        void forceFreshFix(rideId);
      }
    });
    return;
  } catch {
    stopForegroundWatchers();
  }

  // Fallback: browser geolocation directly. maximumAge 0 means the
  // browser must not hand us a cached fix.
  if (typeof navigator !== 'undefined' && navigator.geolocation) {
    try {
      webWatchId = navigator.geolocation.watchPosition(
        (pos) => {
          if (foregroundStopped || currentRideId !== rideId) return;
          void maybeSend(
            rideId,
            pos.coords.latitude,
            pos.coords.longitude,
            pos.coords.accuracy,
            pos.timestamp,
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
  foregroundStopped = true;
}

/**
 * Screen-level stop (blur, delivered, cancelled): stops the foreground
 * watcher and sends one final fix. Still-active ride -> background task
 * keeps sharing; ended ride -> backend rejects the final fix and
 * endLiveLocation() tears background sharing down too.
 */
export function stopLiveLocation(): void {
  const rideId = currentRideId;
  foregroundStopped = true;
  stopForegroundWatchers();
  if (rideId && lastFix && Date.now() - lastFixAt <= MAX_FIX_AGE_MS) {
    lastSentAt = 0;
    void maybeSend(rideId, lastFix.latitude, lastFix.longitude, lastFix.accuracy, lastFixAt);
  }
}

/** Stop sharing everywhere: foreground, background task, persisted id. */
export async function endLiveLocation(): Promise<void> {
  foregroundStopped = true;
  currentRideId = null;
  lastFix = null;
  stopForegroundWatchers();
  void persistRideId(null);
  if (Platform.OS !== 'web' && backgroundStarted) {
    backgroundStarted = false;
    await Location.stopLocationUpdatesAsync(BACKGROUND_TASK).catch(() => {});
  }
}
