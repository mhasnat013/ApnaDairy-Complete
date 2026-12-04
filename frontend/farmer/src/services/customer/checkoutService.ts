// Checkout service — turns the cart into one order per area manager.
// Prices are calculated server-side; the client never sends a total.
// Pass an idempotency key to make retries safe (same key = same order).
import { b2cPost } from '../../api/b2cClient';
import type { CheckoutResult, PaymentMethod } from '../../types/customerModels';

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
  if (!res || !Array.isArray(res.orders)) {
    throw new Error('The order could not be placed. Please try again.');
  }
  return res;
}
