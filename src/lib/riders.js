// riders and app deliveries (supabase/53_mobile_app.sql)
// riders sign up in the ApnaDairy app; the admin approves them here. a shop posts an app order, riders
// offer a fare (like indrive), the shop picks one, and the rider delivers with the customer's code.
import { supabase } from './supabase'

const must = ({ data, error }) => {
  if (error) throw new Error(error.message.charAt(0).toUpperCase() + error.message.slice(1))
  return data
}
const rpc = async (fn, args) => must(await supabase.rpc(fn, args))

// ---------- admin ----------
export const adminRiders = () => rpc('admin_riders')
export const riderDecision = (id, approve, reason) => rpc('admin_rider_decision', { p_rider: id, p_approve: approve, p_reason: reason ?? null })

// private photos (rider papers, payment screenshots) as links that work for an hour
export const signedUrl = async (bucket, path) => {
  if (!path) return null
  const { data } = await supabase.storage.from(bucket).createSignedUrl(path, 3600)
  return data?.signedUrl ?? null
}

export const docLabel = {
  selfie: 'Selfie', cnic_front: 'Identity card (front)', cnic_back: 'Identity card (back)', licence: 'Driving licence',
  bike_front: 'Vehicle (front)', bike_back: 'Vehicle (back)', bike_papers_front: 'Vehicle papers (front)', bike_papers_back: 'Vehicle papers (back)',
}
export const vehicleLabel = { bike: 'Motorbike', loader: 'Loader', car: 'Car' }

// ---------- shop: finding a rider ----------
export const findRider = (orderId, fare) => rpc('find_rider', { p_order: orderId, p_fare: fare })
export const orderOffers = (orderId) => rpc('order_offers', { p_order: orderId })
export const pickRider = (offerId) => rpc('pick_rider', { p_offer: offerId })
export const orderLive = (orderId) => rpc('order_live', { p_order: orderId })

export const riderStepLabel = {
  finding: 'Finding a rider', assigned: 'Rider coming to your shop', picked_up: 'Rider on the way', arrived: 'Rider at the customer',
}

// suggested fare: Rs 100 base + Rs 10/km from the straight distance, rounded to the nearest Rs 10 (riders can offer more or less)
export const suggestFare = (a, b) => {
  if (!a || !b || a.lat == null || b.lat == null) return 100
  const r = (d) => (d * Math.PI) / 180
  const x = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2
  const km = 2 * 6371 * Math.asin(Math.sqrt(x))
  return Math.max(100, Math.min(1500, Math.round((100 + km * 10) / 10) * 10))
}

// ---------- chat with customers (and the order's rider) ----------
export const shopChats = () => rpc('shop_chats')

export const chatMessages = async ({ orderId, customerId }) => {
  let q = supabase.from('chat_messages').select('id, sender_id, sender_role, body, created_at').order('created_at').limit(300)
  q = orderId ? q.eq('order_id', orderId) : q.is('order_id', null).eq('customer_id', customerId)
  return must(await q)
}

export const sendChat = (body, { orderId, customerId }) =>
  rpc('send_chat', { p_body: body, p_order: orderId ?? null, p_center: null, p_customer: orderId ? null : customerId })
