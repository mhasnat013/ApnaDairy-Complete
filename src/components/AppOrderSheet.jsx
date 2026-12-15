import { useCallback, useEffect, useState } from 'react'
import { useUi } from '../context/UiContext'
import { findRider, orderLive, orderOffers, pickRider, riderStepLabel, signedUrl, suggestFare, vehicleLabel } from '../lib/riders'
import { rs, relative } from '../lib/format'
import Sheet from './Sheet'
import LiveMap from './LiveMap'
import ChatThread from './ChatThread'
import Icon from './Icon'

const payLabel = { cod: 'Cash on delivery', bank_transfer: 'Bank transfer' }

function RiderPhoto({ path, name, size = 48 }) {
  const [url, setUrl] = useState(null)
  useEffect(() => { let on = true; signedUrl('rider-docs', path).then((u) => on && setUrl(u)).catch(() => {}); return () => { on = false } }, [path])
  return url
    ? <img src={url} alt="" onError={() => setUrl(null)} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
    : <span className="grid shrink-0 place-items-center rounded-full bg-haldi-soft font-semibold text-forest-deep" style={{ width: size, height: size }}>{(name ?? '?').charAt(0)}</span>
}

// one app order: find a rider (riders offer a fare, the shop picks one), follow the rider on the map, chat with the customer
export default function AppOrderSheet({ order, center, onClose, onChanged }) {
  const { toast } = useUi()
  const [live, setLive] = useState(null)
  const [offers, setOffers] = useState(null)
  const [fare, setFare] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('delivery')
  const [receipt, setReceipt] = useState(null)
  const open = !!order
  const delivery = order?.delivery_type === 'delivery'

  const load = useCallback(async () => {
    if (!order) return
    try {
      const l = await orderLive(order.id)
      setLive(l)
      if (l.delivery_type === 'delivery' && !l.rider && ['pending', 'preparing'].includes(l.status)) setOffers(await orderOffers(order.id))
      else setOffers(null)
      setError('')
    } catch (e) { setError(e.message) }
  }, [order])

  useEffect(() => {
    if (!order) return undefined
    setLive(null); setOffers(null); setTab('delivery'); setError('')
    setFare(String(suggestFare({ lat: center?.latitude, lng: center?.longitude }, { lat: order.customer_lat, lng: order.customer_lng })))
    load()
    const t = setInterval(load, 8000)
    return () => clearInterval(t)
  }, [order, center, load])

  useEffect(() => {
    setReceipt(null)
    if (order?.payment_receipt_path) signedUrl('payment-receipts', order.payment_receipt_path).then(setReceipt).catch(() => {})
  }, [order])

  const post = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      await findRider(order.id, Number(fare))
      toast('Riders in your city were told. Their fare offers appear here.')
      await load(); onChanged?.()
    } catch (err) { toast(err.message, 'error') }
    setBusy(false)
  }

  const pick = async (o) => {
    setBusy(true)
    try {
      await pickRider(o.id)
      toast(`${o.name} will bring this order for ${rs(o.fare)}. The customer and the rider were told.`)
      await load(); onChanged?.()
    } catch (err) { toast(err.message, 'error') }
    setBusy(false)
  }

  const job = offers?.job ?? live?.job
  const rider = live?.rider
  const finished = ['delivered', 'cancelled'].includes(live?.status ?? order?.status)

  return (
    <Sheet open={open} onClose={onClose} wide
      title={order ? order.customer_name ?? 'App order' : ''}
      subtitle={order ? `${rs(order.total_amount)}${(live?.delivery_fee ?? order.delivery_fee) != null ? ` + ${rs(live?.delivery_fee ?? order.delivery_fee)} delivery` : ''} · ${delivery ? 'Delivery' : 'Pickup at your shop'}` : ''}>
      {order && (
        <>
          <div className="mb-4 flex gap-1 rounded-full bg-cream p-1 text-[14px] font-semibold">
            {[['delivery', delivery ? 'Delivery' : 'Order'], ['chat', 'Chat with customer']].map(([k, l]) => (
              <button key={k} onClick={() => setTab(k)} className={`flex-1 rounded-full px-3 py-2 ${tab === k ? 'bg-surface shadow-sm' : 'text-muted'}`}>{l}</button>
            ))}
          </div>
          {error && <p className="mb-3 rounded-2xl bg-[#f8e2dc] px-4 py-2.5 text-[13.5px] text-danger">{error}</p>}

          {tab === 'chat' ? (
            <ChatThread orderId={order.id} closed={finished} />
          ) : (
            <div className="grid gap-4">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-2xl bg-cream px-4 py-3 text-[13.5px]">
                <div><dt className="text-[12px] text-muted">Phone</dt><dd className="num font-medium">{order.customer_phone ? <a className="text-forest hover:underline" href={`tel:${order.customer_phone}`}>{order.customer_phone}</a> : 'Not given'}</dd></div>
                <div><dt className="text-[12px] text-muted">Payment</dt><dd className="font-medium">{payLabel[order.payment_method] ?? 'Cash on delivery'}</dd></div>
                <div className="col-span-2"><dt className="text-[12px] text-muted">{delivery ? 'Deliver to' : 'Pickup'}</dt><dd className="font-medium">{delivery ? order.delivery_address : 'The customer collects it from your shop and gives you their 4-digit code.'}</dd></div>
                {order.note && <div className="col-span-2"><dt className="text-[12px] text-muted">Note from the customer</dt><dd>{order.note}</dd></div>}
              </dl>
              {order.payment_method === 'bank_transfer' && (
                <div className="rounded-2xl border border-line p-3 text-[13.5px]">
                  <p className="font-semibold">Bank transfer screenshot</p>
                  {receipt ? <a href={receipt} target="_blank" rel="noreferrer"><img src={receipt} alt="Payment screenshot" className="mt-2 max-h-64 rounded-xl border border-line object-contain" /></a>
                    : <p className="mt-1 text-muted">Not sent yet. Check your bank before you send the order.</p>}
                </div>
              )}

              {delivery && !finished && !rider && (!job || job.status === 'cancelled') && (
                <form onSubmit={post} className="rounded-2xl border border-line p-4">
                  <p className="font-semibold">Find a rider</p>
                  <p className="mt-1 text-[13.5px] text-muted">Approved riders in {center?.city ?? 'your city'} who are online see this order and offer their fare. You pick one. The customer pays that fare with the order.</p>
                  <label className="mt-3 block text-[13px] font-semibold" htmlFor="fare">Fare you suggest (Rs)</label>
                  <div className="mt-1 flex gap-2">
                    <input id="fare" className="input num w-32" inputMode="numeric" value={fare} onChange={(e) => setFare(e.target.value.replace(/\D/g, ''))} />
                    <button className="btn-primary flex-1" disabled={busy || !(Number(fare) >= 30)}><Icon name="truck" size={18} />Post to riders</button>
                  </div>
                </form>
              )}

              {delivery && !finished && !rider && job?.status === 'open' && (
                <div className="rounded-2xl border border-line p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold">Fare offers</p>
                    <span className="text-[12.5px] text-muted">You suggested {rs(job.suggested_fare)}</span>
                  </div>
                  {!offers && <div className="skeleton mt-3 h-16 rounded-2xl" />}
                  {offers?.offers?.length === 0 && <p className="mt-2 text-[13.5px] text-muted">Waiting for riders to offer. This updates by itself.</p>}
                  <ul className="mt-3 grid gap-2">
                    {offers?.offers?.filter((o) => o.status === 'offered').map((o) => (
                      <li key={o.id} className="flex items-center gap-3 rounded-2xl bg-cream px-3 py-2.5">
                        <RiderPhoto path={o.photo_path} name={o.name} size={42} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold">{o.name}</p>
                          <p className="text-[12.5px] text-muted">{vehicleLabel[o.vehicle_type] ?? 'Vehicle'} {o.vehicle_plate ?? ''} · {o.deliveries} deliveries{o.rating ? ` · ${o.rating}★` : ''}{o.eta_min ? ` · ${o.eta_min} min` : ''}</p>
                        </div>
                        <p className="num shrink-0 font-bold">{rs(o.fare)}</p>
                        <button className="btn-primary btn-sm shrink-0" disabled={busy} onClick={() => pick(o)}>Pick</button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {rider && (
                <div className="rounded-2xl border border-line p-4">
                  <div className="flex items-center gap-3">
                    <RiderPhoto path={rider.photo_path} name={rider.name} />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{rider.name}</p>
                      <p className="text-[12.5px] text-muted">{vehicleLabel[rider.vehicle_type] ?? 'Vehicle'} {rider.vehicle_plate ?? ''}{live?.delivery_fee != null ? ` · fare ${rs(live.delivery_fee)}` : ''}</p>
                    </div>
                    {rider.phone && <a className="btn-secondary btn-sm" href={`tel:${rider.phone}`}><Icon name="phone" size={16} />Call</a>}
                  </div>
                  <p className="mt-3 text-[13.5px] font-semibold text-forest">{live?.status === 'delivered' ? 'Delivered' : live?.status === 'cancelled' ? 'Cancelled' : riderStepLabel[live?.rider_step] ?? 'On the way'}</p>
                  {rider.location_at && <p className="text-[12.5px] text-muted">Location updated {relative(rider.location_at)}</p>}
                </div>
              )}

              {delivery && live && (
                <LiveMap
                  shop={live.shop?.lat != null ? { lat: live.shop.lat, lng: live.shop.lng, label: live.shop.name } : null}
                  customer={live.customer?.lat != null ? { lat: live.customer.lat, lng: live.customer.lng, label: live.customer.name ?? 'Customer' } : null}
                  rider={rider?.lat != null ? { lat: rider.lat, lng: rider.lng, label: rider.name } : null}
                />
              )}
              {delivery && live && live.customer?.lat == null && <p className="text-[12.5px] text-muted">The customer did not share a map location. Use the address above.</p>}
            </div>
          )}
        </>
      )}
    </Sheet>
  )
}
