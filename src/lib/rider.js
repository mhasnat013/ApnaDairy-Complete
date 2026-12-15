
// ---------- live rider position (customer API) ----------
// The web mirror (shop_orders) carries no rider, ride or fulfilment
// columns yet, so live position comes from the customer API endpoint:
// GET /api/v1/rider/rides/{ride_id}/live. Base URL from env — set
// VITE_CUSTOMER_API_URL to the customer API (production:
// https://apna-dairy-customer-api-hashes1.vercel.app). Until it is set,
// the rider section says so honestly and never fakes a position.
// Auth (2026-12-09, backend multi-auth): the endpoint accepts a rider
// JWT, a customer JWT, or staff via the X-Staff-Key header. The web
// admin has no user JWT for this API, so it sends the staff key — set
// VITE_STAFF_API_KEY to the SAME value as the customer API's
// STAFF_API_KEY env var. Until both are set, the rider section stays in
// its honest "not connected" state and no (empty) header is sent.
const rawApi = (import.meta.env.VITE_CUSTOMER_API_URL ?? '').trim()
export const RIDER_API_URL = rawApi.replace(/\/$/, '')
const STAFF_API_KEY = (import.meta.env.VITE_STAFF_API_KEY ?? '').trim()
export const riderApiConfigured = RIDER_API_URL.length > 0 && STAFF_API_KEY.length > 0
export const staffApiConfigured = riderApiConfigured

// Shared staff call to the customer API (live ride, order chat, direct
// chat — src/lib/chat.js). Never sends an empty staff key: when the env
// is missing it throws before any request, and callers show the honest
// "not connected" state.
export async function staffFetch(path, { method = 'GET', body } = {}) {
  if (!riderApiConfigured) throw new Error('Not connected yet (VITE_CUSTOMER_API_URL or VITE_STAFF_API_KEY is not set on the web admin).')
  const res = await fetch(`${RIDER_API_URL}${path}`, {
    method,
    headers: { 'X-Staff-Key': STAFF_API_KEY, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  if (!res.ok) {
    let detail = ''
    try { detail = (await res.json())?.detail ?? '' } catch { /* plain error body */ }
    if (Array.isArray(detail)) detail = detail.map((d) => d?.msg ?? '').filter(Boolean).join('; ')
    throw new Error(detail || `Request failed (HTTP ${res.status}).`)
  }
  if (res.status === 204) return null
  try { return await res.json() } catch { return null }
}

// The live endpoint's response shape is the backend worker's call; read it
// defensively (nested `live` object or flat lat/lng, rider object or flat
// rider_name/phone) so a shape change shows "unavailable", never a crash.
export function normalizeRideLive(body) {
  if (!body || typeof body !== 'object') return null
  const live = body.live && typeof body.live === 'object' ? body.live : {}
  const rider = body.rider && typeof body.rider === 'object' ? body.rider : {}
  const lat = live.latitude ?? body.latitude ?? body.live_latitude ?? null
  const lng = live.longitude ?? body.longitude ?? body.live_longitude ?? null
  const num = (v) => (v == null || Number.isNaN(Number(v)) ? null : Number(v))
  return {
    rideId: body.ride_id ?? body.id ?? null,
    status: body.status ?? body.ride_status ?? null,
    riderName: rider.name ?? body.rider_name ?? null,
    riderPhone: rider.phone ?? body.rider_phone ?? null,
    latitude: num(lat),
    longitude: num(lng),
    // shop / customer pins + distance and fee, when the payload carries
    // them (order payloads carry distance_km + delivery_fee); null until
    // then, so the map simply shows fewer pins — never invented ones.
    shopLatitude: num(body.shop_latitude ?? body.shop?.latitude),
    shopLongitude: num(body.shop_longitude ?? body.shop?.longitude),
    customerLatitude: num(body.customer_latitude ?? body.delivery_latitude ?? body.customer?.latitude),
    customerLongitude: num(body.customer_longitude ?? body.delivery_longitude ?? body.customer?.longitude),
    distanceKm: num(body.distance_km),
    deliveryFee: num(body.delivery_fee),
    riderToShopKm: num(body.rider_to_shop_distance_km),
    riderToCustomerKm: num(body.rider_to_customer_distance_km),
    scheduledLabel: body.scheduled_label ?? null,
    scheduledDate: body.scheduled_date ?? null,
    scheduledTimeSlot: body.scheduled_time_slot ?? null,
    deliveryTiming: body.delivery_timing ?? null,
    updatedAt: body.live_updated_at ?? body.updated_at ?? body.location_updated_at ?? null,
    message: body.message ?? null,
  }
}

export async function fetchRideLive(rideId) {
  return normalizeRideLive(await staffFetch(`/api/v1/rider/rides/${encodeURIComponent(rideId)}/live`))
}

// ---------- SuperAdmin approvals (customer API, mobile rows) ----------
// Riders and customers sign up in the app; approval writes the MOBILE
// rider_profiles / customer_profiles verification_status the app itself
// gates on (rider incoming/accept, customer buying). No web mirror.
export const riderStatusLabel = { pending: 'Pending', approved: 'Approved', active: 'Active', rejected: 'Rejected', suspended: 'Suspended' }
// Approvals tabs use the web vocabulary (pending/active/rejected/suspended);
// the mobile rows say 'approved' for active. Map before querying.
export const apiStatus = (s) => (s === 'active' ? 'approved' : s)

// status 'pending' = awaiting a decision (pending + submitted server-side).
export async function listRiders(status) {
  const q = status ? `?verification_status=${encodeURIComponent(status)}&page_size=100` : '?page_size=100'
  const body = await staffFetch(`/api/v1/staff/riders${q}`)
  return { items: body?.items ?? [], counts: body?.counts ?? {} }
}

// next: 'approved' | 'rejected' | 'suspended'. Suspend sends status too;
// if the backend does not support it yet it answers with the old status,
// and we say so instead of pretending the rider was suspended.
export async function setRiderVerification(id, next, reason) {
  const body = await staffFetch(`/api/v1/staff/riders/${encodeURIComponent(id)}/verify`, {
    method: 'POST',
    body: { approved: next === 'approved', status: next, rejection_reason: reason ?? null },
  })
  if (next === 'suspended' && body?.verification_status !== 'suspended')
    throw new Error('Suspend is not supported by the customer API yet — the rider is still active.')
  return body
}

export async function listCustomers(status) {
  const q = status ? `?verification_status=${encodeURIComponent(status)}&page_size=100` : '?page_size=100'
  const body = await staffFetch(`/api/v1/staff/customers${q}`)
  return { items: body?.items ?? [], counts: body?.counts ?? {} }
}

export async function setCustomerVerification(id, next, reason) {
  const body = await staffFetch(`/api/v1/staff/customers/${encodeURIComponent(id)}/verify`, {
    method: 'POST',
    body: { approved: next === 'approved', status: next, rejection_reason: reason ?? null },
  })
  if (next === 'suspended' && body?.verification_status !== 'suspended')
    throw new Error('Suspend is not supported by the customer API yet — the customer is still active.')
  return body
}

// ---------- orders waiting for a rider ----------
// Real dispatch state from the customer API: delivery orders with no
// rider accepted yet.
export async function unassignedOrders() {
  const body = await staffFetch('/api/v1/staff/unassigned-deliveries')
  return body?.items ?? []
}

// ---------- manager payment verification (staff API) ----------
// JazzCash / bank-transfer orders carry payment_details + receipt_url +
// payment_status from the customer backend. The manager verifies the
// receipt here; the write goes to the staff API with the same X-Staff-Key
// as chat/live tracking (VITE_CUSTOMER_API_URL + VITE_STAFF_API_KEY).
// NOTE for the backend owner: this follows the existing staff pattern
// (POST /api/v1/staff/riders/{id}/verify, .../customers/{id}/verify,
// .../orders/{id}/chat). If the backend names this route differently,
// change only this one path — the UI never fakes a verified state, it
// reloads the order and shows payment_status as the backend returns it.
export async function verifyOrderPayment(orderId, approved) {
  return staffFetch(`/api/v1/staff/orders/${encodeURIComponent(orderId)}/verify-payment`, {
    method: 'POST',
    body: { approved, payment_status: approved ? 'verified' : 'rejected' },
  })
}

// ---------- manager pickup codes (staff API) ----------
// The pickup code lives in the mobile order's checkout JSON and is
// served ONLY on the staff channel (GET /api/v1/staff/orders returns
// pickup_code per order; the delivery code is never sent there). It is
// deliberately NOT a shop_orders column: shop_orders is readable by
// the customer/rider RLS policies, which would leak it. Returns a map
// of web shop_order id -> 4-digit pickup code for app orders. Throws
// when the staff API is not connected; callers keep the honest
// "no code yet" state.
export async function fetchStaffPickupCodes() {
  const body = await staffFetch('/api/v1/staff/orders?page=1&page_size=100')
  const items = Array.isArray(body?.items) ? body.items : []
  const map = {}
  for (const o of items) {
    const code = typeof o?.pickup_code === 'string' ? o.pickup_code.trim() : ''
    if (!/^\d{4}$/.test(code)) continue
    if (o.web_order_id) map[String(o.web_order_id)] = code
    if (o.id) map[String(o.id)] = code
  }
  return map
}
