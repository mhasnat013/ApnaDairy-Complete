import { useEffect, useState, useCallback } from 'react'
import { useUi } from '../../context/UiContext'
import { SkeletonRows } from '../../components/Skeleton'
import PageHeader from '../../components/PageHeader'
import Alert from '../../components/Alert'
import Badge from '../../components/Badge'
import Segmented from '../../components/Segmented'
import EmptyState from '../../components/EmptyState'
import { date, relative, rs, cap } from '../../lib/format'
import { timeOf, orderStatusLabel, orderTone } from '../../lib/center'
import { riderDocLabel, openRiderDoc } from '../../lib/docs'
import {
  listRiders, listRiderDocs, setRiderVerification, unassignedOrders, riderStatusLabel,
} from '../../lib/rider'

const statuses = ['pending', 'approved', 'rejected']

// SuperAdmin riders: who delivers app orders. Riders sign up in the
// customer app; their profiles are mirrored into the web project's `riders`
// table (supabase/47_riders.sql, staged) the same way shop_orders are
// mirrored. Approve / reject goes through the existing set_verification RPC,
// the same call the Approvals page makes. Until the mirror runs, the list is
// honestly empty — no rider is invented here.
export default function Riders() {
  const [status, setStatus] = useState('pending')
  const [rows, setRows] = useState([])
  const [counts, setCounts] = useState({ pending: 0, approved: 0, rejected: 0 })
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
      const [pending, approved, rejected] = await Promise.all([
        listRiders('pending'), listRiders('approved'), listRiders('rejected'),
      ])
      setCounts({ pending: pending.length, approved: approved.length, rejected: rejected.length })
      const rowsFor = { pending, approved, rejected }[status]
      setRows(rowsFor)
      setError('')
      const ids = rowsFor.map((r) => r.id)
      if (ids.length) {
        const all = (await Promise.all(ids.map((id) => listRiderDocs(id).catch(() => [])))).flat()
        const grouped = {}
        all.forEach((d) => { (grouped[d.rider_id] ??= []).push(d) })
        setDocsByRider(grouped)
      } else setDocsByRider({})
    } catch (e) {
      // the mirror table does not exist until supabase/47 is applied
      setError(e.message?.includes('does not exist')
        ? 'Rider records are not mirrored to the web admin yet — apply supabase/47_riders.sql in the Supabase SQL editor first.'
        : e.message)
      setRows([])
    }
    try { setWaiting(await unassignedOrders()) } catch { setWaiting([]) }
    setLoading(false)
  }, [status])

  useEffect(() => { load() }, [load])

  const act = async (row, next) => {
    const name = row.full_name ?? row.email ?? 'This rider'
    let reason = null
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
      toast(next === 'approved' ? `${name} approved.` : `${name} rejected.`)
      load()
    } catch (e) { toast(e.message, 'error') }
    setBusy(null)
  }

  return (
    <>
      <PageHeader title="Riders" description="Riders deliver app orders. Approve them only after checking their bike, CNIC and selfie documents." />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented value={status} onChange={setStatus}
          options={statuses.map((s) => ({ value: s, label: riderStatusLabel[s], count: counts[s] }))} />
      </div>

      <Alert>{error}</Alert>

      <div className="panel mt-3 overflow-x-auto">
        <table className="table min-w-[860px]">
          <thead>
            <tr><th>Rider</th><th>Bike</th><th>Documents</th><th>Applied</th><th>Status</th><th className="text-right">Action</th></tr>
          </thead>
          <tbody>
            {loading && <SkeletonRows cols={6} />}
            {!loading && rows.length === 0 && (
              <tr><td colSpan={6}><EmptyState title={`No ${status} riders`}>{status === 'pending' ? 'New rider sign-ups appear here once their profiles are mirrored.' : `No riders are ${status}.`}</EmptyState></td></tr>
            )}
            {!loading && rows.map((r) => {
              const docs = docsByRider[r.id] ?? []
              return (
                <tr key={r.id}>
                  <td>
                    <p className="font-semibold text-ink">{r.full_name ?? '—'}</p>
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
                        <span className={`h-2 w-2 rounded-full ${r.docs_submitted_at ? 'bg-forest-2' : docs.length ? 'bg-amber' : 'bg-danger'}`} />
                        <span className="text-xs">{docs.length} file{docs.length === 1 ? '' : 's'}</span>
                      </span>
                      <span className={`text-xs ${r.docs_submitted_at ? 'text-forest' : 'text-amber'}`}>{r.docs_submitted_at ? 'Submitted' : docs.length ? 'Uploaded, not submitted' : 'Not submitted yet'}</span>
                    </button>
                  </td>
                  <td className="num text-muted">{date(r.created_at)}</td>
                  <td>
                    <Badge status={r.verification_status} />
                    {r.verification_status === 'rejected' && r.rejection_reason && <p className="mt-1 max-w-[220px] text-[12px] text-muted">{r.rejection_reason}</p>}
                  </td>
                  <td>
                    <div className={`flex justify-end gap-2 ${busy === r.id ? 'pointer-events-none opacity-50' : ''}`}>
                      {r.verification_status === 'pending' && (
                        <>
                          <button onClick={() => act(r, 'approved')} className="btn-primary btn-sm" disabled={!r.docs_submitted_at}
                            title={r.docs_submitted_at ? undefined : 'They have not submitted their documents yet'}>Approve</button>
                          <button onClick={() => act(r, 'rejected')} className="btn-danger btn-sm">Reject</button>
                        </>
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
            Open app orders with no rider assigned yet. Rider assignment is not mirrored to the web admin yet,
            so every open app order is listed here — an order leaves this list once the mirror carries its ride.
          </p>
        </div>
        <table className="table mt-3 min-w-[680px]">
          <thead><tr><th>Customer</th><th className="text-right">Total</th><th>When</th><th>Status</th></tr></thead>
          <tbody>
            {loading && <SkeletonRows cols={4} />}
            {!loading && waiting.length === 0 && (
              <tr><td colSpan={4}><EmptyState title="Nothing waiting">No open app orders are waiting for a rider.</EmptyState></td></tr>
            )}
            {!loading && waiting.map((o) => (
              <tr key={o.id}>
                <td>
                  <p className="font-semibold text-ink">{o.customer_name}</p>
                  <p className="max-w-[260px] truncate text-[13px] text-muted">{o.delivery_address ?? 'App order'}</p>
                </td>
                <td className="num text-right font-semibold">{rs(o.total_amount)}</td>
                <td className="num text-muted">{timeOf(o.created_at)} · {relative(o.created_at)}</td>
                <td><Badge tone={orderTone[o.status]}>{orderStatusLabel[o.status]}</Badge></td>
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
// in the private rider-documents bucket and open through a 60-second signed
// URL (or the view_url on the mirror row when the mirror carries one).
function RiderDocsDrawer({ row, docs, onClose }) {
  const [error, setError] = useState('')
  const open = (d) => openRiderDoc(d).catch((e) => setError(e.message))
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

        <ul className="mt-6 space-y-2">
          {docs.map((d) => (
            <li key={d.id}>
              <button onClick={() => open(d)}
                className="w-full rounded-[10px] border border-line p-4 text-left hover:border-forest">
                <p className="text-sm font-semibold text-ink">{riderDocLabel[d.doc_type] ?? cap(d.doc_type)}</p>
                <p className="mt-1 truncate text-[13px] text-muted">
                  {d.file_name}, {(Number(d.size_bytes) / 1024).toFixed(0)} KB, uploaded {date(d.uploaded_at)}
                </p>
                <p className="mt-2 text-[13px] font-semibold text-forest">Open file</p>
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  )
}
