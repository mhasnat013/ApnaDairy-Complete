// One shop order, in full: customer, items, Foodpanda-style timeline, payment
// (method + bank-transfer receipt screenshot), live rider position and the
// manager's next step, the live map and the 3-way order chat. Payment and rider data only show when the order
// carries them — the web shop_orders row has no payment columns yet (see
// supabase/46, staged, not applied), and no rider or ride id until the
// mirror carries one, so neither is faked: the rider section reads the live
// endpoint only when the order has a ride_id (see src/lib/rider.js).
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useLoad } from '../../lib/useLoad'
import { useAuth } from '../../context/AuthContext'
import { useUi } from '../../context/UiContext'
import {
  myCenter, orderStatusLabel, orderTone, nextOrderStep, shopOrderById,
  updateShopOrder, paymentMethodLabel, timeOf,
} from '../../lib/center'
import { fetchRideLive, riderApiConfigured } from '../../lib/rider'
import { rs, date, relative, cap } from '../../lib/format'
import PageHeader from '../../components/PageHeader'
import Badge from '../../components/Badge'
import Alert from '../../components/Alert'
import Icon from '../../components/Icon'
import EmptyState from '../../components/EmptyState'
import DeliverySheet from '../../components/DeliverySheet'
import ShopOrderTimeline from '../../components/ShopOrderTimeline'
import LiveMap from '../../components/LiveMap'
import ChatPanel from '../../components/ChatPanel'
import { fetchOrderChat, sendOrderChat } from '../../lib/chat'

const point = (lat, lng, label) => (lat != null && lng != null && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) ? { lat: Number(lat), lng: Number(lng), label } : null)
const qtyText = (i) => `${Number(i.quantity)} ${i.unit === 'litre' ? 'L' : i.unit === 'kg' || Number(i.quantity) === 1 ? i.unit : `${i.unit}s`}`
const paymentTone = (m) => (m === 'jazzcash' || m === 'bank_transfer' ? 'amber' : 'grey')

export default function ShopOrderDetail() {
  const { id } = useParams()
  const { toast, confirm } = useUi()
  const { profile } = useAuth()
  const order = useLoad(() => shopOrderById(id), [id])
  const { data: center } = useLoad(() => myCenter(profile.id), [profile.id])
  const [busy, setBusy] = useState(false)
  const [delivering, setDelivering] = useState(false)
  const [proofOpen, setProofOpen] = useState(false)
  const o = order.data

  const move = async (status) => {
    if (!o) return
    if (status === 'cancelled') {
      const ok = await confirm({ title: 'Cancel this order?', body: `${o.customer_name}’s order of ${rs(o.total_amount)}. The milk goes back into your stock.`, confirmLabel: 'Cancel order', danger: true, cancelLabel: 'Keep order' })
      if (!ok) return
    }
    // app orders are delivered with the customer's code
    if (status === 'delivered') return setDelivering(true)
    setBusy(true)
    try { await updateShopOrder(o.id, status); toast(status === 'cancelled' ? 'Order cancelled.' : `${o.customer_name}: ${orderStatusLabel[status].toLowerCase()}.`); await order.reload() } catch (e) { toast(e.message, 'error') }
    setBusy(false)
  }

  if (order.loading) {
    return (
      <>
        <PageHeader title="Shop order" description="Loading the order…" />
        <div className="skeleton h-64 rounded-[22px]" />
      </>
    )
  }
  if (order.error || !o) {
    return (
      <>
        <Link to="/manager/orders" className="text-[13.5px] font-semibold text-forest hover:underline">← Back to shop orders</Link>
        <div className="mt-4"><Alert>{order.error}</Alert></div>
        {!order.error && <div className="panel"><EmptyState title="Order not found">It may belong to another shop, or the link is wrong.</EmptyState></div>}
      </>
    )
  }

  const method = o.payment_method ?? null
  const proof = o.payment_proof_url ?? null
  const next = nextOrderStep[o.status]

  return (
    <>
      <Link to="/manager/orders" className="text-[13.5px] font-semibold text-forest hover:underline">← Back to shop orders</Link>
      <div className="mt-2">
        <PageHeader title={`Order for ${o.customer_name}`} description={`${date(o.created_at)} · ${timeOf(o.created_at)} (${relative(o.created_at)}) · ${o.channel === 'app' ? 'App order' : 'Walk-in sale'} · ${rs(o.total_amount)}`} />
      </div>
      <Alert>{order.error}</Alert>

      <DeliverySheet key={delivering ? o.id : 'closed'} order={delivering ? o : null} kind="shop" demo={center?.is_demo}
        title={`Deliver to ${o.customer_name}`} subtitle={`${rs(o.total_amount)} · ${o.delivery_address ?? ''}`}
        submit={(code) => updateShopOrder(o.id, 'delivered', code)}
        onClose={() => setDelivering(false)} onDone={() => { toast(`${o.customer_name}: delivered.`); order.reload() }} />

      <div className={`grid gap-4 lg:grid-cols-[1fr_340px] ${busy ? 'pointer-events-none opacity-60' : ''}`}>
        <div className="grid gap-4">
          <section className="panel">
            <h2 className="text-[15px] font-semibold">Items</h2>
            <table className="table mt-3">
              <thead><tr><th>Item</th><th className="text-right">Qty</th><th className="text-right">Price</th><th className="text-right">Total</th></tr></thead>
              <tbody>
                {o.items.map((i) => (
                  <tr key={i.id}>
                    <td><p className="font-semibold">{i.name}</p><p className="text-[12.5px] capitalize text-muted">{i.category}</p></td>
                    <td className="num text-right">{qtyText(i)}</td>
                    <td className="num text-right">{rs(i.unit_price)}</td>
                    <td className="num text-right font-semibold">{rs(i.line_total)}</td>
                  </tr>
                ))}
                <tr>
                  <td colSpan={3} className="text-right font-semibold">Total</td>
                  <td className="num text-right font-bold">{rs(o.total_amount)}</td>
                </tr>
              </tbody>
            </table>
          </section>

          <section className="panel">
            <h2 className="text-[15px] font-semibold">Delivery progress</h2>
            <div className="mt-4"><ShopOrderTimeline order={o} /></div>
          </section>

          <section className="panel">
            <h2 className="text-[15px] font-semibold">Order chat</h2>
            <p className="mt-1 text-[13px] text-muted">You, {o.customer_name} and the rider in one thread while this order is being delivered.</p>
            <div className="mt-4">
              <ChatPanel
                closed={o.status === 'delivered' || o.status === 'cancelled'}
                closedText={o.status === 'delivered'
                  ? 'Delivered — this chat closed with the delivery and its messages were cleared.'
                  : 'This order was cancelled, so its chat is closed.'}
                emptyText="No messages yet. Say hello to the customer and rider here."
                load={() => fetchOrderChat(o.id)}
                send={(text) => sendOrderChat(o.id, text)} />
            </div>
          </section>
        </div>

        <div className="grid gap-4">
          <section className="panel">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-[15px] font-semibold">Customer</h2>
              <Badge tone={orderTone[o.status]}>{orderStatusLabel[o.status]}</Badge>
            </div>
            <dl className="mt-3 grid gap-2 text-[14px]">
              <div><dt className="text-[12px] text-muted">Name</dt><dd className="font-semibold">{o.customer_name}</dd></div>
              {o.customer_phone && <div><dt className="text-[12px] text-muted">Phone</dt><dd><a className="num font-semibold text-forest hover:underline" href={`tel:${o.customer_phone}`}>{o.customer_phone}</a></dd></div>}
              {o.delivery_address && <div><dt className="text-[12px] text-muted">Delivery address</dt><dd>{o.delivery_address}</dd></div>}
              <div><dt className="text-[12px] text-muted">Channel</dt><dd>{o.channel === 'app' ? 'ApnaDairy app' : 'Walk-in sale'}</dd></div>
            </dl>
          </section>

          <section className="panel">
            <h2 className="text-[15px] font-semibold">Payment</h2>
            <p className="mt-3"><Badge tone={paymentTone(method)}>{method ? paymentMethodLabel(method) : 'Not recorded'}</Badge></p>
            {method === 'cod' && <p className="mt-3 text-[13.5px] text-muted">Cash on delivery — the customer pays in cash when the order arrives. No screenshot needed.</p>}
            {(method === 'jazzcash' || method === 'bank_transfer') && <p className="mt-2"><Badge tone="amber">Payment pending — verify receipt</Badge></p>}
            {o.payment_details && (
              <dl className="mt-3 grid gap-1.5 text-[13.5px]">
                {[['Sender name', o.payment_details.sender_name], ['Sender number', o.payment_details.sender_number], ['Amount', o.payment_details.amount], ['Sent to account', o.payment_details.account], ['Tracking ID', o.payment_details.tracking_id]].filter(([,v]) => v).map(([k,v]) => (
                  <div key={k} className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="num font-semibold">{v}</dd></div>
                ))}
              </dl>
            )}
            {(method === 'jazzcash' || method === 'bank_transfer') && (
              proof ? (
                <>
                  <button onClick={() => setProofOpen(true)} className="mt-3 block overflow-hidden rounded-2xl border border-line transition-opacity hover:opacity-90" title="Open the receipt screenshot full size">
                    <img src={proof} alt="Payment receipt" className="max-h-44 w-full object-cover" />
                  </button>
                  <p className="mt-2 text-[12.5px] text-muted">Tap the receipt to see it full size.</p>
                </>
              ) : <p className="mt-3 text-[13.5px] text-muted">No receipt picture attached yet.</p>
            )}
            {!method && <p className="mt-3 text-[13.5px] text-muted">This order does not carry payment details yet. They appear here once the order records how it was paid.</p>}
          </section>

          <RiderSection order={o} center={center} />

          {(next || (o.status !== 'out_for_delivery' && o.status !== 'delivered' && o.status !== 'cancelled')) && (
            <section className="panel">
              <h2 className="text-[15px] font-semibold">Next step</h2>
              <div className="mt-3 grid gap-2">
                {next && <button className="btn-primary w-full" disabled={busy} onClick={() => move(next[0])}>{next[1]}</button>}
                {o.status !== 'out_for_delivery' && o.status !== 'delivered' && o.status !== 'cancelled' && (
                  <button className="btn-ghost w-full text-danger" disabled={busy} onClick={() => move('cancelled')}>Cancel order</button>
                )}
              </div>
            </section>
          )}
        </div>
      </div>

      {proofOpen && proof && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-forest-deep/80 p-4" role="dialog" aria-modal="true" aria-label="Bank transfer receipt" onClick={() => setProofOpen(false)}>
          <div className="relative max-w-full" onClick={(e) => e.stopPropagation()}>
            <img src={proof} alt="Payment receipt, full size" className="max-h-[82svh] w-auto max-w-[92vw] rounded-2xl bg-white object-contain" />
            <div className="mt-3 flex justify-between gap-2">
              <a href={proof} target="_blank" rel="noreferrer" className="btn-secondary btn-sm">Open original</a>
              <button className="btn-secondary btn-sm" onClick={() => setProofOpen(false)}><span className="flex items-center gap-1.5"><Icon name="x" size={14} /> Close</span></button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

// Live rider position for one order. The web mirror carries no rider, ride
// or fulfilment columns yet, so this section only calls the customer API
// when the order row has a ride_id — without one it says so honestly and
// never shows a fake location. Polls every 30s, the same pattern as the
// new-order watch on ShopOrders.
// Rule 2 (2026-12-09): once the ride is delivered, rider info ends — no
// live position, no rider phone. Gated on the order/ride status (not a
// timer), and on the null rider fields the backend returns for completed
// rides. Polling stops once the ride reports delivered.
function RiderSection({ order: o, center }) {
  const rideId = o.ride_id ?? null
  const [live, setLive] = useState(null)
  const [error, setError] = useState('')
  const [checkedAt, setCheckedAt] = useState(null)

  const orderDelivered = o.status === 'delivered'
  const liveDelivered = live?.status === 'delivered'
  const isDelivered = orderDelivered || liveDelivered

  useEffect(() => {
    if (!rideId || !riderApiConfigured || orderDelivered || liveDelivered) return undefined
    let alive = true
    const tick = async () => {
      try {
        const row = await fetchRideLive(rideId)
        if (!alive) return
        setLive(row); setError(''); setCheckedAt(new Date())
      } catch (e) { if (alive) setError(e.message) }
    }
    tick()
    const t = setInterval(tick, 30000)
    return () => { alive = false; clearInterval(t) }
  }, [rideId, orderDelivered, liveDelivered])

  // fulfilment, only when the mirror carries it (it does not yet): delivery
  // or pickup, distance and fee are shown, never invented.
  const fulfil = o.fulfilment_type ?? o.delivery_type ?? null
  const distance = o.distance_km ?? live?.distanceKm ?? null
  const fee = o.delivery_fee ?? live?.deliveryFee ?? null
  const hasFulfil = fulfil || distance != null || fee != null

  const riderName = live?.riderName ?? o.rider_name ?? null
  const riderPhone = live?.riderPhone ?? o.rider_phone ?? null
  const rideStatus = live?.status ?? o.ride_status ?? null
  const rideTone = rideStatus === 'delivered' ? 'green' : rideStatus === 'cancelled' || rideStatus === 'rejected' ? 'red' : 'blue'

  return (
    <section className="panel">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-[15px] font-semibold">Rider</h2>
        {isDelivered
          ? <Badge tone="green">Delivered</Badge>
          : rideStatus && <Badge tone={rideTone}>{cap(rideStatus)}</Badge>}
      </div>

      {isDelivered ? (
        <p className="mt-3 text-[13.5px] text-muted">Delivered — live tracking ended with the delivery. No live position or rider contact is shown for a completed ride.</p>
      ) : (
        <>
          {!rideId && (
            <p className="mt-3 text-[13.5px] text-muted">No rider is assigned to this order yet. Hand the order over when the customer shares the 4-digit code from their app.</p>
          )}

          {rideId && !riderApiConfigured && (
            <p className="mt-3 text-[13.5px] text-muted">This order has a ride, but live tracking is not connected yet — the customer API address or the staff key is not set on the web admin.</p>
          )}

          {rideId && riderApiConfigured && (
            <>
              {(riderName || riderPhone) && (
                <dl className="mt-3 grid gap-2 text-[14px]">
                  {riderName && <div><dt className="text-[12px] text-muted">Rider</dt><dd className="font-semibold">{riderName}</dd></div>}
                  {riderPhone && <div><dt className="text-[12px] text-muted">Phone</dt><dd><a className="num font-semibold text-forest hover:underline" href={`tel:${riderPhone}`}>{riderPhone}</a></dd></div>}
                </dl>
              )}
              {!riderName && !riderPhone && !error && (
                <p className="mt-3 text-[13.5px] text-muted">Rider not assigned yet.</p>
              )}
              {error && <p className="mt-3 text-[13.5px] text-danger">{error}</p>}
              {!error && (
                <div className="mt-3">
                  <LiveMap height={260}
                    shop={point(center?.latitude ?? live?.shopLatitude, center?.longitude ?? live?.shopLongitude, center?.center_name ? `Shop · ${center.center_name}` : 'Shop')}
                    customer={point(o.customer_latitude ?? o.delivery_latitude ?? live?.customerLatitude, o.customer_longitude ?? o.delivery_longitude ?? live?.customerLongitude, `Customer · ${o.customer_name}`)}
                    rider={point(live?.latitude, live?.longitude, riderName ? `Rider · ${riderName}` : 'Rider')} />
                </div>
              )}
              {!error && live?.latitude != null && live?.longitude != null && (
                <div className="mt-3">
                  <p className="text-[12px] text-muted">Live position</p>
                  <p className="num mt-0.5 font-semibold">{Number(live.latitude).toFixed(5)}, {Number(live.longitude).toFixed(5)}</p>
                  <p className="mt-1 text-[12.5px] text-muted">
                    {live.updatedAt ? <>Updated {timeOf(live.updatedAt)} ({relative(live.updatedAt)})</> : 'Updated just now'}
                    {checkedAt && <> · checked {timeOf(checkedAt)}</>}
                  </p>
                  <a className="mt-2 inline-block text-[13px] font-semibold text-forest hover:underline"
                    href={`https://www.google.com/maps?q=${live.latitude},${live.longitude}`} target="_blank" rel="noreferrer">Open in Maps →</a>
                </div>
              )}
              {!error && (live?.latitude == null || live?.longitude == null) && (
                <p className="mt-3 text-[13.5px] text-muted">No live position yet — the rider has not shared their location for this ride.</p>
              )}
            </>
          )}
        </>
      )}

      {hasFulfil && (
        <div className="mt-4 border-t border-line pt-3">
          <p className="text-[12px] text-muted">Delivery</p>
          <dl className="mt-2 grid gap-2 text-[14px]">
            {fulfil && <div><dt className="text-[12px] text-muted">Fulfilment</dt><dd className="font-semibold capitalize">{fulfil}</dd></div>}
            {distance != null && <div><dt className="text-[12px] text-muted">Distance</dt><dd className="num font-semibold">{Number(distance)} km</dd></div>}
            {fee != null && <div><dt className="text-[12px] text-muted">Delivery fee</dt><dd className="num font-semibold">{rs(fee)}</dd></div>}
          </dl>
        </div>
      )}
    </section>
  )
}
