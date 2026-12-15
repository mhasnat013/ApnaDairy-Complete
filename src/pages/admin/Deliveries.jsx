import { useMemo, useState } from 'react'
import { useLoad } from '../../lib/useLoad'
import { adminDeliveries, METHOD, stepShort } from '../../lib/delivery'
import { milkLabel, productLabel, qtyText } from '../../lib/b2b'
import { date, dateTime } from '../../lib/format'
import PageHeader from '../../components/PageHeader'
import StatCard, { StatRow } from '../../components/StatCard'
import Segmented from '../../components/Segmented'
import Alert from '../../components/Alert'
import Badge from '../../components/Badge'
import EmptyState from '../../components/EmptyState'
import Icon from '../../components/Icon'
import { SkeletonRows } from '../../components/Skeleton'
import TrackSheet from '../../components/delivery/TrackSheet'

const tone = { confirmed: 'blue', packed: 'amber', ready: 'amber', assigned: 'amber', picked_up: 'amber', arrived: 'amber', failed: 'red', delivered: 'green', cancelled: 'grey' }

// every bulk delivery on apnadairy: what is on the way, what is late, and what failed
export default function Deliveries() {
  const { data, error, loading } = useLoad(adminDeliveries)
  const [tab, setTab] = useState('moving')
  const [q, setQ] = useState('')
  const [tracking, setTracking] = useState(null)
  const rows = useMemo(() => data ?? [], [data])
  const moving = rows.filter((r) => ['confirmed', 'dispatched'].includes(r.status))
  const late = rows.filter((r) => r.late)
  const failed = rows.filter((r) => r.failed_times > 0)
  const done = rows.filter((r) => r.status === 'delivered')
  const onTime = done.filter((r) => r.on_time).length
  const lists = { moving, late, failed, done, all: rows }
  const needle = q.trim().toLowerCase()
  const shown = (lists[tab] ?? rows).filter((r) => !needle || [r.order_no, r.seller, r.buyer, r.driver, r.delivery_city].some((x) => String(x ?? '').toLowerCase().includes(needle)))

  return (
    <>
      <PageHeader title="Deliveries" description="Every bulk order from packing to delivery: sellers deliver with their own drivers, or the buyer collects. Open one to see its steps, times and where it was delivered." />
      <div className="mb-6"><StatRow cols={4}>
        <StatCard label="In progress" value={moving.length} note={`${moving.filter((r) => ['assigned', 'picked_up', 'arrived'].includes(r.step)).length} with a driver now`} />
        <StatCard label="Late" value={late.length} tone={late.length ? 'haldi' : 'plain'} note="Past the delivery date" />
        <StatCard label="Failed attempts" value={failed.reduce((n, r) => n + Number(r.failed_times), 0)} note={`On ${failed.length} order${failed.length === 1 ? '' : 's'}`} />
        <StatCard label="Delivered on time" value={done.length ? `${Math.round((onTime / done.length) * 100)}%` : '—'} note={`${onTime} of ${done.length} delivered`} />
      </StatRow></div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented value={tab} onChange={setTab} options={[
          { value: 'moving', label: 'In progress', count: moving.length },
          { value: 'late', label: 'Late', count: late.length },
          { value: 'failed', label: 'Failed', count: failed.length },
          { value: 'done', label: 'Delivered', count: done.length },
          { value: 'all', label: 'All', count: rows.length },
        ]} />
        <label className="relative min-w-[200px] flex-1 sm:ml-auto sm:max-w-[280px]">
          <span className="sr-only">Search deliveries</span>
          <Icon name="search" size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <input className="input pl-10" placeholder="Search order, seller, buyer, driver" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      </div>

      <Alert>{error}</Alert>
      <div className="panel overflow-x-auto">
        <table className="table min-w-[880px]">
          <thead><tr><th>Order</th><th>Seller → buyer</th><th>Load</th><th>Delivery</th><th>Driver</th><th>Now</th><th></th></tr></thead>
          <tbody>
            {loading && !data && <SkeletonRows cols={7} />}
            {data && shown.length === 0 && <tr><td colSpan={7}><EmptyState title="Nothing here">No deliveries match.</EmptyState></td></tr>}
            {shown.map((r) => (
              <tr key={r.id}>
                <td className="num font-semibold">{r.order_no}<p className="text-[12px] font-normal text-muted">{dateTime(r.created_at)}</p></td>
                <td><p className="font-semibold">{r.seller}</p><p className="text-[13px] text-muted">to {r.buyer}, {r.delivery_city}</p></td>
                <td className="num">{qtyText(r.quantity_l, r.unit)}<p className="text-[13px] text-muted">{r.product === 'milk' ? milkLabel[r.milk_type] : productLabel[r.product]}</p></td>
                <td className="num">{date(r.delivery_date)}<p className="text-[13px] text-muted">{METHOD[r.method]?.short}</p></td>
                <td>{r.driver ? <><p>{r.driver}</p><p className="text-[12.5px] text-muted">{r.vehicle}</p></> : <span className="text-muted">—</span>}</td>
                <td>
                  <div className="flex flex-wrap items-center gap-1.5"><Badge tone={tone[r.step]}>{stepShort(r.step, r.method)}</Badge>{r.late && <Badge tone="red">Late</Badge>}</div>
                  <p className="mt-1 text-[12px] text-muted">{r.step === 'failed' || (r.status === 'cancelled' && r.fail_reason) ? r.fail_reason : r.last_at ? `Updated ${dateTime(r.last_at)}` : ''}</p>
                </td>
                <td className="text-right"><button className="btn-secondary btn-sm" onClick={() => setTracking(r)}>Track</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {tracking && (
        <TrackSheet key={tracking.id} viewer="admin" onClose={() => setTracking(null)}
          order={{ ...tracking, status: tracking.status, requirement: { unit: tracking.unit, product: tracking.product, milk_type: tracking.milk_type }, buyer: { business_name: tracking.buyer } }} />
      )}
    </>
  )
}
