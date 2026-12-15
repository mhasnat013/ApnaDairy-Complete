// One shop order, in full: customer, items, Foodpanda-style timeline,
// payment sub-tabs (Receipt / Payment pending / Verify, from the staff-API
// fields payment_details + receipt_url + payment_status), pickup_code for
// the rider (the delivery code stays with the customer, never shown here),
// COD order+ride+total, live rider position,
// the live map and the 3-way order chat. Anything the order row does not
// carry yet is said honestly, never faked.
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useLoad } from '../../lib/useLoad'
import { useAuth } from '../../context/AuthContext'
import { useUi } from '../../context/UiContext'
import {
  myCenter, orderStatusLabel, orderTone, nextOrderStep, shopOrderById,
  updateShopOrder, paymentMethodLabel, timeOf,
  receiptUrlOf, paymentDetailsOf, paymentStatusOf, isCod, isPaymentPending, needsPaymentVerify, codBreakdown, scheduledOf, haversineKm,
} from '../../lib/center'
import { fetchRideLive, riderApiConfigured, verifyOrderPayment, staffApiConfigured, fetchStaffPickupCodes } from '../../lib/rider'
import { rs, date, relative, cap } from '../../lib/format'
import PageHeader from '../../components/PageHeader'
import Badge from '../../components/Badge'
import Alert from '../../components/Alert'
import Icon from '../../components/Icon'
import EmptyState from '../../components/EmptyState'
import DeliverySheet from '../../components/DeliverySheet'
import Segmented from '../../components/Segmented'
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
  const [payTab, setPayTab] = useState('receipt')
  const [verifying, setVerifying] = useState(false)
  const [pickupCode, setPickupCode] = useState(null)
  useEffect(() => {
    if (!staffApiConfigured) return undefined
    let alive = true
    fetchStaffPickupCodes()
      .then((map) => { if (alive) setPickupCode(map[String(id)] ?? null) })
      .catch(() => { /* honest no-code state below */ })
    return () => { alive = false }
  }, [id])
  const o = order.data ? { ...order.data, pickup_code: order.data.pickup_code ?? pickupCode } : order.data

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

  const verifyPayment = async (approved) => {
    if (!o) return
    setVerifying(true)
    try { await verifyOrderPayment(o.id, approved); toast(approved ? 'Payment verified.' : 'Payment rejected.'); await order.reload() } catch (e) { toast(e.message, 'error') }
    setVerifying(false)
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
  const proof = receiptUrlOf(o)
  const details = paymentDetailsOf(o)
  const payStatus = paymentStatusOf(o)
  const cod = isCod(o) ? codBreakdown(o) : null
  const breakdown = codBreakdown(o)
  const scheduled = scheduledOf(o)
  const next = nextOrderStep[o.status]

  return (
    <>
      <Link to="/manager/orders" className="text-[13.5px] font-semibold text-forest hover:underline">← Back to shop orders</Link>
      <div className="mt-2">
        <PageHeader title={`Order for ${o.customer_name}`} description={`${date(o.created_at)} · ${timeOf(o.created_at)} (${relative(o.created_at)}) · ${o.channel === 'app' ? 'App order' : 'Walk-in sale'} · ${rs(o.total_amount)}`} />
      </div>
      <Alert>{order.error}</Alert>

      <DeliverySheet key={delivering ? o.id : 'closed'} order={delivering ? o : null} kind="shop"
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
                  <td colSpan={3} className="text-right font-semibold">Order total</td>
                  <td className="num text-right font-semibold">{rs(breakdown.order)}</td>
                </tr>
                <tr>
                  <td colSpan={3} className="text-right text-muted">Ride price</td>
                  <td className="num text-right">{breakdown.ride == null ? 'Not recorded' : rs(breakdown.ride)}</td>
                </tr>
                <tr>
                  <td colSpan={3} className="text-right font-semibold">{cod ? 'COD — cash to collect' : 'Total'}</td>
                  <td className="num text-right font-bold">{rs(breakdown.total)}</td>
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
              {scheduled && <div><dt className="text-[12px] text-muted">Scheduled delivery</dt><dd className="font-semibold">{scheduled.label}</dd></div>}
              {(o.distance_km != null || o.delivery_fee != null) && (
                <div><dt className="text-[12px] text-muted">Shop → customer</dt>
                  <dd className="num font-semibold">{o.distance_km != null ? `${Number(o.distance_km).toFixed(1)} km` : '—'}{o.delivery_fee != null ? ` · fee ${rs(o.delivery_fee)}` : ''}</dd></div>
              )}
              <div><dt className="text-[12px] text-muted">Channel</dt><dd>{o.channel === 'app' ? 'ApnaDairy app' : 'Walk-in sale'}</dd></div>
            </dl>
          </section>

          <section className="panel">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h2 className="text-[15px] font-semibold">Payment</h2>
              <Badge tone={payStatus === 'verified' ? 'green' : isPaymentPending(o) ? 'amber' : paymentTone(method)}>
                {method ? paymentMethodLabel(method) : 'Not recorded'}{payStatus ? ` · ${cap(payStatus)}` : isPaymentPending(o) ? ' · Payment pending' : ''}
              </Badge>
            </div>
            <div className="mt-3 overflow-x-auto pb-1">
              <Segmented size="sm" value={payTab} onChange={setPayTab} options={[
                { value: 'receipt', label: 'Receipt', count: proof ? 1 : 0 },
                { value: 'payment', label: 'Payment pending', count: isPaymentPending(o) ? 1 : 0 },
                { value: 'verify', label: 'Verify', count: needsPaymentVerify(o) ? 1 : 0 },
              ]} />
            </div>

            {payTab === 'receipt' && (
              <div className="mt-3">
                {details && (
                  <dl className="grid gap-1.5 text-[13.5px]">
                    {[['Sender name', details.sender_name], ['Sender number', details.sender_number], ['Amount sent', details.amount ? rs(details.amount) : null], ['Sent to account', details.account ?? details.receiver_account], ['Tracking ID', details.tracking_id]].filter(([, v]) => v).map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="num font-semibold">{v}</dd></div>
                    ))}
                  </dl>
                )}
                {proof ? (
                  <>
                    <button onClick={() => setProofOpen(true)} className="mt-3 block w-full overflow-hidden rounded-2xl border border-line transition-opacity hover:opacity-90" title="Open the receipt screenshot full size">
                      <img src={proof} alt="Payment receipt" className="max-h-44 w-full object-cover" />
                    </button>
                    <p className="mt-2 text-[12.5px] text-muted">Tap the receipt to see it full size.</p>
                  </>
                ) : <p className="mt-3 text-[13.5px] text-muted">{cod ? 'Cash on delivery — no receipt screenshot needed.' : 'No receipt picture attached yet (receipt_url is empty on this order).'}</p>}
              </div>
            )}

            {payTab === 'payment' && (
              <div className="mt-3 grid gap-2 text-[13.5px]">
                {cod ? (
                  <>
                    <p className="text-muted">Cash on delivery — collect this cash when the order arrives:</p>
                    <dl className="grid gap-1.5">
                      <div className="flex justify-between"><dt className="text-muted">Order price</dt><dd className="num font-semibold">{rs(cod.order)}</dd></div>
                      <div className="flex justify-between"><dt className="text-muted">Ride price</dt><dd className="num font-semibold">{cod.ride == null ? 'Not recorded' : rs(cod.ride)}</dd></div>
                      <div className="flex justify-between border-t border-line pt-1.5"><dt className="font-semibold">Total to collect</dt><dd className="num font-bold">{rs(cod.total)}</dd></div>
                    </dl>
                  </>
                ) : isPaymentPending(o) ? (
                  <>
                    <p><Badge tone="amber">Payment pending — verify receipt</Badge></p>
                    <p className="text-muted">Expected {rs(breakdown.total)} (order {rs(breakdown.order)} + ride {breakdown.ride == null ? 'not recorded' : rs(breakdown.ride)}).{details?.amount ? ` Receipt says ${rs(details.amount)}.` : ''} Check the Receipt tab, then verify.</p>
                  </>
                ) : payStatus === 'verified' ? (
                  <p className="text-muted">Payment verified. Nothing pending on this order.</p>
                ) : (
                  <p className="text-muted">{method ? 'No payment is pending on this order.' : 'This order does not carry payment details yet. They appear here once the order records how it was paid.'}</p>
                )}
              </div>
            )}

            {payTab === 'verify' && (
              <div className="mt-3 grid gap-3 text-[13.5px]">
                {cod ? <p className="text-muted">Cash on delivery — nothing to verify. Collect {rs(cod.total)} in cash (order {rs(cod.order)} + ride {cod.ride == null ? 'not recorded' : rs(cod.ride)}).</p>
                : payStatus === 'verified' ? <p className="text-muted">Already verified.</p>
                : payStatus === 'rejected' ? <p className="text-muted">This payment was rejected. Ask the customer to send it again.</p>
                : !proof ? <p className="text-muted">No receipt attached yet, so there is nothing to verify. The Verify button appears once receipt_url arrives.</p>
                : (
                  <>
                    <p className="text-muted">Match the receipt against {rs(breakdown.total)} expected{details?.sender_name ? ` from ${details.sender_name}` : ''}{details?.tracking_id ? `, tracking ID ${details.tracking_id}` : ''}, then confirm.</p>
                    {!staffApiConfigured && <p className="text-muted">Staff API is not connected yet (VITE_CUSTOMER_API_URL / VITE_STAFF_API_KEY on the web admin), so verification cannot be sent from here.</p>}
                    <div className="flex gap-2">
                      <button className="btn-primary btn-sm flex-1" disabled={!staffApiConfigured || verifying} onClick={() => verifyPayment(true)}>{verifying ? 'Verifying…' : 'Verify payment'}</button>
                      <button className="btn-ghost btn-sm text-danger" disabled={!staffApiConfigured || verifying} onClick={() => verifyPayment(false)}>Reject</button>
                    </div>
                  </>
                )}
              </div>
            )}
          </section>

          <section className="panel">
            <h2 className="text-[15px] font-semibold">Pickup code</h2>
            {o.pickup_code ? (
              <dl className="mt-3 grid gap-3">
                <div className="rounded-2xl bg-cream-2 px-4 py-3">
                  <dt className="text-[12px] text-muted">Pickup code — rider enters this at your shop</dt>
                  <dd className="num mt-0.5 text-[24px] font-bold tracking-[0.3em]">{o.pickup_code}</dd>
                </div>
              </dl>
            ) : <p className="mt-3 text-[13.5px] text-muted">{staffApiConfigured
              ? 'No pickup code for this order yet. It appears here for app delivery orders once the order carries one. The delivery code stays with the customer.'
              : 'Pickup code unavailable: the staff API is not connected yet (VITE_CUSTOMER_API_URL / VITE_STAFF_API_KEY on the web admin). The delivery code stays with the customer.'}</p>}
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
  const scheduled = scheduledOf(o) ?? (live?.scheduledLabel ? { label: live.scheduledLabel } : null)
  // Live straight-line distances from the rider's last fix (backend
  // values first, else computed from the same real pins as the map).
  const riderPoint = live?.latitude != null && live?.longitude != null ? { lat: live.latitude, lng: live.longitude } : null
  const shopPoint = point(center?.latitude ?? live?.shopLatitude, center?.longitude ?? live?.shopLongitude)
  const customerPoint = point(o.customer_lat ?? o.customer_latitude ?? o.delivery_latitude ?? live?.customerLatitude, o.customer_lng ?? o.customer_longitude ?? o.delivery_longitude ?? live?.customerLongitude)
  const riderToShopKm = live?.riderToShopKm ?? haversineKm(riderPoint, shopPoint)
  const riderToCustomerKm = live?.riderToCustomerKm ?? haversineKm(riderPoint, customerPoint)
  const hasFulfil = fulfil || distance != null || fee != null || scheduled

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
            {scheduled && <div><dt className="text-[12px] text-muted">Scheduled delivery</dt><dd className="font-semibold">{scheduled.label}</dd></div>}
            {distance != null && <div><dt className="text-[12px] text-muted">Shop → customer</dt><dd className="num font-semibold">{Number(distance).toFixed(1)} km</dd></div>}
            {fee != null && <div><dt className="text-[12px] text-muted">Delivery fee</dt><dd className="num font-semibold">{rs(fee)}</dd></div>}
            {!isDelivered && riderToShopKm != null && <div><dt className="text-[12px] text-muted">Rider → shop (live)</dt><dd className="num font-semibold">{Number(riderToShopKm).toFixed(1)} km</dd></div>}
            {!isDelivered && riderToCustomerKm != null && <div><dt className="text-[12px] text-muted">Rider → customer (live)</dt><dd className="num font-semibold">{Number(riderToCustomerKm).toFixed(1)} km</dd></div>}
          </dl>
        </div>
      )}
    </section>
  )
}
