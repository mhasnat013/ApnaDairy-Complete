import { supabase } from './supabase'
import { activeOrders } from './center'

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
    updatedAt: body.live_updated_at ?? body.updated_at ?? body.location_updated_at ?? null,
    message: body.message ?? null,
  }
}

export async function fetchRideLive(rideId) {
  return normalizeRideLive(await staffFetch(`/api/v1/rider/rides/${encodeURIComponent(rideId)}/live`))
}

// ---------- riders (web mirror — supabase/47_riders.sql, staged) ----------
// Riders sign up in the customer app; their profiles are mirrored into the
// web project's `riders` table the same way shop_orders are mirrored.
// Until the mirror runs, the list is honestly empty.
export const riderStatusLabel = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected' }

export async function listRiders(status) {
  const { data, error } = await supabase.from('riders').select('*')
    .eq('verification_status', status).order('created_at', { ascending: false })
  if (error) throw error
  return data ?? []
}

export async function listRiderDocs(riderId) {
  const { data, error } = await supabase.from('rider_documents').select('*')
    .eq('rider_id', riderId).order('uploaded_at')
  if (error) throw error
  return data ?? []
}

// Approve / reject through the existing set_verification RPC (same call the
// Approvals page makes for area managers and businesses). The RPC maps
// 'active' to the rider's 'approved' status (supabase/47).
export async function setRiderVerification(id, next, reason) {
  const { error } = await supabase.rpc('set_verification', {
    p_kind: 'rider', p_id: id,
    p_status: next === 'approved' ? 'active' : 'rejected',
    p_reason: reason ?? null,
  })
  if (error) throw error
}

// ---------- orders waiting for a rider ----------
// The mirror carries no ride assignment yet, so every open app order is
// listed as waiting: an order leaves this list once the mirror carries its
// ride_id. Walk-in sales are not deliveries, so they are not listed.
export async function unassignedOrders() {
  const rows = await activeOrders()
  return (rows ?? []).filter((o) => o.channel === 'app' && !o.ride_id)
}
