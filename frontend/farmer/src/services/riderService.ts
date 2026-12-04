// Rider (third role) service — typed wrappers over the B2C rider-portal API.
// Mirrors src/services/customer/*: screens never call fetch directly.
// Backend: POST/GET /api/v1/rider-portal/* (backend/customer/app/api/v1/rider_portal.py).
// The rider_id is derived server-side from the JWT; the client never sends it.
// No fake data: every list normalizes null -> [] and every screen renders an
// empty state until the backend returns real rows.
import { b2cGet, b2cPost, b2cPostForm, b2cPut } from '../api/b2cClient';
import { saveSession } from '../api/client';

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
export interface RiderRide {
  id: string;
  order_id: string | null;
  delivery_id: string | null;
  status: 'accepted' | 'picked_up' | 'delivered' | 'cancelled';
  customer_name: string | null;
  customer_phone: string | null;
  pickup_address: string | null;
  delivery_address: string | null;
  total_amount: number;
  payment_method: string | null;
  created_at: string | null;
  accepted_at: string | null;
  picked_up_at: string | null;
  delivered_at: string | null;
  /** Live GPS from the rider's phone (SQL 14: location_updated_at).
   *  Null until the rider's app has shared a fix for this ride. */
  live_latitude?: number | null;
  live_longitude?: number | null;
  live_updated_at?: string | null;
}

/** An unassigned delivery the rider may accept (inDrive-style offer). */
export interface AvailableRide {
  delivery_id: string;
  order_id: string | null;
  customer_name: string | null;
  pickup_address: string | null;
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

/** Unassigned deliveries the rider may accept. Empty until the backend returns rows. */
export async function listAvailableRides(): Promise<AvailableRide[]> {
  const res = await b2cGet<AvailableRide[] | { rides: AvailableRide[] }>(
    '/api/v1/rider-portal/rides/available',
  );
  if (Array.isArray(res)) return res;
  if (res && Array.isArray((res as { rides?: unknown }).rides)) {
    return (res as { rides: AvailableRide[] }).rides;
  }
  return [];
}

/** The rider's single active ride (accepted/picked_up), or null. One ride at a time. */
export async function getActiveRide(): Promise<RiderRide | null> {
  const res = await b2cGet<RiderRide | null>('/api/v1/rider-portal/rides/active');
  return res ?? null;
}

/** Past rides (delivered/cancelled), newest first. */
export async function listRides(): Promise<RiderRide[]> {
  const res = await b2cGet<RiderRide[] | { rides: RiderRide[] }>('/api/v1/rider-portal/rides');
  if (Array.isArray(res)) return res;
  if (res && Array.isArray((res as { rides?: unknown }).rides)) {
    return (res as { rides: RiderRide[] }).rides;
  }
  return [];
}

/** Accept an available ride. Fails with 409 if the rider already has an active ride. */
export async function acceptRide(deliveryId: string): Promise<RiderRide> {
  return b2cPost<RiderRide>(
    `/api/v1/rider-portal/rides/${encodeURIComponent(deliveryId)}/accept`,
    {},
  );
}

/** Advance the active ride: accepted -> picked_up -> delivered. */
export async function advanceRide(
  rideId: string,
  status: 'picked_up' | 'delivered',
): Promise<RiderRide> {
  return b2cPost<RiderRide>(
    `/api/v1/rider-portal/rides/${encodeURIComponent(rideId)}/status`,
    { status },
  );
}

/** Cancel the active ride (frees the delivery for another rider). */
export async function cancelRide(rideId: string, reason?: string): Promise<RiderRide> {
  return b2cPost<RiderRide>(
    `/api/v1/rider-portal/rides/${encodeURIComponent(rideId)}/cancel`,
    { reason: reason ?? null },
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

/** Chat thread with the customer for one ride (polls every 10s, like the customer chat). */
export async function getRideMessages(rideId: string): Promise<RiderMessage[]> {
  const res = await b2cGet<{ messages: RiderMessage[] }>(
    `/api/v1/rider-portal/rides/${encodeURIComponent(rideId)}/messages`,
  );
  return Array.isArray(res?.messages) ? res.messages : [];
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
