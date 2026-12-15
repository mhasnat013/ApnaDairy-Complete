// Checkout service — turns the cart into one order per area manager.
// Prices are calculated server-side; the client never sends a total.
// Pass an idempotency key to make retries safe (same key = same order).
import { b2cPost } from '@shared/api/b2cClient';
import type { CheckoutResult, PaymentMethod } from '@customer/types/customerModels';

export interface CheckoutInput {
  address_id: string;
  payment_method: PaymentMethod;
  note?: string;
  // v4: pickup vs delivery. The backend stores these as typed columns on
  // the order (SQL 13) and returns them on OrderOut; the note still
  // carries a human-readable copy. Null distance/fee = could not be
  // calculated (shop coordinates missing) — never guessed.
  fulfilment_type?: 'pickup' | 'delivery';
  distance_km?: number | null;
  delivery_fee?: number | null;
  // Rider v2: customer coordinates for delivery. The SERVER computes
  // distance/fee from these (delivery-quote contract) — the client does
  // not price the delivery. Null/absent = no coordinates known.
  latitude?: number | null;
  longitude?: number | null;
  // Scheduled delivery, structured so manager web + rider show the
  // exact chosen date/time (the note keeps a human-readable copy).
  delivery_timing?: 'now' | 'fast' | 'schedule';
  scheduled_date?: string | null;
  scheduled_time_slot?: string | null;
  // Direct (Order Now) mode: order these items instead of the cart.
  // Absent means cart mode. Prices stay server-side.
  items?: Array<{ product_id: string; quantity: number }>;
}

/** Place the order. Returns one Order per area manager — from the cart,
or from `input.items` in direct (Order Now) mode. */
export async function checkout(
  input: CheckoutInput,
  idempotencyKey?: string,
): Promise<CheckoutResult> {
  if (!input.address_id) throw new Error('Please select a delivery address.');
  const headers: Record<string, string> = {};
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  const res = await b2cPost<CheckoutResult>('/api/v1/checkout/', input, headers);
  // FIX: a success response without an orders array must reject with a
  // readable error instead of navigating to the success screen with zero
  // orders (wrong data). The idempotency key is only rotated on success by
  // the caller, so a retry after this error is safe.
  if (!res || !Array.isArray(res.orders) || res.orders.length === 0) {
    throw new Error('The order could not be placed. Please try again.');
  }
  return res;
}

// ---------------------------------------------------------------------------
// Delivery quote (rider v2 contract, 2026-12-13):
//   POST /api/v1/checkout/delivery-quote {manager_id, latitude, longitude}
//     -> {distance_km, delivery_fee, basis: 'road'|'estimated'|'unavailable'}
// ('road' = Google road distance; 'google' accepted as a legacy alias.
// Mapping 'road' to unavailable hid every real quoted fee.)
// 'unavailable' (or a 404/503 while the backend is not deployed yet)
// means the fee cannot be quoted here — callers show the honest
// "manager will confirm the fee" state, never a guessed fee.
// ---------------------------------------------------------------------------
export interface DeliveryQuote {
  distance_km: number | null;
  delivery_fee: number | null;
  basis: 'road' | 'estimated' | 'unavailable';
}

export async function getDeliveryQuote(
  managerId: string,
  latitude: number,
  longitude: number,
): Promise<DeliveryQuote> {
  const res = await b2cPost<DeliveryQuote>('/api/v1/checkout/delivery-quote', {
    manager_id: managerId,
    latitude,
    longitude,
  });
  const rawBasis = res?.basis as string | undefined;
  const basis =
    rawBasis === 'road' || rawBasis === 'google'
      ? 'road'
      : rawBasis === 'estimated'
        ? 'estimated'
        : 'unavailable';
  return {
    distance_km:
      basis !== 'unavailable' && typeof res?.distance_km === 'number' ? res.distance_km : null,
    delivery_fee:
      basis !== 'unavailable' && typeof res?.delivery_fee === 'number' ? res.delivery_fee : null,
    basis,
  };
}
