import { useCallback, useEffect, useState } from 'react'
import { useUi } from '../../context/UiContext'
import { adminRiders, docLabel, riderDecision, signedUrl, vehicleLabel } from '../../lib/riders'
import { flushEmailOutbox } from '../../lib/notify'
import { date, relative } from '../../lib/format'
import Alert from '../../components/Alert'
import Badge from '../../components/Badge'
import EmptyState from '../../components/EmptyState'

const cnicText = (v) => (/^\d{13}$/.test(v ?? '') ? `${v.slice(0, 5)}-${v.slice(5, 12)}-${v.slice(12)}` : v)

function DocThumb({ doc }) {
  const [url, setUrl] = useState(null)
  useEffect(() => { let on = true; signedUrl('rider-docs', doc.path).then((u) => on && setUrl(u)).catch(() => {}); return () => { on = false } }, [doc.path])
  return (
    <a href={url ?? undefined} target="_blank" rel="noreferrer" className="group block">
      {url ? <img src={url} alt={docLabel[doc.doc_type] ?? doc.doc_type} onError={() => setUrl(null)} className="aspect-[4/3] w-full rounded-xl border border-line object-cover group-hover:opacity-90" />
        : <span className="skeleton block aspect-[4/3] w-full rounded-xl" />}
      <span className="mt-1 block text-[11.5px] text-muted">{docLabel[doc.doc_type] ?? doc.doc_type}</span>
    </a>
  )
}

// riders sign up in the ApnaDairy app with their vehicle and papers. the admin checks the photos and approves
// or rejects with a reason; approved riders can go online and offer fares on app deliveries in their city.
export default function RiderApprovals({ status }) {
  const { toast, confirm } = useUi()
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(null)

  const load = useCallback(async () => {
    try { setRows(((await adminRiders()) ?? []).filter((r) => r.status === status)); setError('') } catch (e) { setError(e.message); setRows([]) }
  }, [status])
  useEffect(() => { load() }, [load])

  const act = async (r, approve) => {
    let reason = null
    if (!approve) {
      const answer = await confirm({ title: `Reject ${r.full_name}?`, body: 'Say why. The rider sees it in the app and by email, and can fix it and send again.',
        input: 'e.g. The identity card photo is blurred. Take it again in good light.', inputRequired: 10, confirmLabel: 'Reject', danger: true })
      if (!answer) return
      reason = typeof answer === 'string' ? answer : null
    }
    setBusy(r.id)
    try {
      await riderDecision(r.id, approve, reason)
      toast(approve ? `${r.full_name} approved. They can go online in the app.` : `${r.full_name} rejected. They were told why.`)
      flushEmailOutbox()
      await load()
    } catch (e) { toast(e.message, 'error') }
    setBusy(null)
  }

  if (!rows) return <div className="grid gap-3 md:grid-cols-2">{[0, 1].map((i) => <div key={i} className="skeleton h-[260px] rounded-[20px]" />)}</div>
  return (
    <>
      <Alert>{error}</Alert>
      {rows.length === 0 && (
        <div className="panel"><EmptyState title={`No ${status} riders`}>
          {status === 'pending' ? 'Riders sign up in the ApnaDairy app with their vehicle and papers. They show up here once they send them.' : 'Nothing here yet.'}
        </EmptyState></div>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {rows.map((r) => (
          <article key={r.id} className={`panel p-5 ${busy === r.id ? 'pointer-events-none opacity-60' : ''}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[17px] font-semibold">{r.full_name}</p>
                <p className="num text-[13.5px] text-muted">{r.phone ?? 'No phone'}{r.cnic ? ` · CNIC ${cnicText(r.cnic)}` : ''}</p>
                <p className="truncate text-[13.5px] text-muted">{r.email}</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Badge status={r.status} />
                {r.status === 'active' && <Badge tone={r.online ? 'green' : 'grey'}>{r.online ? 'Online' : 'Offline'}</Badge>}
              </div>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-2xl bg-cream px-4 py-3 text-[13.5px]">
              <div><dt className="text-[12px] text-muted">City</dt><dd className="font-medium">{r.city ?? 'Not given'}</dd></div>
              <div><dt className="text-[12px] text-muted">Vehicle</dt><dd className="font-medium">{vehicleLabel[r.vehicle_type] ?? 'Vehicle'} {r.vehicle_model ?? ''}</dd><dd className="num text-[12.5px] text-muted">{r.vehicle_plate ?? 'No plate yet'}</dd></div>
              <div><dt className="text-[12px] text-muted">WhatsApp</dt><dd className="num font-medium">{r.whatsapp ?? '—'}</dd></div>
              <div><dt className="text-[12px] text-muted">Papers sent</dt><dd className={`num font-medium ${r.submitted ? '' : 'text-amber'}`}>{r.submitted ? date(r.submitted) : 'Not yet'}</dd></div>
              {r.status === 'active' && <div><dt className="text-[12px] text-muted">Deliveries</dt><dd className="num font-medium">{r.deliveries}{r.rating ? ` · ${r.rating}★` : ''}</dd></div>}
              {r.status === 'active' && r.location_at && <div><dt className="text-[12px] text-muted">Last location</dt><dd className="font-medium">{relative(r.location_at)}</dd></div>}
            </dl>
            {r.documents?.length > 0 && (
              <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {r.documents.map((d) => <DocThumb key={d.doc_type} doc={d} />)}
              </div>
            )}
            {r.rejection_reason && status === 'rejected' && <p className="mt-3 rounded-2xl bg-[#f8e2dc] px-4 py-2.5 text-[13px] text-danger"><b>Reason:</b> {r.rejection_reason}. Waiting for them to send again.</p>}
            {r.status === 'pending' && (
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <button className="btn-danger btn-sm" onClick={() => act(r, false)} disabled={!r.submitted}>Reject</button>
                <button className="btn-primary btn-sm" onClick={() => act(r, true)} disabled={!r.submitted}
                  title={r.submitted ? undefined : 'They have not sent their papers yet'}>Approve</button>
              </div>
            )}
          </article>
        ))}
      </div>
    </>
  )
}
