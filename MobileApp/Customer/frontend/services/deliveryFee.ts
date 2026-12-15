// Delivery fee — haversine distance from the shop to the customer's home.
//
// Fee rule (2026-12-13): Rs 100 base + Rs 10/km, nearest Rs 10 —
// fee = max(Rs 100, round10(100 + distance_km x 10)). Pickup is Rs 0
// (handled by the caller, not here).
//
// Honesty rule: if EITHER coordinate is missing, the fee is UNAVAILABLE —
// this module never invents a distance or a fee. Today that is the normal
// case: the shop side has no coordinates at all (ManagerOut carries only
// a text address, area_managers.address), and customer addresses carry
// optional latitude/longitude that the Addresses screen never sets, so
// they are null in practice. When the backend exposes shop coordinates,
// pass them in and the fee becomes real — no change needed here.

export interface Coordinates {
  latitude: number;
  longitude: number;
}

/** Fee result: `available: false` means "cannot be calculated", never 0. */
export type DeliveryFeeResult =
  | { available: true; distanceKm: number; fee: number }
  | { available: false; distanceKm: null; fee: null };

export const DELIVERY_FEE_BASE = 100;
export const DELIVERY_FEE_PER_KM = 10;
export const DELIVERY_FEE_MINIMUM = 100;

const EARTH_RADIUS_KM = 6371;

function isValidCoordinate(c: Coordinates | null | undefined): c is Coordinates {
  if (!c) return false;
  const { latitude, longitude } = c;
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

/** Great-circle distance between two coordinates, in kilometres. */
export function haversineKm(from: Coordinates, to: Coordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(to.latitude - from.latitude);
  const dLng = toRad(to.longitude - from.longitude);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(from.latitude)) *
      Math.cos(toRad(to.latitude)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

/**
 * Delivery fee from shop coordinates to the customer's home coordinates.
 * Distance is rounded to 1 decimal place; the fee is whole rupees.
 * Returns `{ available: false }` when either coordinate is missing or
 * invalid — the caller must show "not available", never a guessed fee.
 */
export function calculateDeliveryFee(
  shop: Coordinates | null | undefined,
  home: Coordinates | null | undefined,
): DeliveryFeeResult {
  if (!isValidCoordinate(shop) || !isValidCoordinate(home)) {
    return { available: false, distanceKm: null, fee: null };
  }
  const distanceKm = Math.round(haversineKm(shop, home) * 10) / 10;
  const fee = Math.max(
    DELIVERY_FEE_MINIMUM,
    Math.round((DELIVERY_FEE_BASE + distanceKm * DELIVERY_FEE_PER_KM) / 10) * 10,
  );
  return { available: true, distanceKm, fee };
}

/** Pull coordinates out of a customer address row (null when unset). */
export function coordinatesFromAddress(address: {
  latitude?: number | null;
  longitude?: number | null;
} | null | undefined): Coordinates | null {
  if (
    address == null ||
    typeof address.latitude !== 'number' ||
    typeof address.longitude !== 'number'
  ) {
    return null;
  }
  return { latitude: address.latitude, longitude: address.longitude };
}
