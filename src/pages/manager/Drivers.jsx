import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLoad } from '../../lib/useLoad'
import { useAuth } from '../../context/AuthContext'
import { useUi } from '../../context/UiContext'
import { myCenter } from '../../lib/center'
import { myDrivers, saveDriver, setDriverActive, removeDriver, vehicleText, callLink } from '../../lib/delivery'
import { prettyPhone } from '../../lib/validate'
import { SkeletonRows } from '../../components/Skeleton'
import PageHeader from '../../components/PageHeader'
import StatCard, { StatRow } from '../../components/StatCard'
import Alert from '../../components/Alert'
import Badge from '../../components/Badge'
import EmptyState from '../../components/EmptyState'
import Sheet from '../../components/Sheet'
import Icon from '../../components/Icon'
import DriverForm from '../../components/delivery/DriverForm'

// the seller's own drivers and vehicles. drivers have no login: each delivery sends them a private link on whatsapp.
export default function Drivers() {
  const { profile } = useAuth()
  const { toast, confirm } = useUi()
  const { data: center } = useLoad(() => myCenter(profile.id), [profile.id])
  const { data, error, loading, reload } = useLoad(myDrivers)
  const [editing, setEditing] = useState(null)   // {} for a new driver
  const active = (data ?? []).filter((d) => d.active)
  const busy = (data ?? []).filter((d) => d.busy > 0)
  const done = (data ?? []).reduce((n, d) => n + d.delivered, 0)

  const save = async (f) => {
    await saveDriver(center.id, { ...f, id: editing?.id })
    toast(editing?.id ? 'Driver updated.' : `${f.full_name} added.`)
    setEditing(null); reload()
  }
  const toggle = async (d) => {
    try { await setDriverActive(d.id, !d.active); toast(d.active ? `${d.full_name} is paused and will not show when you assign a driver.` : `${d.full_name} can take deliveries again.`); reload() } catch (e) { toast(e.message, 'error') }
  }
  const remove = async (d) => {
    const ok = await confirm({ title: `Remove ${d.full_name}?`, body: d.busy ? 'They are on a delivery now. Their link keeps working for it, but you cannot assign them again.' : 'Past deliveries keep their name. You cannot assign them again.', confirmLabel: 'Remove', danger: true })
    if (!ok) return
    try { await removeDriver(d.id); toast('Driver removed.'); reload() } catch (e) { toast(e.message, 'error') }
  }

  return (
    <>
      <PageHeader title="Drivers" back={{ to: '/manager/bulk-orders', label: 'Bulk orders' }}
        description="Your own drivers and vehicles for bulk orders. They need no account: when you assign one, they get a private link on WhatsApp to mark each step.">
        <button className="btn-primary gap-1.5" onClick={() => setEditing({})}><Icon name="plus" size={16} /> Add driver</button>
      </PageHeader>
      <div className="mb-6"><StatRow cols={3}>
        <StatCard label="Ready to drive" value={active.length} note={`${(data ?? []).length - active.length} paused`} />
        <StatCard label="On a delivery now" value={busy.length} note={busy.length ? busy.map((d) => d.full_name.split(' ')[0]).join(', ') : 'Nobody is out right now'} />
        <StatCard label="Deliveries done" value={done} note="By all your drivers" />
      </StatRow></div>
      <Alert>{error}</Alert>
      <div className="panel overflow-x-auto">
        <table className="table min-w-[760px]">
          <thead><tr><th>Driver</th><th>Vehicle</th><th>Phone</th><th>Status</th><th className="text-right">Delivered</th><th></th></tr></thead>
          <tbody>
            {loading && !data && <SkeletonRows cols={6} />}
            {data?.length === 0 && (
              <tr><td colSpan={6}><EmptyState title="No drivers yet" action={<button className="btn-primary" onClick={() => setEditing({})}>Add your first driver</button>}>
                Add the people who take your bulk orders to buyers. Buyers who collect from your shop need no driver.</EmptyState></td></tr>
            )}
            {data?.map((d) => (
              <tr key={d.id} className={d.active ? '' : 'opacity-60'}>
                <td><div className="flex items-center gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-cream-2 text-forest"><Icon name="truck" size={17} /></span>
                  <div><p className="font-semibold">{d.full_name}</p>{d.is_sample && <p className="text-[12px] text-muted">Sample driver</p>}</div>
                </div></td>
                <td className="num">{vehicleText(d)}</td>
                <td className="num whitespace-nowrap"><a href={callLink(d.phone)} className="hover:text-forest hover:underline">{prettyPhone(d.phone)}</a></td>
                <td className="whitespace-nowrap">{!d.active ? <Badge tone="grey">Paused</Badge> : d.busy ? <Badge tone="amber">On a delivery</Badge> : <Badge tone="green">Free</Badge>}</td>
                <td className="num text-right">{d.delivered}</td>
                <td><div className="flex justify-end gap-1.5">
                  <button className="btn-ghost btn-sm" onClick={() => setEditing(d)}>Edit</button>
                  <button className="btn-ghost btn-sm" onClick={() => toggle(d)}>{d.active ? 'Pause' : 'Turn on'}</button>
                  <button className="btn-ghost btn-sm text-danger" onClick={() => remove(d)}>Remove</button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-[13.5px] text-muted">To send an order, open <Link to="/manager/bulk-orders" className="font-semibold text-forest hover:underline">Bulk orders</Link>, pack it and press Assign driver.</p>
      {editing && (
        <Sheet open onClose={() => setEditing(null)} title={editing.id ? `Edit ${editing.full_name}` : 'Add a driver'}
          subtitle="The mobile number gets the delivery link on WhatsApp."
          footer={<><button className="btn-secondary" onClick={() => setEditing(null)}>Cancel</button><button className="btn-primary" form="driver-sheet">Save driver</button></>}>
          <DriverForm id="driver-sheet" driver={editing.id ? editing : null} onSave={save} footer={false} />
        </Sheet>
      )}
    </>
  )
}
