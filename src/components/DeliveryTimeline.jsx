import { planSteps, stepTitle, mapsAt } from '../lib/delivery'
import { dateTime } from '../lib/format'

// tcs-style tracking: what happened (with times), then the steps still to come in grey
export default function DeliveryTimeline({ t }) {
  const method = t.method ?? 'deliver'
  const events = t.events ?? []
  const over = ['delivered', 'cancelled'].includes(t.step)
  const plan = planSteps(method)
  const from = t.step === 'failed' ? plan.indexOf('packed') : plan.indexOf(t.step)
  const next = over || from < 0 ? [] : plan.slice(from + 1)

  const detail = (e) => {
    const map = e.lat != null && e.lng != null
      ? <a href={mapsAt(e.lat, e.lng)} target="_blank" rel="noreferrer" className="ml-1 font-semibold text-forest hover:underline">{e.step === 'delivered' ? 'Delivered here' : 'Where'} ↗</a> : null
    switch (e.step) {
      case 'confirmed': return 'The buyer accepted the bid'
      case 'packed': return 'Taken out of the seller’s stock'
      case 'ready': return <>At {t.seller?.name}{t.seller?.address ? `, ${t.seller.address}` : ''}{t.seller?.city ? `, ${t.seller.city}` : ''}</>
      case 'assigned': return e.note
      case 'picked_up': return `${e.driver ?? 'The driver'} picked it up${e.by === 'seller' ? ' (marked by the seller)' : ''}`
      case 'arrived': return <>At the delivery address{e.by === 'seller' ? ' (marked by the seller)' : ''}{map}</>
      case 'failed': return <span className="text-danger">{e.note}</span>
      case 'cancelled': return e.note ? `Reason: ${e.note}` : e.by === 'business' ? 'Cancelled by the buyer' : 'Cancelled by the seller'
      case 'delivered':
        if (e.by === 'business') return method === 'collect' ? 'Marked collected by the buyer' : 'Marked received by the buyer'
        return <>The buyer’s 4-digit code was checked{e.by === 'driver' && e.driver ? ` by ${e.driver}` : ''}{map}</>
      default: return null
    }
  }

  return (
    <ol className="relative">
      {events.map((e, i) => {
        const last = i === events.length - 1
        const current = last && !over
        const bad = e.step === 'failed' || e.step === 'cancelled'
        const dot = bad ? 'border-danger bg-danger' : current ? 'border-haldi bg-haldi ring-4 ring-haldi/25' : 'border-forest bg-forest'
        return (
          <li key={`${e.step}-${e.at}-${i}`} className="relative flex gap-3.5 pb-5">
            {(!last || next.length > 0) && <span className={`absolute left-[7px] top-5 h-[calc(100%-14px)] w-0.5 ${last ? 'bg-line' : bad ? 'bg-danger/40' : 'bg-forest/70'}`} aria-hidden />}
            <span className={`relative z-[1] mt-1 h-4 w-4 shrink-0 rounded-full border-2 ${dot}`} aria-hidden />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p className={`text-[14.5px] font-semibold ${bad ? 'text-danger' : 'text-ink'}`}>{stepTitle(e.step, method)}{current && <span className="sr-only"> (now)</span>}</p>
                <time className="num text-[12.5px] text-muted">{dateTime(e.at)}</time>
              </div>
              {detail(e) && <p className="mt-0.5 text-[13px] leading-snug text-muted">{detail(e)}</p>}
            </div>
          </li>
        )
      })}
      {next.map((s, i) => (
        <li key={s} className="relative flex gap-3.5 pb-5 last:pb-0">
          {i < next.length - 1 && <span className="absolute left-[7px] top-5 h-[calc(100%-14px)] w-0.5 bg-line" aria-hidden />}
          <span className="relative z-[1] mt-1 h-4 w-4 shrink-0 rounded-full border-2 border-line bg-surface" aria-hidden />
          <p className="text-[14.5px] text-muted">{stepTitle(s, method)}</p>
        </li>
      ))}
    </ol>
  )
}
