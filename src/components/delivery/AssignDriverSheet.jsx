import { useState } from 'react'
import Sheet from '../Sheet'
import Alert from '../Alert'
import Icon from '../Icon'
import DriverForm from './DriverForm'
import { useLoad } from '../../lib/useLoad'
import { useUi } from '../../context/UiContext'
import { myDrivers, saveDriver, assignDriver, vehicleText, driverLink, whatsappLink, driverMessage, orderNo, callLink } from '../../lib/delivery'
import { prettyPhone } from '../../lib/validate'
import { qtyText, whatText } from '../../lib/b2b'
import { date } from '../../lib/format'

// pick one of the seller's drivers (or add one), then send them the private link on whatsapp
export default function AssignDriverSheet({ order, sellerId, sellerName, onClose, onDone }) {
  const { toast } = useUi()
  const { data: drivers, error, loading, reload } = useLoad(myDrivers)
  const [pick, setPick] = useState(order.driver_id ?? null)
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [sent, setSent] = useState(null)   // { driver, link } once assigned
  const usable = (drivers ?? []).filter((d) => d.active)

  const assign = async () => {
    const d = usable.find((x) => x.id === pick)
    if (!d) return setErr('Choose a driver.')
    setErr(''); setBusy(true)
    try {
      const token = await assignDriver(order.id, d.id)
      setSent({ driver: d, link: driverLink(token) })
      onDone?.()
    } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  const add = async (f) => {
    await saveDriver(sellerId, f)
    toast(`${f.full_name} added to your drivers.`)
    setAdding(false)
    const list = await myDrivers().catch(() => [])
    const fresh = list.find((x) => x.phone === f.phone)
    if (fresh) setPick(fresh.id)
    reload()
  }

  const message = sent && driverMessage({
    driver: sent.driver.full_name.split(' ')[0], no: orderNo(order.order_no), load: `${qtyText(order.quantity_l, order.requirement?.unit)} ${whatText(order.requirement ?? {})}`,
    seller: sellerName, buyer: order.buyer?.business_name, address: order.delivery_address, city: order.delivery_city, date: date(order.delivery_date), link: sent.link,
  })
  const copy = async () => {
    try { await navigator.clipboard.writeText(sent.link); toast('Link copied.') } catch { toast('Could not copy. Press and hold the link to copy it.', 'error') }
  }

  if (sent) return (
    <Sheet open onClose={onClose} title={`Send the link to ${sent.driver.full_name.split(' ')[0]}`}
      subtitle={`${orderNo(order.order_no)} for ${order.buyer?.business_name}. The link opens a page where the driver marks each step. No login needed.`}
      footer={<button className="btn-secondary" onClick={onClose}>Done</button>}>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <a href={whatsappLink(sent.driver.phone, message)} target="_blank" rel="noreferrer" className="btn-primary h-12 justify-center gap-2 text-[15px]">
          <Icon name="chat" size={18} /> Send on WhatsApp
        </a>
        <div className="flex items-center gap-2 rounded-2xl border border-line bg-cream px-3.5 py-2.5">
          <p className="num min-w-0 flex-1 truncate text-[13px] text-ink/80">{sent.link}</p>
          <button type="button" className="btn-ghost btn-sm shrink-0" onClick={copy}>Copy</button>
        </div>
        <a href={callLink(sent.driver.phone)} className="btn-secondary justify-center gap-2"><Icon name="phone" size={16} /> Call {prettyPhone(sent.driver.phone)}</a>
        <p className="rounded-2xl bg-cream px-4 py-3 text-[13px] leading-relaxed text-muted">
          If the driver has no smartphone, open <b className="text-ink">Track</b> on this order and tap the steps yourself. The buyer gives the driver a 4-digit code when the milk arrives.
        </p>
      </div>
    </Sheet>
  )

  return (
    <Sheet open onClose={onClose} title={order.delivery_step === 'failed' ? 'Send it again' : 'Assign a driver'}
      subtitle={`${orderNo(order.order_no)}: ${qtyText(order.quantity_l, order.requirement?.unit)} to ${order.buyer?.business_name}, ${order.delivery_city}, on ${date(order.delivery_date)}.`}
      footer={adding ? null : <><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={assign} disabled={busy || !pick}>{busy ? 'Assigning…' : 'Assign and get link'}</button></>}>
      <Alert>{error || err}</Alert>
      {adding ? (
        <div className="rounded-2xl border border-line p-4">
          <p className="mb-3 text-[15px] font-semibold">New driver</p>
          <DriverForm id="add-driver" onSave={add} onCancel={() => setAdding(false)} saveLabel="Add driver" />
        </div>
      ) : (
        <>
          {loading && !drivers && <div className="skeleton h-40 rounded-2xl" />}
          {drivers && usable.length === 0 && <p className="rounded-2xl bg-cream px-4 py-3 text-[13.5px] text-muted">You have no active drivers yet. Add the person who will take this order.</p>}
          <div className="grid gap-2" role="radiogroup" aria-label="Driver">
            {usable.map((d) => {
              const on = pick === d.id
              return (
                <button key={d.id} type="button" role="radio" aria-checked={on} onClick={() => setPick(d.id)}
                  className={`flex items-center gap-3 rounded-2xl border-[1.5px] px-4 py-3 text-left transition-colors ${on ? 'border-forest bg-mint-soft' : 'border-line bg-white hover:border-[#cdbd98]'}`}>
                  <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${on ? 'bg-forest text-cream' : 'bg-cream-2 text-forest'}`}><Icon name="truck" size={18} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold">{d.full_name}</span>
                    <span className="block text-[13px] text-muted">{vehicleText(d)} · {prettyPhone(d.phone)}</span>
                  </span>
                  {d.busy > 0 && <span className="shrink-0 rounded-full bg-haldi-soft px-2 py-0.5 text-[11.5px] font-semibold text-amber">On {d.busy} delivery</span>}
                </button>
              )
            })}
          </div>
          <button type="button" className="mt-3 inline-flex items-center gap-1.5 text-[14px] font-semibold text-forest hover:underline" onClick={() => setAdding(true)}>
            <Icon name="plus" size={16} /> Add a driver
          </button>
        </>
      )}
    </Sheet>
  )
}
