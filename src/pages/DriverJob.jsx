import { useState } from 'react'
import { useParams } from 'react-router-dom'
import Logo from '../components/Logo'
import Icon from '../components/Icon'
import Alert from '../components/Alert'
import DeliveryTimeline from '../components/DeliveryTimeline'
import { useLoad } from '../lib/useLoad'
import { driverJob, driverUpdate, hereNow, FAIL_REASONS, callLink, whatsappLink, mapsSearch, mapsAt, stepShort } from '../lib/delivery'
import { milkLabel, productLabel, qualityLabel, qtyText } from '../lib/b2b'
import { prettyPhone } from '../lib/validate'
import { date, dateTime } from '../lib/format'

// the driver's page: opened from the whatsapp link, no login. big buttons, one step at a time, with urdu under each.
export default function DriverJob() {
  const { token } = useParams()
  const [tick, setTick] = useState(0)
  const { data: j, error, loading } = useLoad(() => driverJob(token), [token, tick])
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [code, setCode] = useState('')
  const [failing, setFailing] = useState(false)
  const [reason, setReason] = useState('')
  const [other, setOther] = useState('')

  const act = async (step, extra = {}) => {
    setBusy(step); setErr('')
    try {
      // where the phone is, for arrived and delivered (only if the driver allows it)
      const at = step === 'arrived' || step === 'delivered' ? await hereNow() : {}
      const msg = await driverUpdate(token, step, { ...extra, ...at })
      if (msg) { setErr(msg); setCode('') } else { setFailing(false); setTick((n) => n + 1) }
    } catch (e) { setErr(e.message) }
    setBusy('')
  }
  const fail = () => {
    const why = reason === 'other' ? other.trim() : reason
    if (why.length < 3) return setErr('Choose or write why it could not be delivered.')
    act('failed', { reason: why })
  }

  const load = j && `${qtyText(j.qty, j.unit)} ${j.product === 'milk' ? milkLabel[j.milk_type]?.toLowerCase() : productLabel[j.product]?.toLowerCase()}`
  const doneAt = j?.events?.findLast?.((e) => e.step === 'delivered')?.at
  return (
    <div className="min-h-svh bg-cream">
      <header className="bg-forest-deep px-5 pb-6 pt-5 text-cream">
        <div className="mx-auto max-w-md">
          <Logo light />
          <p className="mt-5 text-[13px] text-cream/70">Delivery {j?.order_no ?? ''}</p>
          <h1 className="display text-[28px] leading-tight">{j ? stepShort(j.step, 'deliver') : loading ? 'Opening…' : 'Link not active'}</h1>
          {j?.driver && <p className="mt-1 text-[14px] text-cream/80">{j.driver} · {j.vehicle}</p>}
        </div>
      </header>

      <main className="mx-auto grid max-w-md grid-cols-[minmax(0,1fr)] gap-4 px-4 py-5">
        {error && <div className="panel p-5"><Alert>{error}</Alert><p className="text-[14px] text-muted">The seller may have given this delivery to another driver. Ask them to send you the link again on WhatsApp.</p></div>}
        {!j && !error && <div className="skeleton h-64 rounded-[24px]" />}
        {j && (
          <>
            <section className="panel p-5">
              <p className="text-[12.5px] font-semibold uppercase tracking-wide text-muted">Load</p>
              <p className="display mt-1 text-[24px] text-forest-deep">{load}</p>
              <p className="text-[14px] text-muted">{j.product === 'milk' && j.grade ? `${qualityLabel[j.grade]} grade · ` : ''}deliver on {date(j.delivery_date)}</p>
            </section>

            <Place title="Pick up from" urdu="یہاں سے اٹھائیں" p={j.pickup} />
            <Place title="Deliver to" urdu="یہاں پہنچائیں" p={j.drop} order={j.order_no} />

            {/* the one thing to do now */}
            {j.status === 'delivered' ? (
              <section className="rounded-[24px] bg-mint-soft p-5 text-center">
                <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-forest text-cream"><Icon name="check" size={28} /></span>
                <p className="display mt-3 text-[22px] text-forest-deep">Delivered. Thank you!</p>
                <p className="text-[14px] text-forest">{doneAt ? dateTime(doneAt) : ''} · شکریہ</p>
              </section>
            ) : failing ? (
              <section className="panel grid gap-3 p-5">
                <p className="text-[16px] font-semibold">Why could it not be delivered? <span className="block text-[14px] font-normal text-muted" dir="rtl" lang="ur">کیوں ڈیلیور نہیں ہو سکا؟</span></p>
                <div className="grid gap-2">
                  {[...FAIL_REASONS, 'other'].map((r) => (
                    <button key={r} type="button" onClick={() => setReason(r)} aria-pressed={reason === r}
                      className={`rounded-2xl border-[1.5px] px-4 py-3 text-left text-[15px] font-medium ${reason === r ? 'border-forest bg-mint-soft text-forest' : 'border-line bg-white'}`}>
                      {r === 'other' ? 'Something else' : r}
                    </button>
                  ))}
                </div>
                {reason === 'other' && <input className="input" maxLength={200} value={other} onChange={(e) => setOther(e.target.value)} placeholder="What happened?" aria-label="What happened?" />}
                <Alert>{err}</Alert>
                <button type="button" className="btn-danger h-14 justify-center text-[16px]" disabled={!!busy} onClick={fail}>{busy ? 'Saving…' : 'Not delivered, going back'}</button>
                <button type="button" className="btn-ghost justify-center" onClick={() => { setFailing(false); setErr('') }}>Back</button>
              </section>
            ) : (
              <section className="panel grid gap-3 p-5">
                <Alert>{err}</Alert>
                {j.step === 'assigned' && <Big busy={busy === 'picked_up'} onClick={() => act('picked_up')} label="I picked it up" urdu="مال اٹھا لیا" />}
                {(j.step === 'assigned' || j.step === 'picked_up') && (
                  <Big busy={busy === 'arrived'} onClick={() => act('arrived')} label="I have arrived" urdu="میں پہنچ گیا ہوں" secondary={j.step === 'assigned'} />
                )}
                {(j.step === 'picked_up' || j.step === 'arrived') && (
                  <form onSubmit={(e) => { e.preventDefault(); if (!/^\d{4}$/.test(code)) return setErr('Enter the 4-digit code from the buyer.'); act('delivered', { code }) }}
                    className={`grid gap-3 ${j.step === 'picked_up' ? 'border-t border-line pt-4' : ''}`}>
                    <label htmlFor="code" className="text-[15px] font-semibold">Buyer’s 4-digit code
                      <span className="block text-[13.5px] font-normal text-muted">Ask for it after they check the {j.product === 'milk' ? 'milk' : 'order'}. <span dir="rtl" lang="ur">خریدار سے کوڈ لیں</span></span></label>
                    <input id="code" className="input num h-16 w-full min-w-0 text-center text-[32px] font-bold tracking-[0.5em]" inputMode="numeric" autoComplete="one-time-code"
                      maxLength={4} placeholder="0000" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))} />
                    <Big busy={busy === 'delivered'} label="Delivered" urdu="ڈیلیور ہو گیا" submit />
                  </form>
                )}
                <button type="button" className="btn-ghost justify-center text-danger" onClick={() => { setFailing(true); setReason(''); setErr('') }}>
                  Could not deliver <span className="ml-1 text-[13px]" dir="rtl" lang="ur">ڈیلیور نہیں ہو سکا</span>
                </button>
                <p className="text-center text-[12px] text-muted">Your location is saved when you arrive and deliver, if your phone allows it.</p>
              </section>
            )}

            <section className="panel p-5">
              <p className="mb-4 text-[12.5px] font-semibold uppercase tracking-wide text-muted">Steps</p>
              <DeliveryTimeline t={{ ...j, method: 'deliver', seller: j.pickup, events: j.events.map((e) => ({ ...e, driver: null })) }} />
            </section>
            <p className="pb-6 text-center text-[12px] text-muted">ApnaDairy · Keep this link private</p>
          </>
        )}
      </main>
    </div>
  )
}

function Big({ label, urdu, onClick, busy, secondary, submit }) {
  return (
    <button type={submit ? 'submit' : 'button'} onClick={onClick} disabled={busy}
      className={`${secondary ? 'btn-secondary' : 'btn-primary'} h-16 w-full flex-col justify-center gap-0 text-[17px]`}>
      <span>{busy ? 'Saving…' : label}</span>
      {!busy && <span className="text-[13px] font-normal opacity-80" dir="rtl" lang="ur">{urdu}</span>}
    </button>
  )
}

function Place({ title, urdu, p, order }) {
  if (!p) return null
  return (
    <section className="panel p-5">
      <p className="text-[12.5px] font-semibold uppercase tracking-wide text-muted">{title} <span className="ml-1 normal-case tracking-normal" dir="rtl" lang="ur">{urdu}</span></p>
      <p className="mt-1 text-[17px] font-semibold">{p.name}</p>
      {p.contact && <p className="text-[14px] text-ink/80">{p.contact}</p>}
      <p className="text-[14px] text-muted">{[p.address, p.city].filter(Boolean).join(', ')}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {p.phone && <a href={callLink(p.phone)} className="btn-secondary btn-sm gap-1.5"><Icon name="phone" size={15} /> {prettyPhone(p.phone)}</a>}
        {p.phone && order && <a href={whatsappLink(p.phone, `Assalam o Alaikum, I am bringing your ApnaDairy order ${order}.`)} target="_blank" rel="noreferrer" className="btn-secondary btn-sm gap-1.5"><Icon name="chat" size={15} /> WhatsApp</a>}
        <a href={p.lat != null && p.lng != null ? mapsAt(p.lat, p.lng) : mapsSearch(p.name, p.address, p.city)} target="_blank" rel="noreferrer" className="btn-secondary btn-sm gap-1.5">
          <Icon name="arrow" size={15} /> Maps
        </a>
      </div>
    </section>
  )
}
