// Foodpanda-style vertical timeline for one shop order.
// The web order only stores two timestamps (placed + delivered), so the
// middle steps show their state but no time — times are never invented.
// "Accepted" and "Rejected" do not exist as web statuses: the app's accepted
// orders arrive here as New (pending) and its rejected ones as Cancelled.
import Icon from './Icon'
import { date } from '../lib/format'
import { timeOf } from '../lib/center'

const STEPS = [
  { key: 'placed', label: 'Order placed', icon: 'cart' },
  { key: 'preparing', label: 'Preparing your order', icon: 'clock' },
  { key: 'picked', label: 'Order picked up', icon: 'box' },
  { key: 'bringing', label: 'Rider is bringing it', icon: 'truck' },
  { key: 'received', label: 'Delivered — customer received it', icon: 'check' },
]

// index of the step in progress (0-4); 5 means every step is done.
const currentIndex = (status) => (
  { pending: 1, preparing: 2, out_for_delivery: 3, delivered: 5, cancelled: -1 }[status] ?? 0
)

export default function ShopOrderTimeline({ order }) {
  if (order.status === 'cancelled') {
    return <p className="rounded-2xl bg-cream px-4 py-3 text-[13.5px] text-muted">This order was cancelled, so there is no delivery to track.</p>
  }
  const current = currentIndex(order.status)
  return (
    <ol className="grid gap-0">
      {STEPS.map((s, i) => {
        const state = i < current ? 'done' : i === current ? 'now' : 'next'
        const when = s.key === 'placed' ? order.created_at : s.key === 'received' ? order.delivered_at : null
        return (
          <li key={s.key} className="relative flex gap-3 pb-5 last:pb-0">
            {i < STEPS.length - 1 && (
              <span className={`absolute left-[11px] top-6 h-[calc(100%-16px)] w-px ${i < current ? 'bg-forest' : 'bg-line'}`} aria-hidden />
            )}
            <span className={`relative z-10 grid h-6 w-6 shrink-0 place-items-center rounded-full ${
              state === 'done' ? 'bg-forest text-cream' : state === 'now' ? 'bg-haldi text-forest-deep' : 'bg-cream-2 text-muted'}`}>
              <Icon name={state === 'done' ? 'check' : s.icon} size={13} />
            </span>
            <span className="min-w-0 pt-0.5">
              <span className={`block text-[14px] ${state === 'next' ? 'text-muted' : 'font-semibold'}`}>{s.label}</span>
              {when && <span className="num mt-0.5 block text-[12.5px] text-muted">{date(when)} · {timeOf(when)}</span>}
              {state === 'now' && <span className="mt-0.5 block text-[12.5px] text-muted">In progress</span>}
              {s.key === 'received' && state === 'done' && (
                <span className="mt-0.5 block text-[12.5px] text-muted">Confirmed with the customer’s 4-digit code.</span>
              )}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
