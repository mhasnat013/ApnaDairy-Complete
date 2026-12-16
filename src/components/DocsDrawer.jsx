import { useEffect, useState } from 'react'
import { docLabel, listDocs, openDoc, signedDocUrl } from '../lib/docs'

// admin side panel: shows one applicant's documents as previews;
// clicking a preview opens the full file
function DocItem({ doc, onError }) {
  const [url, setUrl] = useState(null)
  const [broken, setBroken] = useState(false)
  useEffect(() => {
    let on = true
    signedDocUrl(doc).then((u) => on && setUrl(u)).catch(() => on && setBroken(true))
    return () => { on = false }
  }, [doc])
  const label = docLabel[doc.doc_type] ?? doc.doc_type
  const isImage = !doc.mime_type || doc.mime_type.startsWith('image/')
  return (
    <li>
      <button onClick={() => openDoc(doc).catch((e) => onError(e.message))}
        className="w-full rounded-[10px] border border-line p-3 text-left hover:border-forest">
        {url && isImage && !broken
          ? <img src={url} alt={label} onError={() => setBroken(true)}
              className="aspect-[4/3] w-full rounded-xl border border-line object-cover hover:opacity-90" />
          : <span className="flex aspect-[4/3] w-full items-center justify-center rounded-xl border border-dashed border-line text-[12.5px] text-muted">
              {broken || !isImage ? 'No preview — open the file' : 'Loading preview…'}
            </span>}
        <p className="mt-2 text-sm font-semibold text-ink">{label}</p>
        <p className="mt-1 truncate text-[13px] text-muted">
          {doc.file_name}, {(doc.size_bytes / 1024).toFixed(0)} KB, uploaded {new Date(doc.uploaded_at).toLocaleDateString('en-GB')}
        </p>
        <p className="mt-1 text-[13px] font-semibold text-forest">Open full file</p>
      </button>
    </li>
  )
}

export default function DocsDrawer({ row, onClose }) {
  const [docs, setDocs] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    listDocs(row.user_id).then(setDocs).catch((e) => setError(e.message))
  }, [row.user_id])

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-ink/40" onClick={onClose} />
      <aside className="absolute inset-y-0 right-0 w-full max-w-md overflow-y-auto bg-surface p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="display text-[28px] text-ink">{row.center_name ?? row.business_name}</h2>
            <p className="mt-1 text-sm text-muted">Documents from {row.profile?.full_name}, {row.profile?.phone}</p>
          </div>
          <button onClick={onClose} className="btn-secondary btn-sm">Close</button>
        </div>

        {error && <p className="mt-4 text-sm text-danger">{error}</p>}
        {!docs && !error && <p className="mt-6 text-sm text-muted">Loading…</p>}
        {docs?.length === 0 && (
          <div className="mt-6 rounded-[10px] border border-dashed border-line p-6 text-center text-sm text-muted">
            No documents uploaded yet.
          </div>
        )}

        <ul className="mt-6 grid grid-cols-2 gap-3">
          {docs?.map((d) => <DocItem key={d.id} doc={d} onError={setError} />)}
        </ul>
      </aside>
    </div>
  )
}
