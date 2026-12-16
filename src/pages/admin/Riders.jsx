import { useEffect, useState, useCallback } from 'react'
import { useUi } from '../../context/UiContext'
import { SkeletonRows } from '../../components/Skeleton'
import Alert from '../../components/Alert'
import Badge from '../../components/Badge'
import EmptyState from '../../components/EmptyState'
import { date, relative, rs, cap } from '../../lib/format'
import { timeOf } from '../../lib/center'
import { riderDocLabel } from '../../lib/docs'
import {
  listRiders, setRiderVerification, unassignedOrders, apiStatus,
} from '../../lib/rider'

// SuperAdmin riders: who delivers app orders. Riders sign up in the app;
// this page reads the MOBILE rider_profiles through the customer API staff
// endpoints, and Approve / Reject writes the same verification_status the
// app's incoming/accept gate checks — approval takes effect immediately.
// The single rider screen: the Riders tab inside Approvals. The parent
// owns the tab + status filter. (The old standalone /admin/riders screen
// and Aqsa's unrouted RiderApprovals duplicate were removed.)
export default function Riders({ status }) {
  const [rows, setRows] = useState([])
  const [docsByRider, setDocsByRider] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [viewing, setViewing] = useState(null)
  const [waiting, setWaiting] = useState([])
  const [busy, setBusy] = useState(null)
  const { toast, confirm } = useUi()

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const { items } = await listRiders(apiStatus(status))
      setRows(items)
      const grouped = {}
      items.forEach((r) => { grouped[r.id] = r.documents ?? [] })
      setDocsByRider(grouped)
      setError('')
    } catch (e) {
      setError(e.message)
      setRows([])
    }
    try { setWaiting(await unassignedOrders()) } catch { setWaiting([]) }
    setLoading(false)
  }, [status])

  useEffect(() => { load() }, [load])

  const act = async (row, next) => {
    const name = row.full_name ?? row.email ?? 'This rider'
    let reason = null
    if (next === 'suspended') {
      const answer = await confirm({
        title: `Suspend ${name}?`,
        body: 'They cannot take deliveries until you reactivate them.',
        input: 'Reason (optional, shown to them)',
        confirmLabel: 'Suspend', danger: true,
      })
      if (!answer) return
      reason = typeof answer === 'string' ? answer : null
    }
    if (next === 'rejected') {
      const answer = await confirm({
        title: `Reject ${name}?`,
        body: 'Say why. The reason is shown to them, and a rejection is final — they cannot be approved later.',
        input: 'e.g. The bike copy photo is not clear and the CNIC does not match the name.',
        inputRequired: 10,
        confirmLabel: 'Reject', danger: true,
      })
      if (!answer) return
      reason = typeof answer === 'string' ? answer : null
    }
    setBusy(row.id)
    try {
      await setRiderVerification(row.id, next, reason)
      toast(next === 'approved' ? (row.verification_status === 'suspended' ? `${name} reactivated.` : `${name} approved.`) : next === 'suspended' ? `${name} suspended.` : `${name} rejected.`)
      load()
    } catch (e) { toast(e.message, 'error') }
    setBusy(null)
  }

  return (
    <>
      <Alert>{error}</Alert>

      <div className="panel mt-3 overflow-x-auto">
        <table className="table min-w-[860px]">
          <thead>
            <tr><th>Rider</th><th>Bike</th><th>Documents</th><th>Applied</th><th>Status</th><th className="text-right">Action</th></tr>
          </thead>
          <tbody>
            {loading && <SkeletonRows cols={6} />}
            {!loading && rows.length === 0 && (
              <tr><td colSpan={6}><EmptyState title={`No ${status} riders`}>{status === 'pending' ? 'New rider sign-ups from the app appear here for approval.' : `No riders are ${status}.`}</EmptyState></td></tr>
            )}
            {!loading && rows.map((r) => {
              const docs = docsByRider[r.id] ?? []
              return (
                <tr key={r.id}>
                  <td>
                    <button onClick={() => setViewing(r)} className="text-left font-semibold text-ink hover:underline" title="View documents">{r.full_name ?? '—'}</button>
                    <p className="text-[13px] text-muted">{r.email}</p>
                    {r.phone && <p className="text-[13px] text-muted"><a className="num hover:underline" href={`tel:${r.phone}`}>{r.phone}</a></p>}
                    {r.city && <p className="text-[13px] text-muted">{cap(r.city)}</p>}
                  </td>
                  <td>
                    <p className="text-[13.5px]">{r.bike_model ?? '—'}</p>
                    {r.bike_plate && <p className="num text-[13px] text-muted">{r.bike_plate}</p>}
                  </td>
                  <td>
                    <button onClick={() => setViewing(r)} className="text-left hover:underline">
                      <span className="flex items-center gap-2">
                        <span className={`h-2 w-2 rounded-full ${r.verification_status === 'submitted' ? 'bg-forest-2' : docs.length ? 'bg-amber' : 'bg-danger'}`} />
                        <span className="text-xs">{docs.length} file{docs.length === 1 ? '' : 's'}</span>
                      </span>
                      <span className={`text-xs ${r.verification_status === 'submitted' ? 'text-forest' : 'text-amber'}`}>{r.verification_status === 'submitted' ? 'Submitted' : docs.length ? 'Uploaded, not submitted' : 'Not submitted yet'}</span>
                    </button>
                  </td>
                  <td className="num text-muted">{date(r.created_at)}</td>
                  <td>
                    <Badge status={r.verification_status}>{r.verification_status === 'approved' ? 'Active' : undefined}</Badge>
                    {(r.verification_status === 'rejected' || r.verification_status === 'suspended') && r.rejection_reason && <p className="mt-1 max-w-[220px] text-[12px] text-muted">{r.rejection_reason}</p>}
                  </td>
                  <td>
                    <div className={`flex justify-end gap-2 ${busy === r.id ? 'pointer-events-none opacity-50' : ''}`}>
                      {(r.verification_status === 'pending' || r.verification_status === 'submitted') && (
                        <>
                          <button onClick={() => act(r, 'approved')} className="btn-primary btn-sm" disabled={r.verification_status !== 'submitted'}
                            title={r.verification_status === 'submitted' ? undefined : 'They have not submitted their documents yet'}>Approve</button>
                          <button onClick={() => act(r, 'rejected')} className="btn-danger btn-sm">Reject</button>
                        </>
                      )}
                      {r.verification_status === 'approved' && (
                        <button onClick={() => act(r, 'suspended')} className="btn-secondary btn-sm">Suspend</button>
                      )}
                      {r.verification_status === 'suspended' && (
                        <button onClick={() => act(r, 'approved')} className="btn-primary btn-sm">Reactivate</button>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <section className="panel mt-5 overflow-x-auto">
        <div className="px-5 pt-4">
          <h2 className="text-[15px] font-semibold">Waiting for a rider</h2>
          <p className="mt-1 text-[13.5px] text-muted">
            Delivery orders broadcast to riders that nobody has accepted yet.
          </p>
        </div>
        <table className="table mt-3 min-w-[680px]">
          <thead><tr><th>Customer</th><th>Items</th><th className="text-right">Delivery fee</th><th>When</th></tr></thead>
          <tbody>
            {loading && <SkeletonRows cols={4} />}
            {!loading && waiting.length === 0 && (
              <tr><td colSpan={4}><EmptyState title="Nothing waiting">No open app orders are waiting for a rider.</EmptyState></td></tr>
            )}
            {!loading && waiting.map((o) => (
              <tr key={o.order_id}>
                <td>
                  <p className="font-semibold text-ink">{o.customer_name ?? 'Customer'}</p>
                  <p className="text-[13px] text-muted">Order #{o.order_number ?? '—'}</p>
                </td>
                <td className="max-w-[280px] truncate text-[13.5px]">{o.items_summary ?? '—'}</td>
                <td className="num text-right font-semibold">{o.delivery_fee != null ? rs(o.delivery_fee) : '—'}</td>
                <td className="num text-muted">{timeOf(o.created_at)} · {relative(o.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {viewing && <RiderDocsDrawer row={viewing} docs={docsByRider[viewing.id] ?? []} onClose={() => setViewing(null)} />}
    </>
  )
}

// Same side-panel shell as DocsDrawer, for one rider's documents. Files stay
// in the private rider-documents bucket; the staff API returns a 1-hour
// signed URL per document.
function RiderDocsDrawer({ row, docs, onClose }) {
  const [error, setError] = useState('')
  const open = (d) => {
    if (d.url) window.open(d.url, '_blank', 'noopener')
    else setError('This document link could not be created. Refresh and try again.')
  }
  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-ink/40" onClick={onClose} />
      <aside className="absolute inset-y-0 right-0 w-full max-w-md overflow-y-auto bg-surface p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="display text-[28px] text-ink">{row.full_name ?? 'Rider'}</h2>
            <p className="mt-1 text-sm text-muted">Documents from {row.email}{row.phone ? `, ${row.phone}` : ''}</p>
          </div>
          <button onClick={onClose} className="btn-secondary btn-sm">Close</button>
        </div>

        {error && <p className="mt-4 text-sm text-danger">{error}</p>}
        {docs.length === 0 && (
          <div className="mt-6 rounded-[10px] border border-dashed border-line p-6 text-center text-sm text-muted">
            No documents uploaded yet.
          </div>
        )}

        <ul className="mt-6 grid grid-cols-2 gap-3">
          {docs.map((d) => (
            <li key={d.id}>
              <button onClick={() => open(d)}
                className="w-full rounded-[10px] border border-line p-3 text-left hover:border-forest">
                {d.url
                  ? <img src={d.url} alt={riderDocLabel[d.doc_type] ?? cap(d.doc_type)}
                      onError={(e) => { e.currentTarget.style.display = 'none' }}
                      className="aspect-[4/3] w-full rounded-xl border border-line object-cover hover:opacity-90" />
                  : <span className="flex aspect-[4/3] w-full items-center justify-center rounded-xl border border-dashed border-line text-[12.5px] text-muted">Preview not available</span>}
                <p className="mt-2 text-sm font-semibold text-ink">{riderDocLabel[d.doc_type] ?? cap(d.doc_type)}</p>
                <p className="mt-1 truncate text-[13px] text-muted">
                  {d.uploaded_at ? `Uploaded ${date(d.uploaded_at)}` : 'Uploaded'}
                </p>
                <p className="mt-1 text-[13px] font-semibold text-forest">Open full file</p>
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  )
}
