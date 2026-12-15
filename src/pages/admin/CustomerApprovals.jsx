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
                    <p className="font-semibold text-ink">{[r.first_name, r.last_name].filter(Boolean).join(' ') || '—'}</p>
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
                    {links.length ? (
                      <span className="flex flex-col gap-1">
                        {links.map(([key, label]) => (
                          <a key={key} href={docs[key]} target="_blank" rel="noopener noreferrer"
                            className="text-[13px] font-semibold text-forest hover:underline">{label}</a>
                        ))}
                      </span>
                    ) : <span className="text-[13px] text-muted">No files</span>}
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
    </>
  )
}
