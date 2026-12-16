// Rider (third role) service — typed wrappers over the B2C rider-portal API.
// Mirrors src/services/customer/*: screens never call fetch directly.
// Backend: POST/GET /api/v1/rider-portal/* (backend/customer/app/api/v1/rider_portal.py).
// The rider_id is derived server-side from the JWT; the client never sends it.
// No fake data: every list normalizes null -> [] and every screen renders an
// empty state until the backend returns real rows.
import { b2cGet, b2cPost, b2cPostForm, b2cPut } from '@shared/api/b2cClient';
import { saveSession } from '@shared/api/client';

/** Rider verification state (SuperAdmin approval gates going online). */
export type RiderVerificationStatus = 'pending' | 'submitted' | 'approved' | 'rejected';

/** Rider profile row (rider_profiles). */
export interface RiderProfile {
  id: string;
  full_name: string | null;
  phone: string | null;
  whatsapp_number: string | null;
  email: string | null;
  bike_model: string | null;
  bike_plate: string | null;
  city: string | null;
  verification_status: RiderVerificationStatus;
  rejection_reason: string | null;
  is_online?: boolean | null;
  photo_url?: string | null;
  avatar_url?: string | null;
  rating?: number | null;
  rating_count?: number | null;
}

/** Backend fare/COD payload (fare auto: Rs 100 + Rs 10/km). */
export interface FareFields {
  order_total?: number | null;
  ride_fare?: number | null;
  // Scheduled delivery chosen by the customer (date + time slot).
  delivery_timing?: string | null;
  scheduled_date?: string | null;
  scheduled_time_slot?: string | null;
  scheduled_label?: string | null;
  is_cod?: boolean | null;
  cash_to_collect?: number | null;
  items_summary?: string | null;
  item_image_url?: string | null;
}

/** Rider + active-ride snapshot for entry routing. */
export interface RiderMe {
  user_id: string;
  email: string | null;
  rider_profile: RiderProfile | null;
  verification_status: RiderVerificationStatus;
  has_active_ride: boolean;
}

/** One uploaded rider document (path is null until uploaded). */
export interface RiderDocument {
  doc_type: RiderDocType;
  path: string | null;
}

export type RiderDocType =
  | 'bike_front'
  | 'bike_back'
  | 'bike_copy_front'
  | 'bike_copy_back'
  | 'cnic_front'
  | 'cnic_back'
  | 'selfie';

export const RIDER_DOC_TYPES: RiderDocType[] = [
  'bike_front',
  'bike_back',
  'bike_copy_front',
  'bike_copy_back',
  'cnic_front',
  'cnic_back',
  'selfie',
];

/** One ride, as the rider sees it. Amounts come from the real order row. */
export interface RiderRide extends FareFields {
  id: string;
  order_id: string | null;
  delivery_id: string | null;
  status: 'accepted' | 'picked_up' | 'on_the_way' | 'delivered' | 'cancelled';
  customer_name: string | null;
  customer_phone: string | null;
  shop_name?: string | null;
  pickup_address: string | null;
  delivery_address: string | null;
  total_amount: number;
  payment_method: string | null;
  created_at: string | null;
  accepted_at: string | null;
  picked_up_at: string | null;
  delivered_at: string | null;
  /* No pickup/delivery code field here, ever: the manager shows the
   * pickup code and the customer shows the delivery code; the rider
   * only enters them (backend verifies, fail-closed). */
  /** Customer drop-point coordinates, when the backend returns them.
   *  Null until then — the Current screen falls back to the address. */
  customer_latitude?: number | null;
  customer_longitude?: number | null;
  /** Shop/pickup coordinates (rider v2), null until backend returns them. */
  pickup_latitude?: number | null;
  pickup_longitude?: number | null;
  shop_latitude?: number | null;
  shop_longitude?: number | null;
  /** Rider v2: quoted distance + delivery price for this ride. Null
   *  until the backend prices it — earnings sum only real fees. */
  distance_km?: number | null;
  delivery_fee?: number | null;
  rider_to_shop_distance_km?: number | null;
  rider_to_customer_distance_km?: number | null;
  /** Live GPS from the rider's phone (SQL 14: location_updated_at).
   *  Null until the rider's app has shared a fix for this ride. */
  live_latitude?: number | null;
  live_longitude?: number | null;
  live_updated_at?: string | null;
}

/** One incoming delivery request (inDrive-style offer, rider dispatch).
 *  GET /api/v1/rider/incoming — built by the parallel backend worker;
 *  no rider-portal equivalent exists (see LEDGER). */
export interface IncomingRequest extends FareFields {
  total_amount?: number | null;
  payment_method?: string | null;
  order_id: string;
  order_number: number | null;
  customer_name: string | null;
  shop_name?: string | null;
  pickup_address: string | null;
  delivery_address?: string | null;
  drop_address: string | null;
  distance_km: number | null;
  delivery_fee: number | null;
  /** Rider v2 map points for the request card; null when unknown. */
  pickup_latitude?: number | null;
  pickup_longitude?: number | null;
  shop_latitude?: number | null;
  shop_longitude?: number | null;
  drop_latitude?: number | null;
  drop_longitude?: number | null;
  customer_latitude?: number | null;
  customer_longitude?: number | null;
  items_summary: string | null;
  created_at: string | null;
}

/** An unassigned delivery the rider may accept (inDrive-style offer). */
export interface AvailableRide extends FareFields {
  delivery_id: string;
  distance_km?: number | null;
  delivery_fee?: number | null;
  order_id: string | null;
  customer_name: string | null;
  shop_name?: string | null;
  pickup_address: string | null;
  pickup_latitude?: number | null;
  pickup_longitude?: number | null;
  customer_latitude?: number | null;
  customer_longitude?: number | null;
  delivery_address: string | null;
  total_amount: number;
  payment_method: string | null;
  created_at: string | null;
}

export interface RiderPerformance {
  delivered_count: number;
  active_count: number;
  cancelled_count: number;
  available_count: number;
  /** Sum of real order totals on delivered rides. NOT rider pay: no rider
   *  payout/commission rule exists yet, so no earnings figure is shown. */
  delivered_order_value: number;
}

export interface RiderMessage {
  from: string;
  /** Rider v2: 'manager' messages now appear in the order thread. */
  sender_role?: string | null;
  text: string;
  created_at: string | null;
}

export interface RiderNotificationItem {
  id: string;
  ride_id: string | null;
  order_id: string | null;
  type: 'assigned' | 'accepted' | 'picked_up' | 'delivered' | 'cancelled';
  title: string;
  message: string;
  created_at: string | null;
}

/** Keep only digits for Pakistani mobile validation (same rule as signup). */
export function digitsOnly(v: string): string {
  return v.replace(/\D/g, '');
}

/** Pakistani mobile: 03XXXXXXXXX (11 digits). */
export function isPakistaniMobile(v: string): boolean {
  return /^03\d{9}$/.test(digitsOnly(v));
}

/**
 * Rider signup: creates the account on the existing /auth/signup endpoint
 * with role='rider' (backend SignupIn Literal widened in v4; the profile
 * row is created at verify-email with role from user_metadata).
 * NO sign-in here: the account is UNCONFIRMED until the email is verified
 * (EMAIL_VERIFICATION_REQUIRED=true), so signInWithPassword would fail
 * with "Email not confirmed". The caller routes to the verify-email
 * screen (role='rider'); after verification the session is saved with
 * role='rider' and the rider goes to /(rider)/onboarding/splash.
 */
export async function signupRider(
  name: string,
  email: string,
  password: string,
): Promise<void> {
  const parts = name.trim().split(/\s+/);
  const firstName = parts[0] ?? '';
  const lastName = parts.slice(1).join(' ') || firstName;
  await b2cPost<{ user_id: string }>('/api/v1/auth/signup', {
    email: email.trim(),
    password,
    first_name: firstName,
    last_name: lastName,
    phone: '',
    role: 'rider',
  });
}

/** Rider login via the existing B2C /auth/login (email+password). */
export async function loginRider(email: string, password: string): Promise<void> {
  const out = await b2cPost<{ access_token: string; refresh_token?: string }>(
    '/api/v1/auth/login',
    { email: email.trim(), password },
  );
  if (!out.access_token) throw new Error('Login failed. Please try again.');
  await saveSession(out.access_token, 'rider', out.refresh_token ?? null);
}

/** Rider's own profile + verification state + whether a ride is active. */
export async function getRiderMe(): Promise<RiderMe> {
  return b2cGet<RiderMe>('/api/v1/rider-portal/me');
}

/** Create/update the rider profile (WhatsApp + phone compulsory). */
export async function saveRiderProfile(body: {
  full_name?: string;
  phone?: string;
  whatsapp_number?: string;
  bike_model?: string;
  bike_plate?: string;
  city?: string;
}): Promise<RiderProfile> {
  if (body.phone !== undefined && !isPakistaniMobile(body.phone)) {
    throw new Error('Enter a valid phone number (03XXXXXXXXX).');
  }
  if (body.whatsapp_number !== undefined && !isPakistaniMobile(body.whatsapp_number)) {
    throw new Error('Enter a valid WhatsApp number (03XXXXXXXXX).');
  }
  return b2cPut<RiderProfile>('/api/v1/rider-portal/profile', body);
}

/** Upload one rider document photo (compressed to max 500 KB by b2cPostForm). */
export async function uploadRiderDocument(
  uri: string,
  name: string,
  mimeType: string,
  docType: RiderDocType,
): Promise<RiderDocument> {
  return b2cPostForm<RiderDocument>(
    '/api/v1/rider-portal/documents',
    { doc_type: docType },
    { file: { uri, name, mimeType } },
  );
}

/** List the rider's already-uploaded documents (null -> []). */
export async function listRiderDocuments(): Promise<RiderDocument[]> {
  const docs = await b2cGet<RiderDocument[]>('/api/v1/rider-portal/documents');
  return Array.isArray(docs) ? docs : [];
}

/** File the verification submission for SuperAdmin review (all 7 docs first). */
export async function submitRiderVerification(): Promise<{ status: string }> {
  return b2cPost<{ status: string }>('/api/v1/rider-portal/submit-verification', {});
}

/** Unwrap/validate a ride payload: envelope ({ride}/{active_ride}/{data}),
 *  empty object, or unknown status all normalize to null. Without this a
 *  truthy {} reached Current with status undefined and rendered a blank
 *  timeline with no card or buttons (2026-12-15). */
export function normalizeRide(res: unknown): RiderRide | null {
  if (!res || typeof res !== 'object') return null;
  const obj = res as Record<string, unknown>;
  const inner = obj.ride ?? obj.active_ride ?? obj.data;
  const ride = (inner && typeof inner === 'object' ? inner : obj) as Partial<RiderRide>;
  const statuses = ['accepted', 'picked_up', 'on_the_way', 'delivered', 'cancelled'];
  if (!ride.id || !statuses.includes(ride.status ?? '')) return null;
  return ride as RiderRide;
}

/** The rider's single active ride (accepted/picked_up), or null. One ride at a time. */
export async function getActiveRide(): Promise<RiderRide | null> {
  const res = await b2cGet<unknown>('/api/v1/rider-portal/rides/active');
  return normalizeRide(res);
}

/** Past rides (delivered/cancelled), newest first. */
export async function listRides(): Promise<RiderRide[]> {
  const res = await b2cGet<RiderRide[] | { rides: RiderRide[] }>('/api/v1/rider-portal/rides');
  const rows = Array.isArray(res)
    ? res
    : res && Array.isArray((res as { rides?: unknown }).rides)
      ? (res as { rides: RiderRide[] }).rides
      : [];
  return rows.map(normalizeRide).filter((r): r is RiderRide => r !== null);
}

// ---------------------------------------------------------------------------
// Rider dispatch (Part B contract, 2026-12-09) — POST/GET /api/v1/rider/*.
// These endpoints are being built by the parallel backend worker; no
// rider-portal equivalent exists for availability / incoming / decline, so
// the UI is written against the contract as specified. If the backend
// lands them under rider-portal instead, only the paths below change.
// ---------------------------------------------------------------------------

/** Set online/offline availability (POST /api/v1/rider/availability). */
export async function setRiderAvailability(online: boolean): Promise<{ online: boolean }> {
  return b2cPost<{ online: boolean }>('/api/v1/rider/availability', { online });
}

/** Incoming delivery requests while online (GET /api/v1/rider/incoming). */
export async function listIncomingRequests(): Promise<IncomingRequest[]> {
  const res = await b2cGet<IncomingRequest[] | { requests: IncomingRequest[] }>(
    '/api/v1/rider/incoming',
  );
  if (Array.isArray(res)) return res;
  if (res && Array.isArray((res as { requests?: unknown }).requests)) {
    return (res as { requests: IncomingRequest[] }).requests;
  }
  return [];
}

/** Accept an incoming request. Returns the ride; throws 409 when another
 *  rider already took it (callers show "already taken" + refresh). */
export async function acceptIncomingRequest(orderId: string): Promise<RiderRide> {
  return b2cPost<RiderRide>(
    `/api/v1/rider/incoming/${encodeURIComponent(orderId)}/accept`,
    {},
  );
}

/** Decline an incoming request (it stays available to other riders). */
export async function declineIncomingRequest(orderId: string): Promise<void> {
  await b2cPost<{ ok: boolean }>(
    `/api/v1/rider/incoming/${encodeURIComponent(orderId)}/decline`,
    {},
  );
}

/** Delivery-flow status step: picked_up -> on_the_way -> delivered, or
 *  cancelled (before pickup) with a reason. The optional 4-digit
 *  delivery_code is sent only when the rider entered one — the backend
 *  issues a code only on flows that have one, and delivery must not be
 *  blocked when it does not. Status updates reach the customer timeline
 *  through the existing order/delivery polling (track screen, 5s). */
export async function updateRideStatus(
  rideId: string,
  status: 'picked_up' | 'on_the_way' | 'delivered' | 'cancelled',
  opts: { pickup_code?: string; delivery_code?: string; cancel_reason?: string } = {},
): Promise<RiderRide> {
  const body: Record<string, string> = { status };
  if (opts.pickup_code) body.pickup_code = opts.pickup_code;
  if (opts.delivery_code) body.delivery_code = opts.delivery_code;
  if (opts.cancel_reason) body.cancel_reason = opts.cancel_reason;
  return b2cPost<RiderRide>(
    `/api/v1/rider/rides/${encodeURIComponent(rideId)}/status`,
    body,
  );
}

/** Live location from the rider's phone (updates the customer's tracking). */
export async function postRideLocation(
  rideId: string,
  latitude: number,
  longitude: number,
): Promise<void> {
  await b2cPost<{ ok: boolean }>(
    `/api/v1/rider-portal/rides/${encodeURIComponent(rideId)}/location`,
    { latitude, longitude },
  );
}

/** One order-chat thread, with its closed state.
 * Rule 3 (2026-12-09): when the order completes, the chat closes and NO
 * chat is saved — the backend returns closed: true (or chat_closed) with
 * an empty messages list for a completed ride. Callers must clear any
 * cached thread content and render the closed state, never the history. */
export interface RideChatThread {
  messages: RiderMessage[];
  closed: boolean;
  customer_name?: string | null;
  shop_name?: string | null;
  items_summary?: string | null;
  order_total?: number | null;
  order_id?: string | null;
}

/** Chat thread with the customer for one ride (polls every 10s, like the customer chat). */
export async function getRideMessages(rideId: string): Promise<RideChatThread> {
  const res = await b2cGet<RideChatThread & { chat_closed?: boolean }>(
    `/api/v1/rider-portal/rides/${encodeURIComponent(rideId)}/messages`,
  );
  return {
    messages: Array.isArray(res?.messages) ? res.messages : [],
    closed: res?.closed === true || res?.chat_closed === true,
    customer_name: res?.customer_name ?? null,
    shop_name: res?.shop_name ?? null,
    items_summary: res?.items_summary ?? null,
    order_total: res?.order_total ?? null,
    order_id: res?.order_id ?? null,
  };
}

/** Send a chat message to the customer on this ride. Returns the full thread. */
export async function sendRideMessage(rideId: string, text: string): Promise<RiderMessage[]> {
  const res = await b2cPost<{ messages: RiderMessage[] }>(
    `/api/v1/rider-portal/rides/${encodeURIComponent(rideId)}/messages`,
    { text },
  );
  return Array.isArray(res?.messages) ? res.messages : [];
}

/** Performance counts + delivered order value (real backend data only). */
export async function getRiderPerformance(): Promise<RiderPerformance> {
  const res = await b2cGet<RiderPerformance>('/api/v1/rider-portal/performance');
  return {
    delivered_count: typeof res?.delivered_count === 'number' ? res.delivered_count : 0,
    active_count: typeof res?.active_count === 'number' ? res.active_count : 0,
    cancelled_count: typeof res?.cancelled_count === 'number' ? res.cancelled_count : 0,
    available_count: typeof res?.available_count === 'number' ? res.available_count : 0,
    delivered_order_value:
      typeof res?.delivered_order_value === 'number' ? res.delivered_order_value : 0,
  };
}

/** Ride-event notifications (assigned / picked up / delivered / cancelled). */
export async function listRiderNotifications(): Promise<RiderNotificationItem[]> {
  const res = await b2cGet<{ items: RiderNotificationItem[] }>(
    '/api/v1/rider-portal/notifications',
  );
  return Array.isArray(res?.items) ? res.items : [];
}

/** Straight-line km between two real points; null when either pin is
 * missing — live distances are never invented. Fare stays the backend
 * shop -> customer quote (Rs 100 + Rs 10/km). */
export function liveDistanceKm(
  fromLat?: number | null, fromLng?: number | null,
  toLat?: number | null, toLng?: number | null,
): number | null {
  if (fromLat == null || fromLng == null || toLat == null || toLng == null) return null;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(toLat - fromLat);
  const dLng = rad(toLng - fromLng);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(rad(fromLat)) * Math.cos(rad(toLat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(a)) * 10) / 10;
}
