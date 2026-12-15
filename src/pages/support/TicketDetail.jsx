import { useEffect, useRef, useState } from 'react'
import { Link, useOutletContext, useParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useUi } from '../../context/UiContext'
import { useLoad } from '../../lib/useLoad'
import { supportThread, replyTicket, setTicketStatus, topics, ticketState, orderText, addTicketPhotos, photoLinks, rateTicket, ratingWords, ticketMilkTests } from '../../lib/support'
import { DECISION, decisionTitle, waterLabel } from '../../lib/center'
import { roleLabel } from '../../lib/roles'
import { rs, date, dateTime, cap } from '../../lib/format'
import { qtyText, perUnit, milkLabel } from '../../lib/b2b'
import PageHeader from '../../components/PageHeader'
import Badge from '../../components/Badge'
import Alert from '../../components/Alert'
import Loader from '../../components/Loader'
import ProductImage from '../../components/ProductImage'
import PhotoPicker from '../../components/PhotoPicker'
import Icon from '../../components/Icon'

// one ticket: the conversation, a reply box and the details. used by admins, sellers and buyers.
export default function TicketDetail() {
  const { id } = useParams()
  const { profile } = useAuth()
  const { toast, confirm } = useUi()
  const { refreshSupport } = useOutletContext() ?? {}
  const admin = profile.role === 'super_admin'
  const list = admin ? '/admin/complaints' : profile.role === 'business' ? '/business/support' : '/manager/support'
  const { data, loading, error, reload } = useLoad(() => supportThread(id), [id])
  const [text, setText] = useState('')
  const [photos, setPhotos] = useState([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const end = useRef(null)
  const count = data?.messages?.length ?? 0
  useEffect(() => { if (count) end.current?.scrollIntoView({ block: 'nearest' }) }, [count])
  // links to the photos on this ticket
  const paths = (data?.messages ?? []).flatMap((m) => m.photos ?? [])
  const { data: links } = useLoad(() => photoLinks(paths), [paths.join('|')])
  // the milk tests behind the order: for apnadairy and the seller of the order
  const tk = data?.ticket
  const showTests = !!tk && (admin || tk.about_me) && !!(tk.bulk_order_id || tk.shop_order_id)
  const tests = useLoad(() => (showTests ? ticketMilkTests(id) : Promise.resolve(null)), [id, showTests])

  if (loading && !data) return <Loader />
  if (error || !data?.ticket) return (
    <>
      <PageHeader back={{ to: list, label: admin ? 'Complaints & support' : 'Support' }} title="Ticket not found" />
      <Alert>{error || 'This ticket does not exist, or you cannot see it.'}</Alert>
    </>
  )

  const t = data.ticket
  const viewer = admin ? 'admin' : t.mine ? 'user' : 'seller'
  const st = ticketState(t, viewer)
  const resolved = t.status === 'resolved'
  const canChange = admin || t.mine
  const canReply = !(viewer === 'seller' && resolved)
  const o = t.order_info

  const send = async (e) => {
    e.preventDefault()
    if (!text.trim() && !photos.length) return setErr('Write a message first.')
    setErr(''); setBusy(true)
    try {
      await replyTicket(t.id, text.trim() || (photos.length > 1 ? 'Photos' : 'Photo'))
      setText('')
      try { await addTicketPhotos(t.id, profile.id, photos); setPhotos([]) } catch (e3) { setErr(`Your message was sent, but the photos were not: ${e3.message}`) }
      await reload(); refreshSupport?.()
    } catch (e2) { setErr(e2.message) }
    setBusy(false)
  }
  const change = async (status) => {
    if (status === 'resolved' && !(await confirm({ title: 'Mark this ticket resolved?', body: t.mine ? 'Do this once your problem is sorted. You can still write again to reopen it.' : 'The person who opened it can still write again to reopen it.', confirmLabel: 'Mark resolved' }))) return
    setBusy(true)
    try { await setTicketStatus(t.id, status); await reload(); refreshSupport?.(); toast(status === 'resolved' ? 'Ticket resolved.' : 'Ticket reopened.') } catch (e2) { toast(e2.message, 'error') }
    setBusy(false)
  }

  return (
    <>
      <PageHeader back={{ to: admin ? list : `${list}${viewer === 'seller' ? '?tab=about' : ''}`, label: admin ? 'Complaints & support' : 'Support' }}
        title={t.subject} description={`Ticket #${t.ticket_no} · ${topics[t.topic]} · opened ${date(t.created_at)}`}>
        {canChange && !resolved && <button className="btn-secondary" onClick={() => change('resolved')} disabled={busy}>Mark resolved</button>}
        {canChange && resolved && <button className="btn-secondary" onClick={() => change('open')} disabled={busy}>Reopen</button>}
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="panel flex min-w-0 flex-col p-0">
          <ol className="flex flex-col gap-4 p-4 sm:p-6" aria-label="Messages">
            {data.messages.map((m) => {
              const own = viewer === 'admin' ? m.side === 'admin' : m.mine
              return (
                <li key={m.id} className={`flex max-w-[88%] flex-col gap-1 sm:max-w-[78%] ${own ? 'items-end self-end' : 'items-start'}`}>
                  <p className="flex items-center gap-1.5 px-1 text-[12.5px] text-muted">
                    {m.side === 'admin' && !own && <span className="rounded-full bg-haldi px-1.5 py-px text-[10.5px] font-bold text-forest-deep">ApnaDairy</span>}
                    <span className="font-semibold text-ink/80">{own && viewer !== 'admin' ? 'You' : m.author}</span>
                    <span className="num">{dateTime(m.created_at)}</span>
                  </p>
                  <p className={`whitespace-pre-wrap break-words rounded-[18px] px-4 py-3 text-[14.5px] leading-relaxed ${own ? 'rounded-br-md bg-forest text-cream' : m.side === 'admin' ? 'rounded-bl-md bg-haldi-soft text-ink' : 'rounded-bl-md bg-cream-2 text-ink'}`}>{m.body}</p>
                  {m.photos?.length > 0 && (
                    <div className={`flex flex-wrap gap-2 ${own ? 'justify-end' : ''}`}>
                      {m.photos.map((p, i) => links?.[p]
                        ? <a key={p} href={links[p]} target="_blank" rel="noreferrer" className="block h-24 w-24 overflow-hidden rounded-2xl border border-line bg-cream-2 transition-opacity hover:opacity-90" title="Open the photo">
                            <img src={links[p]} alt={`Photo ${i + 1} from ${own && viewer !== 'admin' ? 'you' : m.author}`} className="h-full w-full object-cover" loading="lazy" />
                          </a>
                        : <span key={p} className="grid h-24 w-24 place-items-center rounded-2xl border border-line bg-cream-2 text-muted"><Icon name="camera" size={20} /></span>)}
                    </div>
                  )}
                </li>
              )
            })}
            <li ref={end} aria-hidden />
          </ol>

          <div className="mt-auto border-t border-line p-4 sm:p-5">
            {resolved && t.mine && <RateHelp t={t} onDone={reload} />}
            {resolved && <p className="mb-3 rounded-2xl bg-cream px-4 py-3 text-[13.5px] text-muted">
              {viewer === 'seller' ? 'This ticket is resolved.' : t.mine ? 'This ticket is resolved. Write again if the problem is back, and it opens again.' : 'Resolved. Replying opens it again.'}
            </p>}
            {canReply && (
              <form onSubmit={send} noValidate className="grid gap-3">
                <Alert>{err}</Alert>
                <label htmlFor="reply" className="sr-only">Your reply</label>
                <textarea id="reply" className="input min-h-[96px] py-3" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)}
                  placeholder={viewer === 'seller' ? 'Reply to the buyer. ApnaDairy sees this too.' : viewer === 'admin' ? 'Reply as ApnaDairy support' : 'Write a reply'} />
                <PhotoPicker files={photos} onChange={setPhotos} onError={(m) => setErr(m)} disabled={busy} />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-[12.5px] text-muted">{viewer === 'seller' ? 'Only the buyer or ApnaDairy can mark this resolved.' : ''}</span>
                  <button className="btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send reply'}</button>
                </div>
              </form>
            )}
          </div>
        </section>

        <aside className="space-y-4 lg:sticky lg:top-10 lg:self-start">
          <div className="panel p-5">
            <div className="flex items-center justify-between gap-3"><p className="text-[13px] text-muted">Status</p><Badge tone={st.tone}>{st.label}</Badge></div>
            <dl className="mt-4 grid gap-3 text-[14px]">
              <Row k="Opened by" v={<>{t.opener_org || t.opener_name}<span className="block text-[12.5px] font-normal text-muted">{t.opener_org ? `${t.opener_name}, ` : ''}{t.opener_role === 'area_manager' ? 'Area manager' : roleLabel[t.opener_role] ?? cap(t.opener_role)}</span></>} />
              {admin && t.opener_email && <Row k="Email" v={<a href={`mailto:${t.opener_email}`} className="text-forest hover:underline">{t.opener_email}</a>} />}
              {admin && t.opener_phone && <Row k="Phone" v={<a href={`tel:${t.opener_phone}`} className="num text-forest hover:underline">{t.opener_phone}</a>} />}
              {t.center_name && <Row k="About" v={t.center_name} />}
              <Row k="Last update" v={<span className="num">{dateTime(t.updated_at)}</span>} />
              {resolved && t.resolved_at && <Row k="Resolved" v={<span className="num">{dateTime(t.resolved_at)}</span>} />}
              {admin && resolved && <Row k="Rating" v={t.rating ? <><Stars value={t.rating} size={15} /><span className="block text-[12.5px] font-normal text-muted">{ratingWords[t.rating]}</span></> : <span className="font-normal text-muted">Not rated yet</span>} />}
            </dl>
            {admin && t.rating_note && <p className="mt-3 rounded-2xl bg-cream px-3.5 py-2.5 text-[13.5px] text-ink/85">“{t.rating_note}”</p>}
          </div>

          {o && (
            <div className="panel p-5">
              <p className="text-[13px] text-muted">The order</p>
              {o.kind === 'bulk' ? (
                <div className="mt-3 flex items-start gap-3">
                  <ProductImage category={o.product} size={48} />
                  <div className="min-w-0 text-[14px]">
                    <p className="font-semibold">{orderText(o).replace('Bulk order: ', '')}</p>
                    <p className="num text-muted">{qtyText(o.quantity, o.unit)} at {rs(o.price)}/{perUnit(o.unit)}</p>
                    <p className="text-muted">{o.buyer} from {o.seller}</p>
                    <p className="mt-1"><Badge status={o.status} /></p>
                  </div>
                </div>
              ) : (
                <div className="mt-3 text-[14px]">
                  <p className="font-semibold">{orderText(o)}</p>
                  <p className="text-muted">{o.buyer} from {o.seller}</p>
                  <p className="mt-1"><Badge status={o.status} /></p>
                </div>
              )}
              {!admin && o.kind === 'bulk' && <Link to={profile.role === 'business' ? '/business/orders' : '/manager/bulk-orders'} className="mt-3 inline-block text-[13.5px] font-semibold text-forest hover:underline">Open bulk orders</Link>}
            </div>
          )}

          {showTests && <MilkTests state={tests} admin={admin} kind={o?.kind} seller={o?.seller} />}
        </aside>
      </div>
    </>
  )
}

const Row = ({ k, v }) => (
  <div className="flex justify-between gap-4 border-b border-line pb-3 last:border-0 last:pb-0"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
)

// stars for a rating, read-only
function Stars({ value, size = 18 }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => <Icon key={n} name="star" size={size} className={n <= value ? 'fill-haldi text-haldi' : 'text-line'} />)}
    </span>
  )
}

// the person who opened the ticket rates the help once it is resolved (they can change it)
function RateHelp({ t, onDone }) {
  const { toast } = useUi()
  const [edit, setEdit] = useState(!t.rating)
  const [stars, setStars] = useState(t.rating ?? 0)
  const [hover, setHover] = useState(0)
  const [note, setNote] = useState(t.rating_note ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const save = async () => {
    if (!stars) return setErr('Choose 1 to 5 stars.')
    setErr(''); setBusy(true)
    try { await rateTicket(t.id, stars, note); toast('Thank you. Your rating helps ApnaDairy do better.'); setEdit(false); await onDone() } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  if (!edit) return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line px-4 py-3">
      <p className="flex flex-wrap items-center gap-2 text-[14px]"><span className="text-muted">You rated the help</span> <Stars value={t.rating} size={16} /> <span className="font-semibold">{ratingWords[t.rating]}</span></p>
      <button type="button" className="btn-ghost btn-sm" onClick={() => setEdit(true)}>Change</button>
    </div>
  )
  const shown = hover || stars
  return (
    <div className="mb-3 rounded-2xl border border-haldi/60 bg-haldi-soft/40 px-4 py-4">
      <p className="text-[15px] font-semibold text-ink">How was the help from ApnaDairy?</p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <div className="flex" role="radiogroup" aria-label="Rating" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} star${n > 1 ? 's' : ''}, ${ratingWords[n]}`}
              onClick={() => setStars(n)} onMouseEnter={() => setHover(n)} className="rounded-full p-1 transition-transform hover:scale-110">
              <Icon name="star" size={28} className={n <= shown ? 'fill-haldi text-haldi' : 'text-muted/50'} />
            </button>
          ))}
        </div>
        <span className="text-[14px] font-semibold text-ink/80">{shown ? ratingWords[shown] : ''}</span>
      </div>
      <label htmlFor="rate-note" className="sr-only">Anything to add?</label>
      <input id="rate-note" className="input mt-3 w-full" maxLength={500} placeholder="Anything to add? (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
      <Alert>{err}</Alert>
      <div className="mt-3 flex justify-end gap-2">
        {t.rating && <button type="button" className="btn-ghost btn-sm" onClick={() => { setEdit(false); setStars(t.rating); setNote(t.rating_note ?? '') }}>Cancel</button>}
        <button type="button" className="btn-primary btn-sm" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Send rating'}</button>
      </div>
    </div>
  )
}

// the milk behind an order, as tested on the iot device: proof for apnadairy and the seller when a buyer complains
function MilkTests({ state, admin, kind, seller }) {
  const { data, loading, error } = state
  const tests = data?.tests ?? []
  return (
    <div className="panel p-5">
      <p className="flex items-center gap-2 text-[13px] text-muted"><Icon name="chip" size={15} className="text-forest" /> Milk test proof</p>
      {loading && !data && <p className="mt-3 text-[13.5px] text-muted">Loading the tests…</p>}
      {error && <p className="mt-3 text-[13.5px] text-muted">{error}</p>}
      {data && !data.milk && <p className="mt-3 text-[13.5px] text-muted">This order is not milk, so there are no IoT tests for it.</p>}
      {data?.milk && (
        <>
          <p className="mt-2 text-[13.5px] leading-relaxed text-ink/80">
            IoT tests of the {(data.milk_types ?? []).map((m) => (milkLabel[m] ?? m).toLowerCase()).join(' and ')} {admin ? `${seller ?? 'the seller'} had` : 'you had'} in stock in the 2 days before this order was {kind === 'bulk' ? 'sent' : 'placed'} on {date(data.at)}.
          </p>
          {tests.length === 0 && <p className="mt-3 rounded-2xl bg-cream px-3.5 py-3 text-[13.5px] text-muted">No tests in those 2 days.</p>}
          <ul className="mt-3 grid gap-2.5">
            {tests.map((x, i) => {
              const d = DECISION[x.final_decision]
              return (
                <li key={i} className="rounded-2xl border border-line px-3.5 py-3 text-[13.5px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="num font-semibold">{dateTime(x.tested_at)}</span>
                    {d ? <Badge tone={d.tone}>{d.label}</Badge> : <Badge tone="grey">Tested</Badge>}
                  </div>
                  <p className="mt-0.5 text-[12.5px] text-muted">
                    {x.kind === 'retest' ? 'Retest of milk on sale' : 'Bought from a farmer'} · {qtyText(x.litres, 'litre')} {(milkLabel[x.milk_type] ?? '').toLowerCase()}{x.grade ? ` · ${cap(x.grade)}` : ''}
                  </p>
                  <dl className="mt-2 grid gap-1 text-[12.5px]">
                    {x.freshness_score != null && <Fact k="Freshness" v={`${Math.round(x.freshness_score)}/100${x.model_quality ? `, ${x.model_quality}` : ''}`} />}
                    {x.shelf_life_h != null && <Fact k="Shelf life" v={`${Math.round(x.shelf_life_h)} h`} />}
                    {x.water_chance != null && <Fact k="Water" v={`${waterLabel(x.water_chance)} (${Math.round(x.water_chance)}%)`} />}
                    {x.ph != null && <Fact k="pH, temperature" v={`${Number(x.ph).toFixed(2)}${x.temperature_c != null ? `, ${Number(x.temperature_c).toFixed(1)} °C` : ''}`} />}
                  </dl>
                  {x.final_reason && x.final_decision !== 'ACCEPT' && <p className="mt-1.5 text-[12.5px] text-muted">{decisionTitle(x)}: {x.final_reason}</p>}
                </li>
              )
            })}
          </ul>
          <p className="mt-3 text-[12px] text-muted">Only milk that passed was bought into stock. Farmers’ names are not shown.</p>
        </>
      )}
    </div>
  )
}
const Fact = ({ k, v }) => (
  <div className="flex justify-between gap-3"><dt className="shrink-0 text-muted">{k}</dt><dd className="num text-right font-medium text-ink/85">{v}</dd></div>
)
