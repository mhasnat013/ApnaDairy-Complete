import { useEffect, useState } from 'react'
import { useLoad } from '../../lib/useLoad'
import { shopChats } from '../../lib/riders'
import { relative } from '../../lib/format'
import { orderStatusLabel } from '../../lib/center'
import PageHeader from '../../components/PageHeader'
import Alert from '../../components/Alert'
import EmptyState from '../../components/EmptyState'
import ChatThread from '../../components/ChatThread'
import Icon from '../../components/Icon'

const who = { customer: '', rider: 'Rider: ', shop: 'You: ' }

// messages from customers of the ApnaDairy app: questions to the shop, and chats about one order
// (the order's rider is in those too). the app shows the customer a notification for each answer.
export default function Chats() {
  const list = useLoad(shopChats)
  const [open, setOpen] = useState(null)
  const quiet = list.reload
  useEffect(() => {
    const t = setInterval(() => quiet(true), 15000)
    return () => clearInterval(t)
  }, [quiet])

  const key = (c) => `${c.order_id ?? 'direct'}-${c.customer_id}`
  const current = open && (list.data ?? []).find((c) => key(c) === open)

  return (
    <>
      <PageHeader title="Customer chats" description="Customers message your shop from the ApnaDairy app. Chats about an order include its rider." />
      <Alert>{list.error}</Alert>
      {!list.loading && list.data?.length === 0 && (
        <div className="panel"><EmptyState title="No chats yet">When a customer writes to your shop in the app, the chat shows here.</EmptyState></div>
      )}
      {(list.loading || list.data?.length > 0) && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
          <ul className="panel grid content-start grid-cols-[minmax(0,1fr)] gap-1 p-2">
            {list.loading && !list.data && [0, 1, 2].map((i) => <li key={i} className="skeleton h-16 rounded-2xl" />)}
            {list.data?.map((c) => (
              <li key={key(c)} className="min-w-0">
                <button onClick={() => setOpen(key(c))}
                  className={`w-full rounded-2xl px-3 py-2.5 text-left hover:bg-cream ${open === key(c) ? 'bg-cream' : ''}`}>
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate font-semibold">{c.customer_name}</p>
                    <span className="shrink-0 text-[12px] text-muted">{relative(c.last_at)}</span>
                  </div>
                  <p className="text-[12px] font-semibold text-forest">{c.order_id ? `About an order · ${orderStatusLabel[c.order_status] ?? ''}` : 'Message to your shop'}</p>
                  <p className="truncate text-[13px] text-muted">{who[c.last_role] ?? ''}{c.last_body}</p>
                </button>
              </li>
            ))}
          </ul>
          <section className="panel p-4">
            {current ? (
              <>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[17px] font-semibold">{current.customer_name}</p>
                    {current.customer_phone && <a className="num text-[13.5px] text-forest hover:underline" href={`tel:${current.customer_phone}`}>{current.customer_phone}</a>}
                  </div>
                  {current.order_id && <a className="btn-secondary btn-sm" href="/manager/orders"><Icon name="cart" size={16} />Shop orders</a>}
                </div>
                <ChatThread key={open} orderId={current.order_id ?? undefined} customerId={current.order_id ? undefined : current.customer_id}
                  closed={['delivered', 'cancelled'].includes(current.order_status)} height={420} />
              </>
            ) : (
              <EmptyState title="Pick a chat">Choose a customer on the left to read and answer.</EmptyState>
            )}
          </section>
        </div>
      )}
    </>
  )
}
