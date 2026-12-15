import { planSteps, stepShort } from '../lib/delivery'

// a bulk order's progress as dots: deliver has 6 steps, collect has 3 (supabase/52_delivery.sql)
export default function OrderProgress({ order }) {
  if (order.status === 'cancelled') return <span className="text-[13px] text-muted">Cancelled</span>
  const method = order.delivery_method ?? 'deliver'
  const plan = planSteps(method)
  const step = order.delivery_step ?? { confirmed: 'confirmed', dispatched: 'packed', delivered: 'delivered' }[order.status]
  const failed = step === 'failed'
  const at = failed ? plan.indexOf('packed') : plan.indexOf(step)
  return (
    <div>
      <ol className="flex items-center gap-1" aria-label={`Order status: ${stepShort(step, method)}`}>
        {plan.map((s, i) => (
          <li key={s} className="flex items-center gap-1" title={stepShort(s, method)}>
            <span className={`h-2 w-2 rounded-full ${i <= at ? 'bg-forest' : 'bg-line'} ${i === at + 1 && failed ? 'bg-danger' : ''}`} />
            {i < plan.length - 1 && <span className={`h-px ${method === 'collect' ? 'w-6' : 'w-3'} ${i < at ? 'bg-forest' : 'bg-line'}`} />}
          </li>
        ))}
      </ol>
      <p className={`mt-1 text-[13px] font-medium ${failed ? 'text-danger' : ''}`}>{stepShort(step, method)}</p>
    </div>
  )
}
