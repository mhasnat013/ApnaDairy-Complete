import { useState } from 'react'
import Sheet from '../Sheet'
import Alert from '../Alert'
import Icon from '../Icon'
import Badge from '../Badge'
import DeliveryTimeline from '../DeliveryTimeline'
import { useLoad } from '../../lib/useLoad'
import { useUi } from '../../context/UiContext'
import { orderTracking, sellerStep, stepShort, METHOD, FAIL_REASONS, whatsappLink, callLink, mapsSearch, driverLink, driverMessage } from '../../lib/delivery'
import { qtyText, whatText } from '../../lib/b2b'
import { prettyPhone } from '../../lib/validate'
import { date } from '../../lib/format'

const tone = { confirmed: 'blue', packed: 'amber', ready: 'amber', assigned: 'amber', picked_up: 'amber', arrived: 'amber', failed: 'red', delivered: 'green', cancelled: 'grey' }

// an order's tracking for the business, the seller and apnadairy. the seller also moves it along from here.
export default function TrackSheet({ order, viewer, sellerName, onClose, onChanged, onAssign, onDeliver, onCancel, onReceived }) {
  const { toast } = useUi()
  const [tick, setTick] = useState(0)
  const { data: t, error } = useLoad(() => orderTracking(order.id), [order.id, tick])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [failing, setFailing] = useState(false)
  const [reason, setReason] = useState('')
  const [other, setOther] = useState('')
  const refresh = () => { setTick((n) => n + 1); onChanged?.() }
  const seller = viewer === 'seller'
  const load = `${qtyText(order.quantity_l, order.requirement?.unit)} ${whatText(order.requirement ?? {})}`

  const step = async (s, why) => {
    setBusy(true); setErr('')
    try {
      await sellerStep(order.id, s, why)
      toast(s === 'failed' ? 'Marked as not delivered. Send it again or cancel the order.' : s === 'picked_up' ? 'Marked as out for delivery.' : 'Marked as arrived.')
      setFailing(false); refresh()
    } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  const fail = () => {
    const why = reason === 'other' ? other.trim() : reason
    if (why.length < 3) return setErr('Choose or write why it could not be delivered.')
    step('failed', why)
  }
  const message = t?.link && t.driver && driverMessage({
    driver: t.driver.name.split(' ')[0], no: t.order_no, load, seller: sellerName, buyer: order.buyer?.business_name,
    address: order.delivery_address, city: order.delivery_city, date: date(order.delivery_date), link: driverLink(t.link),
  })
  const copy = async () => {
    try { await navigator.clipboard.writeText(driverLink(t.link)); toast('Link copied.') } catch { toast('Could not copy the link.', 'error') }
  }

  const live = t?.status === 'dispatched'
  const deliver = t?.method !== 'collect'
  return (
    <Sheet open onClose={onClose} wide title={t ? `Track ${t.order_no}` : 'Track order'}
      subtitle={`${load} · ${viewer === 'business' ? `from ${order.center?.center_name ?? t?.seller?.name ?? ''}` : `for ${order.buyer?.business_name ?? ''}`}`}
      footer={<button className="btn-secondary" onClick={onClose}>Close</button>}>
      <Alert>{error || err}</Alert>
      {!t && !error && <div className="skeleton h-72 rounded-2xl" />}
      {t && (
        <div className="grid gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={tone[t.step]}>{stepShort(t.step, t.method)}</Badge>
            <span className="text-[13.5px] text-muted">{METHOD[t.method]?.short} · due {date(t.delivery_date)}</span>
            {t.late && <Badge tone="red">Late</Badge>}
          </div>

          {viewer === 'business' && order.code && ['confirmed', 'dispatched'].includes(order.status) && (
            <div className="flex items-center justify-between gap-4 rounded-2xl bg-haldi-soft px-4 py-3">
              <p className="text-[13.5px] text-ink/80">Your delivery code. Give it {deliver ? 'to the driver' : 'at the shop'} only once you have checked the order.</p>
              <span className="num text-[24px] font-bold tracking-[0.25em] text-forest-deep">{order.code}</span>
            </div>
          )}

          {!deliver && viewer !== 'seller' && (
            <div className="rounded-2xl border border-line px-4 py-3.5">
              <p className="text-[12.5px] text-muted">Collect from</p>
              <p className="text-[15px] font-semibold">{t.seller?.name}</p>
              <p className="text-[13.5px] text-ink/80">{[t.seller?.address, t.seller?.city].filter(Boolean).join(', ')}</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {t.seller?.phone && <a href={callLink(t.seller.phone)} className="btn-secondary btn-sm gap-1.5"><Icon name="phone" size={15} /> {prettyPhone(t.seller.phone)}</a>}
                <a href={mapsSearch(t.seller?.name, t.seller?.address, t.seller?.city)} target="_blank" rel="noreferrer" className="btn-secondary btn-sm">Open in Maps ↗</a>
              </div>
            </div>
          )}

          {t.driver && (
            <div className="rounded-2xl border border-line px-4 py-3.5">
              <div className="flex items-center gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-forest text-cream"><Icon name="truck" size={19} /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-[12.5px] text-muted">Driver</p>
                  <p className="text-[15px] font-semibold">{t.driver.name}</p>
                  <p className="text-[13px] text-muted">{t.driver.vehicle} · {prettyPhone(t.driver.phone)}</p>
                </div>
              </div>
              {(live || seller) && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <a href={callLink(t.driver.phone)} className="btn-secondary btn-sm gap-1.5"><Icon name="phone" size={15} /> Call</a>
                  {seller && message
                    ? <a href={whatsappLink(t.driver.phone, message)} target="_blank" rel="noreferrer" className="btn-secondary btn-sm gap-1.5"><Icon name="chat" size={15} /> Send link again</a>
                    : <a href={whatsappLink(t.driver.phone, `Assalam o Alaikum. About ApnaDairy order ${t.order_no}:`)} target="_blank" rel="noreferrer" className="btn-secondary btn-sm gap-1.5"><Icon name="chat" size={15} /> WhatsApp</a>}
                  {seller && t.link && <button type="button" className="btn-ghost btn-sm" onClick={copy}>Copy link</button>}
                </div>
              )}
            </div>
          )}

          {t.step === 'failed' && <p className="rounded-2xl bg-[#f8e2dc] px-4 py-3 text-[13.5px] text-danger"><b>Not delivered:</b> {t.fail_reason}. {seller ? 'Send it again with a driver, or cancel the order.' : 'The seller will send it again or contact you.'}</p>}

          <div className="rounded-2xl border border-line px-4 pb-1 pt-4">
            <DeliveryTimeline t={t} />
          </div>

          {/* the seller moves the order along; these are the same steps the driver taps on their link */}
          {seller && live && (
            failing ? (
              <div className="grid gap-3 rounded-2xl border border-danger/40 p-4">
                <p className="text-[15px] font-semibold">Why could it not be delivered?</p>
                <div className="flex flex-wrap gap-2">
                  {[...FAIL_REASONS, 'other'].map((r) => (
                    <button key={r} type="button" onClick={() => setReason(r)} aria-pressed={reason === r}
                      className={`rounded-full border px-3.5 py-1.5 text-[13.5px] font-medium ${reason === r ? 'border-forest bg-forest text-cream' : 'border-line bg-white hover:border-forest'}`}>
                      {r === 'other' ? 'Something else' : r}
                    </button>
                  ))}
                </div>
                {reason === 'other' && <input className="input" maxLength={200} value={other} onChange={(e) => setOther(e.target.value)} placeholder="What happened?" aria-label="What happened?" />}
                <div className="flex justify-end gap-2">
                  <button type="button" className="btn-secondary btn-sm" onClick={() => setFailing(false)}>Back</button>
                  <button type="button" className="btn-danger btn-sm" disabled={busy} onClick={fail}>Mark not delivered</button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {!deliver && <button className="btn-primary" onClick={onDeliver}>Collected: enter code</button>}
                {deliver && t.step === 'packed' && <button className="btn-primary" onClick={onAssign}>Assign a driver</button>}
                {deliver && t.step === 'failed' && <><button className="btn-primary" onClick={onAssign}>Send it again</button><button className="btn-danger" onClick={onCancel}>Cancel order</button></>}
                {deliver && t.step === 'assigned' && <button className="btn-primary" disabled={busy} onClick={() => step('picked_up')}>Mark picked up</button>}
                {deliver && t.step === 'picked_up' && <button className="btn-primary" disabled={busy} onClick={() => step('arrived')}>Mark arrived</button>}
                {deliver && ['picked_up', 'arrived'].includes(t.step) && <button className={t.step === 'arrived' ? 'btn-primary' : 'btn-secondary'} onClick={onDeliver}>Delivered: enter code</button>}
                {deliver && t.step === 'assigned' && <button className="btn-secondary" onClick={onAssign}>Change driver</button>}
                {deliver && ['assigned', 'picked_up', 'arrived'].includes(t.step) && <button className="btn-ghost text-danger" onClick={() => { setFailing(true); setReason(''); setErr('') }}>Could not deliver</button>}
              </div>
            )
          )}
          {viewer === 'business' && live && onReceived && (
            <button className="btn-primary w-fit" onClick={onReceived}>{deliver ? 'I received it' : 'I collected it'}</button>
          )}
        </div>
      )}
    </Sheet>
  )
}
