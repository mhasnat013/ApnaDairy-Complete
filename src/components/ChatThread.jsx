import { useCallback, useEffect, useRef, useState } from 'react'
import { chatMessages, sendChat } from '../lib/riders'
import { timeOf } from '../lib/center'
import Icon from './Icon'

const who = { customer: 'Customer', rider: 'Rider', shop: 'You' }

// messages with a customer: about one order (the rider sees them too) or a direct chat.
// new messages are checked every 5 seconds while it is open.
export default function ChatThread({ orderId, customerId, closed = false, height = 340 }) {
  const [rows, setRows] = useState(null)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const end = useRef(null)

  const load = useCallback(async () => {
    try { setRows(await chatMessages({ orderId, customerId })); setError('') } catch (e) { setError(e.message) }
  }, [orderId, customerId])
  useEffect(() => {
    load()
    const t = setInterval(load, 5000)
    return () => clearInterval(t)
  }, [load])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [rows?.length])

  const send = async (e) => {
    e.preventDefault()
    const body = text.trim()
    if (!body) return
    setSending(true)
    try { await sendChat(body, { orderId, customerId }); setText(''); await load() } catch (err) { setError(err.message) }
    setSending(false)
  }

  return (
    <div className="flex flex-col rounded-[18px] border border-line bg-cream">
      <div className="overflow-y-auto px-3 py-3" style={{ height }}>
        {!rows && <div className="skeleton h-16 rounded-2xl" />}
        {rows?.length === 0 && <p className="px-2 py-8 text-center text-[13.5px] text-muted">No messages yet. Write the first one.</p>}
        <div className="grid gap-2">
          {rows?.map((m) => {
            const mine = m.sender_role === 'shop'
            return (
              <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-[14px] ${mine ? 'bg-forest text-white' : 'border border-line bg-surface'}`}>
                  {!mine && <p className="text-[11.5px] font-semibold text-muted">{who[m.sender_role] ?? m.sender_role}</p>}
                  <p className="whitespace-pre-wrap break-words">{m.body}</p>
                  <p className={`num mt-0.5 text-right text-[11px] ${mine ? 'text-white/70' : 'text-muted'}`}>{timeOf(m.created_at)}</p>
                </div>
              </div>
            )
          })}
        </div>
        <div ref={end} />
      </div>
      {error && <p className="px-4 pb-2 text-[13px] text-danger">{error}</p>}
      {closed ? (
        <p className="border-t border-line px-4 py-3 text-center text-[13px] text-muted">This order is finished, so the chat is closed.</p>
      ) : (
        <form onSubmit={send} className="flex gap-2 border-t border-line p-2.5">
          <input className="input min-w-0 flex-1" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Write a message" aria-label="Message" />
          <button className="btn-primary shrink-0 px-4" disabled={sending || !text.trim()} aria-label="Send"><Icon name="send" size={18} /></button>
        </form>
      )}
    </div>
  )
}
