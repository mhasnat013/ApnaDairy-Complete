import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useLoad } from '../../lib/useLoad'
import { useUi } from '../../context/UiContext'
import {
  activeOrders, pastOrders, myFirstDay, updateShopOrder, todayKey,
  orderStatusLabel, orderTone, nextOrderStep, timeOf, categoryLabel, paymentMethodLabel,
  receiptUrlOf, paymentDetailsOf, paymentStatusOf, isCod, isPaymentPending, needsPaymentVerify, codBreakdown, scheduledOf,
} from '../../lib/center'
import { verifyOrderPayment, staffApiConfigured, fetchStaffPickupCodes } from '../../lib/rider'
import { rs, date, cap } from '../../lib/format'
import PageHeader from '../../components/PageHeader'
import Segmented from '../../components/Segmented'
import Badge from '../../components/Badge'
import Alert from '../../components/Alert'
import Icon from '../../components/Icon'
import DayPicker from '../../components/DayPicker'
import EmptyState from '../../components/EmptyState'
import { SkeletonRows } from '../../components/Skeleton'
import DeliverySheet from '../../components/DeliverySheet'

// All open orders on one full-width board (2026-12-15): no narrow
// up-down stage columns — cards flow across the whole width in a
// repeat(auto-fit, minmax(280px, 1fr)) grid, sorted by stage then time,
// with the stage shown as a badge on each card.
const STAGES = {
  pending: { label: 'New · placed', tone: 'amber', rank: 0 },
  preparing: { label: 'Preparing', tone: 'blue', rank: 1 },
  picked_up: { label: 'Picked up', tone: 'blue', rank: 2 },
  on_the_way: { label: 'On the way', tone: 'blue', rank: 3 },
}
const stageOf = (o) => (o.ride_status === 'picked_up' ? 'picked_up' : o.status === 'out_for_delivery' ? 'on_the_way' : o.status)
const fulfilOf = (o) => o.fulfilment_type ?? o.delivery_type ?? (o.channel === 'app' ? null : 'pickup')
const needsRider = (o) => o.channel === 'app' && !o.ride_id && !o.rider_name
  && (o.status === 'out_for_delivery' || fulfilOf(o) === 'delivery')
const ageText = (o, now) => {
  const mins = Math.max(0, Math.floor((now - new Date(o.created_at).getTime()) / 60000))
  return mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)}h ${mins % 60}m`
}
const qtyText = (i) => `${Number(i.quantity)} ${i.unit === 'litre' ? 'L' : i.unit === 'kg' || Number(i.quantity) === 1 ? i.unit : `${i.unit}s`}`

export default function ShopOrders() {
  const [tab, setTab] = useState('active')
  const [day, setDay] = useState(todayKey)
  const [category, setCategory] = useState('all')
  const [subTab, setSubTab] = useState('all')
  const [newIds, setNewIds] = useState([])
  const [newCount, setNewCount] = useState(0)
  const [checkedAt, setCheckedAt] = useState(null)
  const seenRef = useRef(null)
  const active = useLoad(activeOrders)
  // Pickup codes come from the staff API (manager channel), merged by
  // web order id; shop_orders itself never carries the code.
  const [pickupCodes, setPickupCodes] = useState({})
  useEffect(() => {
    if (!staffApiConfigured) return undefined
    let alive = true
    const loadCodes = () => fetchStaffPickupCodes()
      .then((map) => { if (alive) setPickupCodes(map) })
      .catch(() => { /* board stays honest: no code shown */ })
    loadCodes()
    const t = setInterval(loadCodes, 30000)
    return () => { alive = false; clearInterval(t) }
  }, [])
  const withPickup = (rows) => (rows ?? []).map((o) => (
    o.pickup_code || !pickupCodes[String(o.id)] ? o : { ...o, pickup_code: pickupCodes[String(o.id)] }
  ))
  const first = useLoad(myFirstDay)
  const past = useLoad(() => (tab === 'active' ? Promise.resolve(null) : pastOrders(tab, day)), [tab, day])
// New-order watch: the portal has no push, so poll the existing orders
  // endpoint every 30s and flag pending orders that were not there before.
  // A direct activeOrders() call is used (not reload) so the board never
  // flashes skeletons; reload happens only when the manager taps "show".
  useEffect(() => {
    if (tab !== 'active' || active.loading || !active.data) return undefined
    if (seenRef.current === null) seenRef.current = new Set(active.data.map((o) => o.id))
    let alive = true
    const tick = async () => {
      try {
        const rows = await activeOrders()
        if (!alive) return
        const fresh = rows.filter((o) => o.status === 'pending' && !seenRef.current.has(o.id))
        rows.forEach((o) => seenRef.current.add(o.id))
        setCheckedAt(new Date())
        if (fresh.length > 0) {
          setNewIds((ids) => [...new Set([...ids, ...fresh.map((o) => o.id)])])
          setNewCount((n) => n + fresh.length)
        }
      } catch { /* board stays as it is; the next tick retries */ }
    }
    const t = setInterval(tick, 30000)
    return () => { alive = false; clearInterval(t) }
  }, [tab, active.loading, active.data])
  
  return (
    <>
      <PageHeader title="Shop orders" description="Customers order through the ApnaDairy app. Move each order along until the customer gives you their delivery code." />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Segmented value={tab} onChange={setTab} options={[
          { value: 'active', label: 'Open', count: active.data?.length },
          { value: 'delivered', label: 'Delivered' },
          { value: 'cancelled', label: 'Cancelled' },
        ]} />
        {tab !== 'active' && <DayPicker value={day} onChange={setDay} min={first.data ?? undefined} />}
      </div>
      <Alert>{active.error || past.error}</Alert>
      {newCount > 0 && tab === 'active' && (
        <button onClick={async () => { setNewCount(0); setNewIds([]); await active.reload() }} className="mb-4 flex w-full items-center justify-between gap-3 rounded-[18px] bg-haldi-soft px-4 py-3 text-left text-[14px] font-semibold text-forest-deep">
          <span>{newCount === 1 ? '1 new order arrived' : `${newCount} new orders arrived`} — tap to show</span>
          {checkedAt && <span className="num text-[12.5px] font-medium text-muted">Checked {timeOf(checkedAt)}</span>}
        </button>
      )}
      {active.data && active.data.length > 0 && tab === 'active' && (
        <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
          {['all', ...Array.from(new Set(active.data.flatMap((o) => o.items.map((i) => i.category))))].map((c) => (
            <button key={c} onClick={() => setCategory(c)} className={`shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-semibold ${category === c ? 'bg-forest text-cream' : 'bg-cream-2 text-muted hover:text-ink'}`}>
              {c === 'all' ? 'All categories' : categoryLabel[c] ?? c}
            </button>
          ))}
        </div>
      )}
      {tab === 'active' && (
        <div className="mb-4 w-full overflow-x-auto pb-1"><Segmented value={subTab} onChange={setSubTab} options={[
          { value: 'all', label: 'All orders', count: active.data?.length },
          { value: 'new', label: 'New', count: active.data?.filter((o) => o.status === 'pending').length },
          { value: 'receipt', label: 'Receipt', count: active.data?.filter((o) => receiptUrlOf(o)).length },
          { value: 'payment', label: 'Payment pending', count: active.data?.filter(isPaymentPending).length },
          { value: 'verify', label: 'Verify', count: active.data?.filter(needsPaymentVerify).length },
          { value: 'delivery', label: 'Delivery', count: active.data?.filter((o) => ['picked_up','on_the_way'].includes(stageOf(o))).length },
        ]} /></div>
      )}
      {tab === 'active' ? <Board data={withPickup(active.data).filter((o) => subTab === 'all'
        || (subTab === 'new' && o.status === 'pending')
        || (subTab === 'receipt' && receiptUrlOf(o))
        || (subTab === 'payment' && isPaymentPending(o))
        || (subTab === 'verify' && needsPaymentVerify(o))
        || (subTab === 'delivery' && ['picked_up','on_the_way'].includes(stageOf(o))))} loading={active.loading} reload={active.reload} category={category} newIds={newIds} /> : <History rows={past.data} loading={past.loading} status={tab} />}
    </>
  )
}

function Board({ data, loading, reload, category, newIds }) {
  const navigate = useNavigate()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t) }, [])
  const { toast, confirm } = useUi()
  const [busy, setBusy] = useState(null)
  const [delivering, setDelivering] = useState(null)
  const move = async (o, status) => {
    if (status === 'cancelled') {
      const ok = await confirm({ title: 'Cancel this order?', body: `${o.customer_name}’s order of ${rs(o.total_amount)}. The milk goes back into your stock.`, confirmLabel: 'Cancel order', danger: true, cancelLabel: 'Keep order' })
      if (!ok) return
    }
    // app orders are delivered with the customer's code
    if (status === 'delivered') return setDelivering(o)
    setBusy(o.id)
    try { await updateShopOrder(o.id, status); toast(status === 'cancelled' ? 'Order cancelled.' : `${o.customer_name}: ${orderStatusLabel[status].toLowerCase()}.`); await reload() } catch (e) { toast(e.message, 'error') }
    setBusy(null)
  }
  const verifyPayment = async (o, approved) => {
    setBusy(o.id)
    try { await verifyOrderPayment(o.id, approved); toast(approved ? `${o.customer_name}: payment verified.` : `${o.customer_name}: payment rejected.`); await reload() } catch (e) { toast(e.message, 'error') }
    setBusy(null)
  }
  if (!loading && data?.length === 0) {
    return <div className="panel"><EmptyState title="No orders here">Nothing matches this tab right now. New orders from the customer app appear under All orders.</EmptyState></div>
  }
  const open = data ?? []
  const attention = open.filter((o) => newIds?.includes(o.id) || needsRider(o)).length
  return (
    <div className="grid w-full gap-4">
      {!loading && open.length > 0 && (
        <div className="grid grid-cols-3 gap-3">
          {[['Open orders', open.length], ['Needs attention', attention], ['On the way', open.filter((o) => stageOf(o) === 'on_the_way' || stageOf(o) === 'picked_up').length]].map(([k, v]) => (
            <div key={k} className={`rounded-[18px] border px-4 py-3 ${k === 'Needs attention' && v > 0 ? 'border-haldi bg-haldi-soft' : 'border-line bg-surface'}`}>
              <p className="text-[12.5px] text-muted">{k}</p>
              <p className="display num mt-0.5 text-[20px] text-forest-deep sm:text-[22px]">{v}</p>
            </div>
          ))}
        </div>
      )}
      <DeliverySheet key={delivering?.id ?? 'closed'} order={delivering} kind="shop"
        title={delivering ? `Deliver to ${delivering.customer_name}` : ''} subtitle={delivering ? `${rs(delivering.total_amount)} · ${delivering.delivery_address ?? ''}` : ''}
        submit={(code) => updateShopOrder(delivering.id, 'delivered', code)}
        onClose={() => setDelivering(null)} onDone={() => { toast(`${delivering.customer_name}: delivered.`); reload() }} />
      <div className="w-full" style={{ display: 'grid', width: '100%', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem', alignItems: 'start' }}>
        {loading && [1, 2, 3].map((n) => <div key={n} className="skeleton h-40 rounded-[18px]" />)}
        {!loading && open.length === 0 && <p className="rounded-[18px] border border-dashed border-line px-4 py-6 text-center text-[13.5px] text-muted">Nothing here</p>}
        {[...open]
          .filter((o) => category === 'all' || o.items.some((i) => i.category === category))
          .sort((a, b) => (STAGES[stageOf(a)]?.rank ?? 9) - (STAGES[stageOf(b)]?.rank ?? 9) || new Date(a.created_at) - new Date(b.created_at))
          .map((o) => {
            const isNew = newIds?.includes(o.id)
            const noRider = needsRider(o)
            const fulfil = fulfilOf(o)
            const stage = STAGES[stageOf(o)] ?? { label: orderStatusLabel[o.status] ?? o.status, tone: 'grey' }
            const receipt = receiptUrlOf(o)
            const details = paymentDetailsOf(o)
            const payStatus = paymentStatusOf(o)
            const cod = isCod(o) ? codBreakdown(o) : null
            const scheduled = scheduledOf(o)
            return (
            <article key={o.id} onClick={() => navigate(`/manager/orders/${o.id}`)} title="Open order"
              className={`animate-rise w-full cursor-pointer rounded-[18px] border bg-surface p-4 shadow-[0_8px_20px_-18px_rgb(30_43_34/.6)] ${busy === o.id ? 'pointer-events-none opacity-50' : ''} ${isNew || noRider ? 'border-haldi ring-1 ring-haldi' : 'border-line'}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{o.customer_name}</p>
                  <p className="num text-[12.5px] text-muted">{timeOf(o.created_at)} · waiting {ageText(o, now)}</p>
                </div>
                <p className="num shrink-0 font-bold">{rs(cod ? cod.total : o.total_amount)}</p>
              </div>
              <p className="mt-2 flex flex-wrap gap-1.5">
                <Badge tone={stage.tone}>{stage.label}</Badge>
                {isNew && <Badge tone="amber">New order</Badge>}
                {noRider && <Badge tone="red">Needs a rider</Badge>}
                {scheduled && <Badge tone="blue">Scheduled</Badge>}
              </p>
              {scheduled && (
                <p className="mt-2 rounded-xl bg-cream-2 px-3 py-2 text-[12.5px] font-semibold">
                  Scheduled delivery: {scheduled.label}
                </p>
              )}
              <ul className="mt-3 grid gap-1 text-[13.5px]">
                {o.items.map((i) => <li key={i.id} className="flex justify-between gap-2"><span className="truncate">{i.name}</span><span className="num shrink-0 text-muted">{qtyText(i)}</span></li>)}
              </ul>
              {o.delivery_address && <p className="mt-3 flex items-start gap-1.5 text-[12.5px] text-muted"><Icon name="truck" size={14} className="mt-0.5 shrink-0" />{o.delivery_address}</p>}
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-line pt-3 text-[12.5px]">
                <div><dt className="text-muted">Fulfilment</dt><dd className="font-semibold capitalize">{fulfil ?? '—'}</dd></div>
                <div><dt className="text-muted">Shop → customer · fee</dt><dd className="num font-semibold">{o.distance_km != null ? `${Number(o.distance_km).toFixed(1)} km` : '—'} · {o.delivery_fee != null ? rs(o.delivery_fee) : '—'}</dd></div>
                {scheduled && <div><dt className="text-muted">Scheduled for</dt><dd className="font-semibold">{scheduled.label}</dd></div>}
                <div><dt className="text-muted">Rider</dt><dd className="truncate font-semibold">{o.rider_name ?? (o.ride_id ? 'Assigned' : '—')}</dd></div>
                <div><dt className="text-muted">Live step</dt><dd className="font-semibold">{o.ride_status ? cap(o.ride_status) : orderStatusLabel[o.status]}</dd></div>
                {o.pickup_code && <div><dt className="text-muted">Pickup code (rider)</dt><dd className="num text-[15px] font-bold tracking-widest">{o.pickup_code}</dd></div>}
              </dl>
              {cod && (
                <p className="num mt-3 rounded-xl bg-cream-2 px-3 py-2 text-[12.5px] font-semibold">
                  COD collect {rs(cod.total)} <span className="font-medium text-muted">= order {rs(cod.order)} + ride {cod.ride == null ? 'not recorded' : rs(cod.ride)}</span>
                </p>
              )}
              {o.payment_method && <p className="mt-2 flex flex-wrap gap-1.5"><Badge tone={isCod(o) ? 'grey' : payStatus === 'verified' ? 'green' : 'amber'}>{paymentMethodLabel(o.payment_method)}{isPaymentPending(o) ? ' · Payment pending' : payStatus === 'verified' ? ' · Verified' : ''}</Badge>{receipt && <Badge tone="blue">Receipt attached</Badge>}</p>}
              {details && (details.sender_name || details.sender_number || details.amount || details.tracking_id) && (
                <p className="num mt-2 text-[12.5px] text-muted">
                  {[details.sender_name, details.sender_number, details.amount ? rs(details.amount) : null, details.tracking_id ? `ID ${details.tracking_id}` : null].filter(Boolean).join(' · ')}
                </p>
              )}
              {receipt && <img src={receipt} alt="Payment receipt" className="mt-2 h-24 w-full rounded-xl object-cover" />}
              {needsPaymentVerify(o) && (
                <div className="mt-3 flex gap-2" onClick={(e) => e.stopPropagation()}>
                  <button className="btn-primary btn-sm flex-1" disabled={!staffApiConfigured || busy === o.id} title={staffApiConfigured ? 'Verify this payment receipt' : 'Staff API not connected (VITE_CUSTOMER_API_URL / VITE_STAFF_API_KEY)'} onClick={() => verifyPayment(o, true)}>Verify payment</button>
                  <button className="btn-ghost btn-sm text-danger" disabled={!staffApiConfigured || busy === o.id} onClick={() => verifyPayment(o, false)}>Reject</button>
                </div>
              )}
              <div className="mt-4 flex gap-2" onClick={(e) => e.stopPropagation()}>
                <button className="btn-primary btn-sm flex-1" onClick={() => move(o, nextOrderStep[o.status][0])}>{nextOrderStep[o.status][1]}</button>
                {o.status !== 'out_for_delivery' && <button className="btn-ghost btn-sm text-danger" onClick={() => move(o, 'cancelled')}>Cancel</button>}
              </div>
              <Link to={`/manager/orders/${o.id}`} onClick={(e) => e.stopPropagation()} className="mt-3 block text-[13px] font-semibold text-forest hover:underline">View details, live map &amp; chat →</Link>
            </article>
            )
          })}
      </div>
    </div>
  )
}

function History({ rows, loading, status }) {
  const litres = (rows ?? []).reduce((n, o) => n + o.items.filter((i) => i.unit === 'litre').reduce((m, i) => m + Number(i.quantity), 0), 0)
  const total = (rows ?? []).reduce((n, o) => n + Number(o.total_amount), 0)
  return (
    <>
    {!loading && rows?.length > 0 && (
      <div className="mb-4 grid grid-cols-3 gap-3">
        {[[status === 'delivered' ? 'Orders delivered' : 'Orders cancelled', rows.length], (litres > 0 ? ['Milk', `${+litres.toFixed(1)} L`] : ['Items', (rows ?? []).reduce((n, o) => n + o.items.length, 0)]), [status === 'delivered' ? 'Sales' : 'Value', rs(Math.round(total))]].map(([k, v]) => (
          <div key={k} className="rounded-[18px] border border-line bg-surface px-4 py-3"><p className="text-[12.5px] text-muted">{k}</p><p className="display num mt-0.5 text-[20px] text-forest-deep sm:text-[22px]">{v}</p></div>
        ))}
      </div>
    )}
    <div className="panel overflow-x-auto">
      <table className="table min-w-[680px]">
        <thead><tr><th>Customer</th><th>Items</th><th className="text-right">Total</th><th>When</th><th>Status</th></tr></thead>
        <tbody>
          {loading && <SkeletonRows cols={5} />}
          {!loading && rows?.length === 0 && <tr><td colSpan={5}><EmptyState title={status === 'delivered' ? 'No orders delivered on this day' : 'No orders cancelled on this day'}>Pick another day with the arrows or the calendar.</EmptyState></td></tr>}
          {!loading && rows?.map((o) => (
            <tr key={o.id}>
              <td><p className="font-semibold">{o.customer_name}</p><p className="max-w-[220px] truncate text-[12.5px] text-muted">{o.delivery_address ?? 'App order'}</p></td>
              <td className="max-w-[300px] truncate text-[13.5px] text-muted">{o.items.map((i) => `${qtyText(i)} ${i.name.toLowerCase()}`).join(', ')}</td>
              <td className="num text-right font-semibold">{rs(o.total_amount)}</td>
              <td className="num">{date(status === 'delivered' ? o.delivered_at ?? o.created_at : o.created_at)}<p className="text-[12.5px] text-muted">{timeOf(status === 'delivered' ? o.delivered_at ?? o.created_at : o.created_at)}</p></td>
              <td><Badge tone={orderTone[o.status]}>{orderStatusLabel[o.status]}</Badge></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  )
}
