// Customer <-> manager direct chats (outside any single order — order
// threads live on the order page). Thread list on the left, the open
// thread on the right; on a phone the thread takes the screen with a
// back link. Data comes from the customer API with the staff key
// (src/lib/chat.js); until that env is set, the page says so honestly.
import { useCallback, useEffect, useRef } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useLoad } from '../../lib/useLoad'
import { listDirectThreads, fetchDirectChat, sendDirectChat, staffApiConfigured } from '../../lib/chat'
import { relative } from '../../lib/format'
import PageHeader from '../../components/PageHeader'
import Badge from '../../components/Badge'
import Alert from '../../components/Alert'
import Icon from '../../components/Icon'
import EmptyState from '../../components/EmptyState'
import ChatPanel from '../../components/ChatPanel'
import { activeOrders, orderStatusLabel, orderTone } from '../../lib/center'
import { usePortal } from '../../lib/portal'

export default function ManagerChats() {
  const { threadId } = useParams()
  const { t } = usePortal()
  const live = useLoad(() => activeOrders().catch(() => []), [])
  const threads = useLoad(() => (staffApiConfigured ? listDirectThreads() : Promise.resolve([])), [])
  const rows = threads.data ?? []

  // Poll both lists every 4s so new direct chats, unread counts and new
  // live-order chats appear without a reload. Guarded: no overlapping
  // refreshes (a slow response can never land after a newer one), and no
  // polling while the tab is hidden — visibilitychange refreshes at once
  // when the manager comes back.
  const refreshingRef = useRef(false)
  const initialLoadingRef = useRef(true)
  initialLoadingRef.current = live.loading || threads.loading
  const liveReload = live.reload
  const threadsReload = threads.reload
  const refreshLists = useCallback(async () => {
    if (refreshingRef.current || initialLoadingRef.current || document.hidden) return
    refreshingRef.current = true
    try { await Promise.allSettled([liveReload(true), threadsReload(true)]) }
    finally { refreshingRef.current = false }
  }, [liveReload, threadsReload])
  useEffect(() => {
    const t = setInterval(refreshLists, 4000)
    const onVisible = () => { if (!document.hidden) refreshLists() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVisible) }
  }, [refreshLists])
  const open = rows.find((t) => String(t.id) === String(threadId)) ?? null

  return (
    <>
      <PageHeader title={t('Customer chats')} description="Direct messages between customers and your shop, plus the three-way chat on every live order." />
      <section className="panel gloss mb-4 overflow-hidden" aria-label={t('Live order chats')}>
        <div className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
          <img src="/media/cold-chain-delivery.webp" alt="" className="h-16 w-24 shrink-0 rounded-2xl object-cover" />
          <div className="min-w-0 flex-1">
            <h2 className="display flex items-center gap-2 text-[19px] text-forest-deep"><span className="g-dots" aria-hidden><i /><i /><i /><i /></span>{t('Live order chats')}</h2>
            <p className="mt-0.5 text-[13.5px] text-muted">{t('You, the customer and the rider in one thread while the order is being delivered. It closes and its messages are cleared on delivery or cancellation.')}</p>
          </div>
        </div>
        {(live.data ?? []).length === 0 ? (
          <p className="border-t border-line px-5 py-4 text-[13.5px] text-muted"><b>{t('No live order chats')}.</b> {t('When an order is being prepared or delivered, its three-way chat appears here.')}</p>
        ) : (
          <ul className="divide-y divide-line border-t border-line">
            {(live.data ?? []).map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{o.customer_name}</span>
                <span className="block truncate text-[13px] text-muted">{o.delivery_address ?? ''}</span></span>
                <Badge tone={orderTone[o.status]}>{orderStatusLabel[o.status]}</Badge>
                <Link to={`/manager/orders/${o.id}`} className="btn-haldi btn-sm"><Icon name="chat" size={15} />{t('Open order chat')}</Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <h2 className="display mb-3 text-[19px] text-forest-deep">{t('Direct customer chats')}</h2>
      <Alert>{threads.error}</Alert>
      {!staffApiConfigured ? (
        <div className="panel">
          <EmptyState title="Chat is not connected yet">
            The customer API address or the staff key is not set on the web admin. Customer chats appear here once it is — nothing is faked in the meantime.
          </EmptyState>
        </div>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[340px_1fr]">
          <section className={`panel overflow-hidden ${threadId ? 'hidden lg:block' : ''}`} aria-label="Chat threads">
            {threads.loading && <div className="grid gap-3 p-4">{[1, 2, 3].map((t) => <div key={t} className="skeleton h-16 rounded-[16px]" />)}</div>}
            {!threads.loading && rows.length === 0 && !threads.error && (
              <EmptyState title="No customer chats yet">When a customer messages your shop directly, the thread appears here.</EmptyState>
            )}
            <ul className="divide-y divide-line">
              {rows.map((t) => (
                <li key={t.id}>
                  <Link to={`/manager/chats/${t.id}`}
                    className={`block px-4 py-3.5 transition-colors hover:bg-cream ${String(t.id) === String(threadId) ? 'bg-haldi-soft/60' : ''}`}>
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold">{t.customerName}</span>
                      {t.unread > 0 && <Badge tone="amber">{t.unread} new</Badge>}
                    </span>
                    <span className="mt-0.5 flex items-center justify-between gap-2 text-[13px] text-muted">
                      <span className="truncate">{t.lastMessage || 'No messages yet'}</span>
                      {t.lastAt && <span className="num shrink-0 text-[12px]">{relative(t.lastAt)}</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section className={`panel p-4 sm:p-5 ${threadId ? '' : 'hidden lg:block'}`} aria-label="Open chat">
            {!threadId ? (
              <EmptyState title="Pick a chat">Choose a customer on the left to read and reply.</EmptyState>
            ) : (
              <>
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link to="/manager/chats" className="text-[13px] font-semibold text-forest hover:underline lg:hidden">← All chats</Link>
                    <h2 className="display truncate text-[19px] text-forest-deep">{open?.customerName ?? 'Customer chat'}</h2>
                    {open?.customerPhone && (
                      <a href={`tel:${open.customerPhone}`} className="num text-[13px] font-semibold text-forest hover:underline">{open.customerPhone}</a>
                    )}
                  </div>
                  {open?.orderId && (
                    <Link to={`/manager/orders/${open.orderId}`} className="btn-secondary btn-sm shrink-0">
                      <Icon name="cart" size={15} />Open order
                    </Link>
                  )}
                </div>
                <ChatPanel key={threadId} heightClass="max-h-[52svh]"
                  emptyText="No messages in this thread yet. Write the first one below."
                  load={() => fetchDirectChat(threadId)}
                  send={async (text) => { const r = await sendDirectChat(threadId, text); refreshLists(); return r }} />
              </>
            )}
          </section>
        </div>
      )}
    </>
  )
}
