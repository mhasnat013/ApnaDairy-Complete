// One shop order, in full: customer, items, Foodpanda-style timeline, payment
// (method + bank-transfer receipt screenshot) and the manager's next step.
// Payment and rider data only show when the order carries them — the web
// shop_orders row has no payment columns yet (see supabase/46, staged, not
// applied), and no rider is assigned to web orders yet, so neither is faked.
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useLoad } from '../../lib/useLoad'
import { useAuth } from '../../context/AuthContext'
import { useUi } from '../../context/UiContext'
import {
  myCenter, orderStatusLabel, orderTone, nextOrderStep, shopOrderById,
  updateShopOrder, paymentMethodLabel, timeOf,
} from '../../lib/center'
import { rs, date, relative } from '../../lib/format'
import PageHeader from '../../components/PageHeader'
import Badge from '../../components/Badge'
import Alert from '../../components/Alert'
import Icon from '../../components/Icon'
import EmptyState from '../../components/EmptyState'
import DeliverySheet from '../../components/DeliverySheet'
import ShopOrderTimeline from '../../components/ShopOrderTimeline'

const qtyText = (i) => `${Number(i.quantity)} ${i.unit === 'litre' ? 'L' : i.unit === 'kg' || Number(i.quantity) === 1 ? i.unit : `${i.unit}s`}`
const paymentTone = (m) => (m === 'bank_transfer' || m === 'test_card' || m === 'card' ? 'blue' : 'grey')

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
            {method === 'bank_transfer' && (
              proof ? (
                <>
                  <button onClick={() => setProofOpen(true)} className="mt-3 block overflow-hidden rounded-2xl border border-line transition-opacity hover:opacity-90" title="Open the receipt screenshot full size">
                    <img src={proof} alt="Bank transfer receipt" className="max-h-44 w-full object-cover" />
                  </button>
                  <p className="mt-2 text-[12.5px] text-muted">Tap the receipt to see it full size.</p>
                </>
              ) : <p className="mt-3 text-[13.5px] text-muted">No receipt screenshot attached yet. The customer attaches it when they pay by bank transfer.</p>
            )}
            {!method && <p className="mt-3 text-[13.5px] text-muted">This order does not carry payment details yet. They appear here once the order records how it was paid.</p>}
          </section>

          <section className="panel">
            <h2 className="text-[15px] font-semibold">Rider</h2>
            <p className="mt-3 text-[13.5px] text-muted">No rider is assigned to web orders yet. Hand the order over when the customer shares the 4-digit code from their app.</p>
          </section>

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
            <img src={proof} alt="Bank transfer receipt, full size" className="max-h-[82svh] w-auto max-w-[92vw] rounded-2xl bg-white object-contain" />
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
