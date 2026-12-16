import { useEffect, useState, useCallback } from 'react'
import { useUi } from '../../context/UiContext'
import { SkeletonRows } from '../../components/Skeleton'
import Alert from '../../components/Alert'
import Badge from '../../components/Badge'
import EmptyState from '../../components/EmptyState'
import { date, cap } from '../../lib/format'
import { listCustomers, setCustomerVerification, apiStatus } from '../../lib/rider'

const docLinks = [
  ['cnic_front_url', 'CNIC (front)'],
  ['cnic_back_url', 'CNIC (back)'],
  ['profile_photo_url', 'Photo'],
]

// SuperAdmin customer verification: customers sign up in the app and submit
// KYC (name, phone, addresses, CNIC front/back, photo). This tab reads the
// MOBILE customer_profiles + latest submission through the customer API
// staff endpoints; Approve / Reject writes the verification_status the
// app's buying gate checks — only approved customers can place orders.
export default function CustomerApprovals({ status }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(null)
  const [viewing, setViewing] = useState(null)
  const { toast, confirm } = useUi()

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const { items } = await listCustomers(apiStatus(status))
      setRows(items)
      setError('')
    } catch (e) {
      setError(e.message)
      setRows([])
    }
    setLoading(false)
  }, [status])

  useEffect(() => { load() }, [load])

  const act = async (row, next) => {
    const name = [row.first_name, row.last_name].filter(Boolean).join(' ') || row.email || 'This customer'
    let reason = null
    if (next === 'suspended') {
      const answer = await confirm({
        title: `Suspend ${name}?`,
        body: 'They cannot place orders until you reactivate them.',
        input: 'Reason (optional, shown to them)',
        confirmLabel: 'Suspend', danger: true,
      })
      if (!answer) return
      reason = typeof answer === 'string' ? answer : null
    }
    if (next === 'rejected') {
      const answer = await confirm({
        title: `Reject ${name}?`,
        body: 'Say why. The reason is shown to them in the app, and they can submit verification again.',
        input: 'e.g. The CNIC photo is not clear.',
        inputRequired: 10,
        confirmLabel: 'Reject', danger: true,
      })
      if (!answer) return
      reason = typeof answer === 'string' ? answer : null
    }
    setBusy(row.id)
    try {
      await setCustomerVerification(row.id, next, reason)
      toast(next === 'approved' ? (row.verification_status === 'suspended' ? `${name} reactivated — they can buy again.` : `${name} approved — they can buy now.`) : next === 'suspended' ? `${name} suspended.` : `${name} rejected.`)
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
            <tr><th>Customer</th><th>Verification details</th><th>Documents</th><th>Applied</th><th>Status</th><th className="text-right">Action</th></tr>
          </thead>
          <tbody>
            {loading && <SkeletonRows cols={6} />}
            {!loading && rows.length === 0 && (
              <tr><td colSpan={6}><EmptyState title={`No ${status} customers`}>{status === 'pending' ? 'New customer sign-ups from the app appear here for verification.' : `No customers are ${status}.`}</EmptyState></td></tr>
            )}
            {!loading && rows.map((r) => {
              const sub = r.verification_submission
              const docs = sub?.documents ?? {}
              const links = docLinks.filter(([key]) => docs[key])
              const awaiting = r.verification_status === 'pending' || r.verification_status === 'submitted'
              return (
                <tr key={r.id}>
                  <td>
                    <button onClick={() => setViewing(r)} className="text-left font-semibold text-ink hover:underline" title="View documents">{[r.first_name, r.last_name].filter(Boolean).join(' ') || '—'}</button>
                    <p className="text-[13px] text-muted">{r.email}</p>
                    {(docs.phone ?? r.phone) && <p className="text-[13px] text-muted"><a className="num hover:underline" href={`tel:${docs.phone ?? r.phone}`}>{docs.phone ?? r.phone}</a></p>}
                    {r.city && <p className="text-[13px] text-muted">{cap(r.city)}</p>}
                  </td>
                  <td className="max-w-[260px]">
                    {sub ? (
                      <>
                        <p className="text-[13.5px]">{docs.full_name ?? '—'}</p>
                        <p className="text-[13px] text-muted">{docs.address ?? ''}</p>
                        {docs.notes && <p className="text-[13px] text-muted">{docs.notes}</p>}
                      </>
                    ) : <span className="text-[13px] text-muted">Not submitted yet</span>}
                  </td>
                  <td>
                    <button onClick={() => setViewing(r)} className="text-left hover:underline">
                      <span className="flex items-center gap-2">
                        <span className={`h-2 w-2 rounded-full ${links.length === docLinks.length ? 'bg-forest-2' : links.length ? 'bg-amber' : 'bg-danger'}`} />
                        <span className="text-xs">{links.length} file{links.length === 1 ? '' : 's'}</span>
                      </span>
                      <span className={`text-xs ${links.length ? 'text-forest' : 'text-amber'}`}>{links.length ? 'View documents' : 'Not submitted yet'}</span>
                    </button>
                  </td>
                  <td className="num text-muted">{date(sub?.created_at ?? r.created_at)}</td>
                  <td>
                    <Badge status={r.verification_status}>{r.verification_status === 'approved' ? 'Active' : undefined}</Badge>
                    {(r.verification_status === 'rejected' || r.verification_status === 'suspended') && sub?.rejection_reason && (
                      <p className="mt-1 max-w-[220px] text-[12px] text-muted">{sub.rejection_reason}</p>
                    )}
                  </td>
                  <td>
                    <div className={`flex justify-end gap-2 ${busy === r.id ? 'pointer-events-none opacity-50' : ''}`}>
                      {awaiting && (
                        <>
                          <button onClick={() => act(r, 'approved')} className="btn-primary btn-sm" disabled={!sub}
                            title={sub ? undefined : 'They have not submitted verification yet'}>Approve</button>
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
      {viewing && <CustomerDocsDrawer row={viewing} onClose={() => setViewing(null)} />}
    </>
  )
}

// Same side-panel shell as DocsDrawer, for one customer's KYC documents.
// Previews use the signed URLs the staff API returns; clicking a preview
// opens the full file. A slot with no upload says so — never a fake file.
function CustomerDocsDrawer({ row, onClose }) {
  const docs = row.verification_submission?.documents ?? {}
  const name = [row.first_name, row.last_name].filter(Boolean).join(' ') || 'Customer'
  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-ink/40" onClick={onClose} />
      <aside className="absolute inset-y-0 right-0 w-full max-w-md overflow-y-auto bg-surface p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="display text-[28px] text-ink">{name}</h2>
            <p className="mt-1 text-sm text-muted">Documents from {row.email}{(docs.phone ?? row.phone) ? `, ${docs.phone ?? row.phone}` : ''}</p>
          </div>
          <button onClick={onClose} className="btn-secondary btn-sm">Close</button>
        </div>
        <ul className="mt-6 grid grid-cols-2 gap-3">
          {docLinks.map(([key, label]) => (
            <li key={key}>
              {docs[key] ? (
                <a href={docs[key]} target="_blank" rel="noopener noreferrer"
                  className="block rounded-[10px] border border-line p-3 hover:border-forest">
                  <img src={docs[key]} alt={label}
                    onError={(e) => { e.currentTarget.style.display = 'none' }}
                    className="aspect-[4/3] w-full rounded-xl border border-line object-cover hover:opacity-90" />
                  <p className="mt-2 text-sm font-semibold text-ink">{label}</p>
                  <p className="mt-1 text-[13px] font-semibold text-forest">Open full file</p>
                </a>
              ) : (
                <div className="rounded-[10px] border border-dashed border-line p-3">
                  <span className="flex aspect-[4/3] w-full items-center justify-center rounded-xl text-[12.5px] text-muted">Not uploaded</span>
                  <p className="mt-2 text-sm font-semibold text-ink">{label}</p>
                </div>
              )}
            </li>
          ))}
        </ul>
      </aside>
    </div>
  )
}
