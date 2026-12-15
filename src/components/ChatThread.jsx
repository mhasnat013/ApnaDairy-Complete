// Compatibility wrapper (2026-12-15 merge): the old ChatThread read/wrote
// Supabase chat_messages directly, splitting manager messages from the
// staff-API threads in ManagerChats/ShopOrderDetail. It now renders the
// one ChatPanel on the same staff endpoints — order chat by orderId, or a
// direct thread resolved from the staff thread list by customer/thread id.
import ChatPanel from './ChatPanel'
import { fetchOrderChat, sendOrderChat, listDirectThreads, fetchDirectChat, sendDirectChat } from '../lib/chat'

async function directThreadId(customerId) {
  const threads = await listDirectThreads()
  const hit = threads.find((t) => String(t.id) === String(customerId) || String(t.customerId ?? '') === String(customerId))
  if (!hit) throw new Error('No direct chat thread for this customer yet.')
  return hit.id
}

export default function ChatThread({ orderId, customerId, closed = false, height = 340 }) {
  if (orderId) {
    return (
      <ChatPanel key={orderId} closed={closed} height={height}
        closedText="This order is finished, so the chat is closed."
        load={() => fetchOrderChat(orderId)}
        send={(text) => sendOrderChat(orderId, text)} />
    )
  }
  return (
    <ChatPanel key={customerId} closed={closed} height={height}
      load={async () => fetchDirectChat(await directThreadId(customerId))}
      send={async (text) => sendDirectChat(await directThreadId(customerId), text)} />
  )
}
