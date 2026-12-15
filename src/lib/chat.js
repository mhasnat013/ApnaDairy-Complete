// Manager chat on the customer API (staff key, same env as live tracking —
// see src/lib/rider.js). Two threads:
//   order chat   GET/POST /api/v1/staff/orders/{order_id}/chat
//                one 3-way thread (customer + rider + manager) that lives
//                only while the order is being delivered; after delivery
//                it is closed and empty (2026-12-09 rule), so the UI does
//                not even load it then.
//   direct chat  GET      /api/v1/staff/chat            (thread list)
//                GET/POST /api/v1/staff/chat/{thread_id}
//                customer <-> manager, outside any single order.
// Response shapes are the backend worker's call, so reads are defensive
// (bare array or {messages}/{threads}, body/text/message, role spellings)
// — a shape change shows "unavailable", never a crash or a fake message.
import { staffFetch, staffApiConfigured } from './rider'

export { staffApiConfigured }

const ROLE_LABEL = {
  customer: 'Customer',
  rider: 'Rider',
  manager: 'Manager',
  area_manager: 'Manager',
  staff: 'Manager',
  shop: 'Manager',
  admin: 'ApnaDairy',
  super_admin: 'ApnaDairy',
  system: 'ApnaDairy',
}

export function normalizeMessage(m, i = 0) {
  if (!m || typeof m !== 'object') return null
  const role = String(m.sender_role ?? m.role ?? m.sender_type ?? '').toLowerCase()
  const body = m.body ?? m.text ?? m.message ?? ''
  if (!String(body).trim()) return null
  return {
    id: m.id ?? m.message_id ?? `${m.created_at ?? 'msg'}-${i}`,
    role,
    roleLabel: ROLE_LABEL[role] ?? (role ? role.replace(/_/g, ' ') : 'Message'),
    // the manager's own messages sit on the right
    mine: ['manager', 'area_manager', 'staff', 'shop'].includes(role),
    name: m.sender_name ?? m.name ?? m.author ?? null,
    body: String(body),
    createdAt: m.created_at ?? m.sent_at ?? m.timestamp ?? null,
  }
}

const messageList = (body) => {
  const rows = Array.isArray(body) ? body : body?.messages ?? body?.items ?? body?.chat ?? []
  return (Array.isArray(rows) ? rows : []).map(normalizeMessage).filter(Boolean)
}

// closed flag, when the backend sends one ({closed: true} / status)
export const threadClosed = (body) =>
  Boolean(body && !Array.isArray(body) && (body.closed === true || body.chat_closed === true || body.status === 'closed' || body.is_open === false))

export async function fetchOrderChat(orderId) {
  const body = await staffFetch(`/api/v1/staff/orders/${encodeURIComponent(orderId)}/chat`)
  return { messages: messageList(body), closed: threadClosed(body) }
}

// Send as the manager. The field name is the backend's call; body/message/
// text carry the same words so whichever one it reads, it gets them.
const sendBody = (text) => ({ body: text, message: text, text })

export async function sendOrderChat(orderId, text) {
  const body = await staffFetch(`/api/v1/staff/orders/${encodeURIComponent(orderId)}/chat`, { method: 'POST', body: sendBody(text) })
  return { messages: messageList(body), closed: threadClosed(body) }
}

export function normalizeThread(t, i = 0) {
  if (!t || typeof t !== 'object') return null
  const id = t.id ?? t.thread_id ?? t.chat_id ?? null
  if (id == null) return null
  const last = t.last_message && typeof t.last_message === 'object' ? t.last_message : null
  return {
    id,
    customerName: t.customer_name ?? t.customer?.name ?? t.name ?? 'Customer',
    customerPhone: t.customer_phone ?? t.customer?.phone ?? null,
    lastMessage: last ? (last.body ?? last.text ?? last.message ?? '') : (t.last_message ?? t.preview ?? ''),
    lastAt: t.last_message_at ?? t.updated_at ?? last?.created_at ?? t.created_at ?? null,
    unread: Number(t.unread_count ?? t.unread ?? 0) || 0,
    orderId: t.order_id ?? null,
    customerId: t.customer_id ?? t.customer?.id ?? null,
    _i: i,
  }
}

export async function listDirectThreads() {
  const body = await staffFetch('/api/v1/staff/chat')
  const rows = Array.isArray(body) ? body : body?.threads ?? body?.items ?? body?.chats ?? []
  return (Array.isArray(rows) ? rows : []).map(normalizeThread).filter(Boolean)
}

export async function fetchDirectChat(threadId) {
  const body = await staffFetch(`/api/v1/staff/chat/${encodeURIComponent(threadId)}`)
  return { messages: messageList(body), closed: threadClosed(body) }
}

export async function sendDirectChat(threadId, text) {
  const body = await staffFetch(`/api/v1/staff/chat/${encodeURIComponent(threadId)}`, { method: 'POST', body: sendBody(text) })
  return { messages: messageList(body), closed: threadClosed(body) }
}
