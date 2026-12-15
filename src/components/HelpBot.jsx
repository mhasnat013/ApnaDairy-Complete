import { Fragment, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { askAssistant } from '../lib/support'
import Icon from './Icon'

// questions to start with, for each kind of account
const STARTERS = {
  area_manager: ['How do I record milk from a farmer?', 'What does Hold mean on a milk test?', 'How do I pay my ApnaDairy bill?'],
  byproduct: ['How do I add a product?', 'How much can I bid on a bulk request?', 'How do I pay my ApnaDairy bill?'],
  business: ['How do I post a requirement?', 'Can I take offers from more than one seller?', 'How do I confirm a delivery?'],
  super_admin: ['How do I confirm a seller’s payment?', 'How do I turn on sample readings for a device?', 'How do I approve a farmer?'],
}

// the ApnaDairy assistant: a chat window in the corner of every dashboard page. it answers how-to questions;
// for a problem with an order, a payment or a bill, "Talk to a person" opens a ticket with the questions filled in.
// the chat is kept only while the window is open on this device.
export default function HelpBot({ open, onOpenChange, kind, base }) {
  const nav = useNavigate()
  const [msgs, setMsgs] = useState([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const list = useRef(null)
  const input = useRef(null)
  const person = kind !== 'super_admin'

  useEffect(() => { if (open) setTimeout(() => input.current?.focus(), 50) }, [open])
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' }) }, [msgs.length, busy, err])
  useEffect(() => {
    if (!open) return
    const esc = (e) => e.key === 'Escape' && onOpenChange(false)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [open, onOpenChange])

  const ask = async (q) => {
    const question = (q ?? text).trim()
    if (!question || busy) return
    const next = [...msgs, { role: 'user', content: question }]
    setMsgs(next); setText(''); setErr(''); setBusy(true)
    try {
      const reply = await askAssistant(next)
      setMsgs([...next, { role: 'assistant', content: reply }])
    } catch (e) { setErr(e.message) }
    setBusy(false)
    input.current?.focus()
  }
  // the last question is usually the problem: it fills the new ticket, and its words pick a likely topic
  const talkToPerson = () => {
    const last = msgs.filter((m) => m.role === 'user').at(-1)?.content ?? ''
    const subject = last.length > 100 ? `${last.slice(0, 97)}…` : last
    onOpenChange(false)
    nav(`${base}/support?new=1`, { state: { draft: { at: Date.now(), subject, body: last, topic: guessTopic(last) } } })
  }
  const restart = () => { setMsgs([]); setErr(''); setText(''); input.current?.focus() }

  if (!open) return (
    <button type="button" onClick={() => onOpenChange(true)} aria-label="Ask the ApnaDairy assistant"
      className="fixed bottom-4 right-4 z-30 flex h-14 items-center gap-2.5 rounded-full bg-forest-deep pl-4 pr-4 text-cream shadow-[0_14px_34px_-12px_rgb(23_58_40/.65)] ring-4 ring-cream transition-transform hover:-translate-y-0.5 sm:bottom-6 sm:right-6 sm:pr-5">
      <span className="grid h-8 w-8 place-items-center rounded-full bg-haldi text-forest-deep"><Icon name="chat" size={17} /></span>
      <span className="hidden text-[14.5px] font-semibold sm:inline">Ask ApnaDairy</span>
      {msgs.length > 0 && <span className="h-2 w-2 rounded-full bg-haldi" aria-hidden />}
    </button>
  )

  const starters = STARTERS[kind] ?? STARTERS.area_manager
  return (
    <section role="dialog" aria-label="ApnaDairy assistant"
      className="fixed inset-x-3 bottom-3 top-3 z-[55] flex animate-rise flex-col overflow-hidden rounded-[24px] border border-line bg-surface shadow-[0_30px_70px_-30px_rgb(23_58_40/.7)] sm:inset-x-auto sm:bottom-6 sm:right-6 sm:top-auto sm:h-[min(620px,calc(100vh-3rem))] sm:w-[400px]">
      <header className="flex items-center gap-3 bg-forest-deep px-4 py-3.5 text-cream">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-haldi text-forest-deep"><Icon name="chat" size={19} /></span>
        <div className="min-w-0 flex-1">
          <p className="display text-[17px] leading-tight">ApnaDairy Assistant</p>
          <p className="text-[12.5px] text-cream/70">Quick answers about ApnaDairy</p>
        </div>
        {msgs.length > 0 && <button type="button" onClick={restart} className="rounded-full px-3 py-1.5 text-[12.5px] font-semibold text-cream/80 hover:bg-cream/10 hover:text-cream">New chat</button>}
        <button type="button" onClick={() => onOpenChange(false)} aria-label="Close the assistant" className="rounded-full p-2 text-cream/75 hover:bg-cream/10 hover:text-cream"><Icon name="x" size={18} /></button>
      </header>

      <div ref={list} className="flex-1 space-y-3 overflow-y-auto bg-cream/50 px-4 py-4" aria-live="polite">
        <Bubble role="assistant">
          Assalam o Alaikum! I can explain how ApnaDairy works: milk tests, prices, orders, bids and billing. You can write in English or Urdu.
        </Bubble>
        {msgs.length === 0 && (
          <div className="flex flex-col items-start gap-2 pt-1">
            {starters.map((q) => (
              <button key={q} type="button" onClick={() => ask(q)}
                className="rounded-full border border-forest/25 bg-surface px-3.5 py-1.5 text-left text-[13.5px] font-medium text-forest transition-colors hover:border-forest hover:bg-forest hover:text-cream">
                {q}
              </button>
            ))}
          </div>
        )}
        {msgs.map((m, i) => <Bubble key={i} role={m.role}>{m.role === 'assistant' ? <Rich text={m.content} /> : m.content}</Bubble>)}
        {busy && (
          <div className="flex w-fit items-center gap-1 rounded-[18px] rounded-bl-md bg-surface px-4 py-3.5 shadow-sm" aria-label="The assistant is writing">
            {[0, 1, 2].map((d) => <span key={d} className="h-2 w-2 animate-bounce rounded-full bg-forest/50" style={{ animationDelay: `${d * 0.15}s` }} />)}
          </div>
        )}
        {err && (
          <div className="rounded-2xl bg-[#f8e2dc] px-3.5 py-3 text-[13.5px] text-danger">
            {err}
            {msgs.at(-1)?.role === 'user' && <button type="button" className="ml-2 font-semibold underline" onClick={() => { const last = msgs.at(-1).content; setMsgs(msgs.slice(0, -1)); ask(last) }}>Try again</button>}
          </div>
        )}
      </div>

      <div className="border-t border-line bg-surface px-3 pb-3 pt-3">
        <form onSubmit={(e) => { e.preventDefault(); ask() }} className="flex items-end gap-2">
          <label htmlFor="bot-q" className="sr-only">Your question</label>
          <textarea id="bot-q" ref={input} rows={1} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask() } }}
            placeholder="Type your question" className="input max-h-32 min-h-[44px] flex-1 resize-none py-2.5" />
          <button className="btn-primary h-11 w-11 shrink-0 p-0" disabled={busy || !text.trim()} aria-label="Send"><Icon name="send" size={17} /></button>
        </form>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1">
          <p className="text-[11.5px] text-muted">Answers can be wrong sometimes. Check before you act.</p>
          {person && <button type="button" onClick={talkToPerson} className="text-[13px] font-semibold text-forest hover:underline">Talk to a person</button>}
        </div>
      </div>
    </section>
  )
}

const guessTopic = (q) => {
  const t = q.toLowerCase()
  if (/\b(bill|fee|invoice|subscription)\b/.test(t)) return 'billing'
  if (/(pay|paid|jazzcash|easypaisa|refund|money)/.test(t)) return 'payment'
  if (/(sour|smell|quality|spoil|water|bad milk|taste)/.test(t)) return 'quality'
  if (/(order|deliver|driver|late|code)/.test(t)) return 'order'
  if (/(account|password|login|sign in|document|email|phone number)/.test(t)) return 'account'
  if (/(not working|error|stuck|device|reading|crash|bug|load)/.test(t)) return 'app'
  return 'other'
}

function Bubble({ role, children }) {
  const me = role === 'user'
  return (
    <div className={`flex ${me ? 'justify-end' : ''}`}>
      <div className={`max-w-[88%] whitespace-pre-wrap break-words rounded-[18px] px-4 py-2.5 text-[14px] leading-relaxed ${me ? 'rounded-br-md bg-forest text-cream' : 'rounded-bl-md bg-surface text-ink shadow-sm'}`}>
        {children}
      </div>
    </div>
  )
}

// the assistant writes plain text with numbered steps, dashes and **bold**: show those without any html from the reply
function Rich({ text }) {
  const blocks = []
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.replace(/^#{1,6}\s+/, '').trimEnd()
    const num = line.match(/^\s*(\d+)[.)]\s+(.*)$/)
    const dot = line.match(/^\s*[-*•]\s+(.*)$/)
    const last = blocks.at(-1)
    if (num) { if (last?.type === 'ol') last.items.push(num[2]); else blocks.push({ type: 'ol', start: Number(num[1]), items: [num[2]] }) }
    else if (dot) { if (last?.type === 'ul') last.items.push(dot[1]); else blocks.push({ type: 'ul', items: [dot[1]] }) }
    else if (!line.trim()) blocks.push({ type: 'gap' })
    else if (last?.type === 'p') last.text += `\n${line}`
    else blocks.push({ type: 'p', text: line })
  }
  return (
    <span className="block whitespace-normal">
      {blocks.map((b, i) => b.type === 'ol' ? <ol key={i} start={b.start} className="my-1 list-decimal space-y-1 pl-5">{b.items.map((t, j) => <li key={j}><Inline text={t} /></li>)}</ol>
        : b.type === 'ul' ? <ul key={i} className="my-1 list-disc space-y-1 pl-5">{b.items.map((t, j) => <li key={j}><Inline text={t} /></li>)}</ul>
        : b.type === 'gap' ? null
        : <span key={i} className="my-1 block whitespace-pre-wrap first:mt-0 last:mb-0"><Inline text={b.text} /></span>)}
    </span>
  )
}
function Inline({ text }) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith('**') && part.endsWith('**') && part.length > 4
    ? <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong>
    : <Fragment key={i}>{part.replace(/`/g, '')}</Fragment>))
}
