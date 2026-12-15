// One chat thread (order 3-way chat, or a customer <-> manager direct
// thread). Polls while open, sends as the manager, and is honest about
// every empty state: not connected, load failed, no messages yet, closed.
// Role labels come from the backend message (Customer / Rider / Manager);
// the manager's own messages sit on the right in deep green, the rest on
// the left — same bubble pattern as support tickets.
import { useEffect, useRef, useState } from 'react'
import { staffApiConfigured } from '../lib/chat'
import { dateTime } from '../lib/format'
import Alert from './Alert'
import Icon from './Icon'
import { usePortal } from '../lib/portal'

const ROLE_TONE = {
  Customer: 'gloss gloss-blue',
  Rider: 'gloss gloss-yellow',
  Manager: 'gloss gloss-green',
  ApnaDairy: 'gloss gloss-red',
}

// load: () => Promise<{ messages, closed }>   send: (text) => Promise<same|void>
// closed + closedText: parent forces the closed state (e.g. order delivered)
// without loading anything — the thread is closed and empty by rule.
// Merge a (possibly partial) send/reload result into the history already on
// screen: dedupe by id, keep chronological order. A POST that returns only
// the new message must never wipe the earlier thread.
const mergeMessages = (prev, next) => {
  const byId = new Map((prev ?? []).map((m) => [String(m.id), m]))
  for (const m of next ?? []) byId.set(String(m.id), m)
  return [...byId.values()].sort((a, b) => {
    const ta = Date.parse(a.createdAt ?? ''), tb = Date.parse(b.createdAt ?? '')
    return Number.isFinite(ta) && Number.isFinite(tb) ? ta - tb : 0
  })
}

export default function ChatPanel({ load, send, closed = false, closedText, emptyText = 'No messages yet. Write the first one below.', pollMs = 3000, heightClass = 'max-h-[380px]', height }) {
  const [messages, setMessages] = useState(null)
  const [backendClosed, setBackendClosed] = useState(false)
  const [error, setError] = useState('')
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const { t } = usePortal()
  const endRef = useRef(null)
  const loadRef = useRef(load)
  useEffect(() => { loadRef.current = load }, [load])

  const isClosed = closed || backendClosed

  // In-flight + stale guards: never overlap polls, and a response that
  // started before a newer load/send can never overwrite fresher state.
  const inFlightRef = useRef(false)
  const seqRef = useRef(0)

  useEffect(() => {
    if (closed || !staffApiConfigured) return undefined
    let alive = true
    const tick = async () => {
      if (!alive || inFlightRef.current || document.hidden) return
      inFlightRef.current = true
      const seq = ++seqRef.current
      try {
        const r = await loadRef.current()
        if (!alive || seq !== seqRef.current) return
        setBackendClosed(Boolean(r.closed)); setMessages(r.closed ? [] : (r.messages ?? [])); setError('')
      } catch (e) { if (alive && seq === seqRef.current) setError(e.message) }
      finally { inFlightRef.current = false }
    }
    const onVisible = () => { if (!document.hidden) tick() }
    tick()
    const t = setInterval(tick, pollMs)
    document.addEventListener('visibilitychange', onVisible)
    return () => { alive = false; seqRef.current += 1; clearInterval(t); document.removeEventListener('visibilitychange', onVisible) }
  }, [closed, pollMs])

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'nearest' }) }, [messages?.length])

  const submit = async (e) => {
    e.preventDefault()
    const body = text.trim()
    if (!body || sending) return
    setSending(true)
    seqRef.current += 1 // invalidate any poll already in flight (pre-send state)
    try {
      const r = await send(body)
      setText('')
      if (r?.closed) { setMessages([]); setBackendClosed(true) }
      else if (r?.messages?.length) {
        // Partial or full — merge, never replace the visible history.
        setMessages((prev) => mergeMessages(prev, r.messages)); setBackendClosed(false)
      } else {
        const fresh = await loadRef.current()
        setBackendClosed(Boolean(fresh.closed))
        setMessages((prev) => (fresh.closed ? [] : mergeMessages(prev, fresh.messages ?? [])))
      }
      setError('')
    } catch (err) { setError(err.message) }
    setSending(false)
  }

  if (closed) {
    return <p className="rounded-2xl bg-cream px-4 py-3 text-[13.5px] text-muted">{closedText ?? 'This chat is closed.'}</p>
  }
  if (!staffApiConfigured) {
    return <p className="rounded-2xl bg-cream px-4 py-3 text-[13.5px] text-muted">Chat is not connected yet — the customer API address or the staff key is not set on the web admin. Messages will appear here once it is.</p>
  }

  return (
    <div className="grid gap-3">
      <Alert>{error}</Alert>
      <ol className={`flex flex-col gap-3 overflow-y-auto pr-1 ${heightClass}`} style={height ? { maxHeight: height } : undefined} aria-label="Messages">
        {messages === null && !error && <li className="skeleton h-16 rounded-[18px]" aria-hidden />}
        {messages !== null && messages.length === 0 && (
          <li className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-[13.5px] text-muted">{emptyText}</li>
        )}
        {(messages ?? []).map((m) => (
          <li key={m.id} className={`flex max-w-[88%] flex-col gap-1 sm:max-w-[78%] ${m.mine ? 'items-end self-end' : 'items-start'}`}>
            <p className="flex items-center gap-1.5 px-1 text-[12.5px] text-muted">
              <span className={`rounded-full px-1.5 py-px text-[10.5px] font-bold ${ROLE_TONE[m.roleLabel] ?? 'bg-cream-2 text-muted'}`}>{t(m.mine ? 'You · Manager' : m.roleLabel)}</span>
              {!m.mine && m.name && <span className="font-semibold text-ink/80">{m.name}</span>}
              {m.createdAt && <span className="num">{dateTime(m.createdAt)}</span>}
            </p>
            <p className={`whitespace-pre-wrap break-words rounded-[18px] px-4 py-3 text-[14.5px] leading-relaxed ${m.mine ? 'gloss gloss-forest rounded-br-md' : 'rounded-bl-md bg-cream-2 text-ink'}`}>{m.body}</p>
          </li>
        ))}
        <li ref={endRef} aria-hidden />
      </ol>
      {isClosed ? (
        <p className="rounded-2xl bg-cream px-4 py-3 text-[13.5px] text-muted">{closedText ?? t('This chat is closed. No new messages can be sent.')}</p>
      ) : (
        <form onSubmit={submit} className="flex items-end gap-2">
          <label className="sr-only" htmlFor="chat-input">{t('Write a message')}</label>
          <textarea id="chat-input" className="input min-h-[44px] flex-1" rows={1} maxLength={1000}
            placeholder={t('Write as the shop manager…')} value={text} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(e) } }} />
          <button type="submit" className="btn-haldi shrink-0" style={{ borderRadius: 10 }} disabled={sending || !text.trim()}>
            <Icon name="chat" size={16} />{t(sending ? 'Sending…' : 'Send')}
          </button>
        </form>
      )}
    </div>
  )
}
