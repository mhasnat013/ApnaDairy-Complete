import { supabase } from './supabase'

// module 7: bulk orders are delivered by the seller's own drivers, or collected by the business (supabase/52_delivery.sql)
const rpc = async (fn, args) => {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw error
  return data
}

export const METHOD = {
  deliver: { label: 'Deliver to me', short: 'Seller delivers', hint: 'The seller’s driver brings it to your address.' },
  collect: { label: 'I’ll collect it', short: 'You collect', hint: 'You pick it up from the seller’s shop. Sellers may offer a lower price.' },
}

// the planned path of an order
export const planSteps = (method) => (method === 'collect' ? ['confirmed', 'ready', 'delivered'] : ['confirmed', 'packed', 'assigned', 'picked_up', 'arrived', 'delivered'])

// names for each step: the timeline title and a short word for tables
export const stepTitle = (step, method) => ({
  confirmed: 'Order confirmed', packed: 'Packed', ready: 'Packed, ready to collect', assigned: 'Driver assigned', picked_up: 'Out for delivery',
  arrived: 'Driver arrived', failed: 'Delivery failed', delivered: method === 'collect' ? 'Collected' : 'Delivered', cancelled: 'Cancelled',
}[step] ?? step)
export const stepShort = (step, method) => ({
  confirmed: 'Confirmed', packed: 'Packed', ready: 'Ready to collect', assigned: 'Driver assigned', picked_up: 'On the way',
  arrived: 'Arrived', failed: 'Delivery failed', delivered: method === 'collect' ? 'Collected' : 'Delivered', cancelled: 'Cancelled',
}[step] ?? step)

export const VEHICLES = ['loader', 'pickup', 'bike', 'van', 'truck']
export const vehicleLabel = { bike: 'Motorbike', loader: 'Loader rickshaw', pickup: 'Pickup', van: 'Van', truck: 'Truck' }
export const vehicleText = (d) => `${vehicleLabel[d?.vehicle_type] ?? 'Vehicle'}${d?.vehicle_no ? ` ${d.vehicle_no}` : ''}`
export const orderNo = (n) => (n == null ? '' : `ADB-${String(n).padStart(5, '0')}`)

// links
export const driverLink = (token) => `${window.location.origin}/d/${token}`
const intl = (phone) => `92${String(phone ?? '').replace(/\D/g, '').replace(/^0/, '')}`
export const whatsappLink = (phone, text) => `https://wa.me/${intl(phone)}?text=${encodeURIComponent(text)}`
export const callLink = (phone) => `tel:${String(phone ?? '').replace(/\s/g, '')}`
export const mapsAt = (lat, lng) => `https://www.google.com/maps?q=${lat},${lng}`
export const mapsSearch = (...parts) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(parts.filter(Boolean).join(', '))}`

// ---------- the seller's drivers ----------
export async function myDrivers() {
  const [{ data: drivers, error }, { data: orders, error: e2 }] = await Promise.all([
    supabase.from('seller_drivers').select('*').is('removed_at', null).order('created_at'),
    supabase.from('bulk_orders').select('driver_id, status, delivery_step').not('driver_id', 'is', null),
  ])
  if (error) throw error
  if (e2) throw e2
  return drivers.map((d) => {
    const mine = (orders ?? []).filter((o) => o.driver_id === d.id)
    return {
      ...d,
      delivered: mine.filter((o) => o.status === 'delivered').length,
      busy: mine.filter((o) => o.status === 'dispatched' && ['assigned', 'picked_up', 'arrived'].includes(o.delivery_step)).length,
    }
  })
}
export async function saveDriver(sellerId, d) {
  const row = { full_name: d.full_name.trim().replace(/\s+/g, ' '), phone: d.phone, vehicle_type: d.vehicle_type, vehicle_no: d.vehicle_no?.trim().toUpperCase() || null }
  const q = d.id
    ? supabase.from('seller_drivers').update(row).eq('id', d.id)
    : supabase.from('seller_drivers').insert({ ...row, area_manager_id: sellerId })
  const { error } = await q
  if (error) throw (/seller_drivers_phone_once|duplicate/i.test(error.message) ? new Error('You already have a driver with this phone number.') : error)
}
export async function setDriverActive(id, active) {
  const { error } = await supabase.from('seller_drivers').update({ active }).eq('id', id)
  if (error) throw error
}
export async function removeDriver(id) {
  const { error } = await supabase.from('seller_drivers').update({ removed_at: new Date().toISOString(), active: false }).eq('id', id)
  if (error) throw error
}

// ---------- an order's delivery ----------
export const orderTracking = (orderId) => rpc('order_tracking', { p_order: orderId })
export const assignDriver = (orderId, driverId) => rpc('assign_driver', { p_order: orderId, p_driver: driverId })
export const sellerStep = (orderId, step, reason) => rpc('seller_delivery_step', { p_order: orderId, p_step: step, p_reason: reason ?? null })
export const adminDeliveries = () => rpc('admin_deliveries').then((d) => d ?? [])

// ---------- the driver's page (no login) ----------
export const driverJob = (token) => rpc('driver_job', { p_token: token })
export const driverUpdate = (token, step, { code, reason, lat, lng } = {}) =>
  rpc('driver_update', { p_token: token, p_step: step, p_code: code ?? null, p_reason: reason ?? null, p_lat: lat ?? null, p_lng: lng ?? null })

// where the phone is, if the driver allows it (never blocks the step)
export function hereNow(ms = 6000) {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve({})
    const done = setTimeout(() => resolve({}), ms + 500)
    navigator.geolocation.getCurrentPosition(
      (p) => { clearTimeout(done); resolve({ lat: p.coords.latitude, lng: p.coords.longitude }) },
      () => { clearTimeout(done); resolve({}) },
      { enableHighAccuracy: true, timeout: ms, maximumAge: 60000 },
    )
  })
}

export const FAIL_REASONS = ['Shop was closed', 'Wrong or unclear address', 'Buyer refused the milk', 'Buyer not answering the phone', 'Vehicle problem']

// the whatsapp message that carries the driver's link
export function driverMessage({ driver, no, load, seller, buyer, address, city, date, link }) {
  return `Assalam o Alaikum ${driver}. ApnaDairy delivery ${no}: ${load} from ${seller} to ${buyer}, ${[address, city].filter(Boolean).join(', ')}, on ${date}.\n\nOpen this link to see the details and mark each step:\n${link}`
}
