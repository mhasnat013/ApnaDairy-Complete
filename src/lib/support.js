import { supabase } from './supabase'
import { qtyText, milkLabel, productLabel } from './b2b'
import { rs, date } from './format'

// complaints and support tickets (supabase/31_support.sql)
export const topics = {
  order: 'An order',
  quality: 'Milk or product quality',
  payment: 'A payment',
  billing: 'My ApnaDairy bill',
  account: 'My account or documents',
  app: 'Something is not working',
  other: 'Something else',
}
// topics each kind of account can pick
export const topicsFor = (role) =>
  role === 'business' ? ['order', 'quality', 'payment', 'account', 'app', 'other'] : ['order', 'payment', 'billing', 'account', 'app', 'other']

// what a ticket's status means to the person looking at it
export function ticketState(t, viewer) {
  if (t.status === 'resolved') return { label: 'Resolved', tone: 'grey', waiting: false }
  if (viewer === 'admin') return t.status === 'open' ? { label: 'Needs reply', tone: 'amber', waiting: true } : { label: 'Replied', tone: 'green', waiting: false }
  if (t.mine) return t.last_side && t.last_side !== 'user' ? { label: 'New reply', tone: 'amber', waiting: true } : { label: 'Waiting for reply', tone: 'blue', waiting: false }
  // a complaint about this seller's order
  return t.status === 'open' && t.last_side === 'user' ? { label: 'Needs your reply', tone: 'amber', waiting: true } : { label: 'Replied', tone: 'green', waiting: false }
}

// who wrote the last message, from the viewer's side ('user' | 'seller' | 'admin')
export function sideName(side, viewer) {
  if (side === 'admin') return viewer === 'admin' ? 'ApnaDairy' : 'ApnaDairy support'
  if (side === viewer) return 'You'
  return side === 'seller' ? 'Seller' : 'Customer'
}

// one line about the order a ticket is about
export function orderText(o) {
  if (!o) return ''
  if (o.kind === 'bulk') {
    const what = o.product === 'milk' ? (milkLabel[o.milk_type] ?? 'Milk').toLowerCase() : (productLabel[o.product] ?? 'Dairy').toLowerCase()
    return `Bulk order: ${qtyText(o.quantity, o.unit)} ${what}, ${date(o.date)}`
  }
  return `Shop order: ${rs(o.total)}, ${date(o.date)}`
}

export async function supportInbox() {
  const { data, error } = await supabase.rpc('support_inbox')
  if (error) throw error
  return data ?? []
}

export async function supportThread(id) {
  const { data, error } = await supabase.rpc('support_thread', { p_ticket: id })
  if (error) throw error
  return data
}

export async function openTicket({ topic, subject, body, bulkOrderId = null }) {
  const { data, error } = await supabase.rpc('open_ticket', {
    p_topic: topic, p_subject: subject.trim(), p_body: body.trim(), p_bulk_order_id: bulkOrderId || null, p_shop_order_id: null, p_center_id: null,
  })
  if (error) throw error
  return data
}

export async function replyTicket(id, body) {
  const { error } = await supabase.rpc('reply_ticket', { p_ticket: id, p_body: body.trim() })
  if (error) throw error
}

export async function setTicketStatus(id, status) {
  const { error } = await supabase.rpc('set_ticket_status', { p_ticket: id, p_status: status })
  if (error) throw error
}

// the number on the menu
export async function supportWaiting() {
  const { data, error } = await supabase.rpc('support_waiting')
  if (error) return 0
  return data ?? 0
}

// ---------- photos on a ticket (supabase/51_support_complete.sql): up to 3 a message, only people on the ticket see them ----------
export const PHOTO_MAX = 3
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']
export const photoProblem = (file) => (!PHOTO_TYPES.includes(file.type) ? `${file.name} is not a photo. Use JPG, PNG or WEBP.` : file.size > 20e6 ? `${file.name} is too big.` : '')

// phone photos are large: make them at most 1600 px and a JPG before sending, so they upload fast and stay under 5 MB
async function shrink(file) {
  try {
    const img = await createImageBitmap(file)
    const k = Math.min(1, 1600 / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.width * k); canvas.height = Math.round(img.height * k)
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.82))
    if (blob && blob.size < file.size) return blob
  } catch { /* send the photo as it is */ }
  return file
}

// after the message is sent: upload the photos and put them on it
export async function addTicketPhotos(ticketId, userId, files) {
  if (!files?.length) return
  const paths = []
  try {
    for (const file of files) {
      const body = await shrink(file)
      const ext = body.type === 'image/png' ? 'png' : body.type === 'image/webp' ? 'webp' : 'jpg'
      const path = `${ticketId}/${userId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`
      const { error } = await supabase.storage.from('support-photos').upload(path, body, { contentType: body.type || 'image/jpeg', upsert: false })
      if (error) throw new Error('A photo did not upload. Check your internet and try again.')
      paths.push(path)
    }
    const { error } = await supabase.rpc('add_ticket_photos', { p_ticket: ticketId, p_paths: paths })
    if (error) throw error
  } catch (e) {
    if (paths.length) await supabase.storage.from('support-photos').remove(paths)   // no message, no file
    throw e
  }
}

// links to see the photos (they last an hour)
export async function photoLinks(paths) {
  if (!paths?.length) return {}
  const { data } = await supabase.storage.from('support-photos').createSignedUrls(paths, 3600)
  return Object.fromEntries((data ?? []).filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]))
}

// ---------- rating the help, once a ticket is resolved ----------
export async function rateTicket(id, rating, note) {
  const { error } = await supabase.rpc('rate_ticket', { p_ticket: id, p_rating: rating, p_note: note?.trim() || null })
  if (error) throw error
}
export const ratingWords = { 1: 'Very poor', 2: 'Poor', 3: 'Okay', 4: 'Good', 5: 'Very good' }

// ---------- milk test proof: the tests of the milk behind an order (admin and the seller only) ----------
export async function ticketMilkTests(id) {
  const { data, error } = await supabase.rpc('ticket_milk_tests', { p_ticket: id })
  if (error) throw error
  return data
}

// ---------- the assistant (support-bot edge function). the chat is kept in the open window only ----------
export async function askAssistant(messages) {
  const { data, error } = await supabase.functions.invoke('support-bot', { body: { messages } })
  if (error) {
    let msg = error.context?.status === 404 ? 'The assistant is not set up yet. Press Talk to a person to ask ApnaDairy.' : 'Could not reach the assistant. Check your internet and try again.'
    try { const b = await error.context?.json?.(); if (b?.error) msg = b.error } catch { /* keep the general message */ }
    throw new Error(msg)
  }
  if (data?.error) throw new Error(data.error)
  return data.reply
}
