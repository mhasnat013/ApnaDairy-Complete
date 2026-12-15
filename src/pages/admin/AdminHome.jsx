import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { useLoad } from '../../lib/useLoad'
import { rs } from '../../lib/format'
import WelcomeBanner from '../../components/WelcomeBanner'
import Alert from '../../components/Alert'
import StatCard, { StatRow } from '../../components/StatCard'

const count = async (table, filter = {}) => {
  let q = supabase.from(table).select('*', { count: 'exact', head: true })
  Object.entries(filter).forEach(([k, v]) => { q = q.eq(k, v) })
  const { count } = await q
  return count ?? 0
}

export default function AdminHome() {
  const { profile } = useAuth()
  const { data: s, error } = useLoad(async () => {
    const [users, pm, pb, am, bb, open, orders, payments] = await Promise.all([
      count('profiles'),
      count('area_managers', { verification_status: 'pending' }),
      count('business_profiles', { verification_status: 'pending' }),
      count('area_managers', { verification_status: 'active' }),
      count('business_profiles', { verification_status: 'active' }),
      count('bulk_requirements', { status: 'open' }),
      supabase.from('bulk_orders').select('total_amount, status').then(({ data }) => data ?? []),
      // bills a seller paid and sent the transaction id for, waiting for the admin to confirm
      supabase.from('center_invoices').select('id', { count: 'exact', head: true }).eq('status', 'due').not('submitted_at', 'is', null).then(({ count }) => count ?? 0),
    ])
    // sales count once delivered, the same rule as center dashboards and billing
    const live = orders.filter((o) => o.status === 'delivered')
    return { users, pending: pm + pb, am, bb, open, payments, value: live.reduce((n, o) => n + Number(o.total_amount), 0) }
  })

  return (
    <>
      <WelcomeBanner image="/media/dairy-facility.webp" name={profile.full_name.split(' ')[0]}
        line={s ? [s.pending ? `${s.pending} ${s.pending === 1 ? 'account is' : 'accounts are'} waiting for you.` : '',
          s.payments ? `${s.payments} ${s.payments === 1 ? 'payment' : 'payments'} to confirm.` : ''].filter(Boolean).join(' ') || 'Everyone is approved and no payment is waiting. All clear.' : ' '}>
        <Link to="/admin/approvals" className="btn-haldi">Review approvals</Link>
        {s?.payments > 0 && <Link to="/admin/billing" className="btn-on-dark">Confirm payments</Link>}
        <Link to="/admin/analytics" className="btn-on-dark">Analytics</Link>
      </WelcomeBanner>
      {error && <div className="mt-4"><Alert>{error}</Alert></div>}
      <StatRow>
        <StatCard label="Waiting for approval" value={s?.pending} note="centers and businesses" tone="haldi" />
        <StatCard label="Verified centers" value={s?.am} note="area managers" tone="blue" />
        <StatCard label="Verified businesses" value={s?.bb} note="bulk buyers" tone="ggreen" />
        <StatCard label="Registered users" value={s?.users} note="all roles" tone="red" />
      </StatRow>
      <div className="mt-4">
        <StatRow cols={3}>
          <StatCard label="Bulk requests open" value={s?.open} note="taking bids now" tone="blue" />
          <StatCard label="Bulk sales" value={s?.value} format={(n) => rs(Math.round(n))} note="delivered orders" tone="green" />
        </StatRow>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        {[['/admin/approvals', '/media/farmer-hero.webp', 'Approvals', 'Centers, businesses, farmers, customers and riders waiting for a decision.'],
          ['/admin/iot-devices', '/media/ai-quality-monitoring.webp', 'IoT devices', 'Milk-testing devices, readings and calibration health.'],
          ['/admin/analytics', '/media/cold-chain-delivery.webp', 'Analytics', 'Sales, orders and delivery performance across ApnaDairy.']].map(([to, img, title, body]) => (
          <Link key={to} to={to} className="panel group block overflow-hidden rounded-2xl border border-line bg-surface shadow-sm transition-shadow hover:shadow-md">
            <span className="block aspect-[16/9] w-full overflow-hidden bg-cream-2">
              <img src={img} alt={title} loading="lazy" className="h-full w-full object-cover object-center" />
            </span>
            <span className="block p-4"><span className="display block text-[18px] leading-snug text-forest-deep">{title}</span>
            <span className="mt-1 block text-[13.5px] leading-relaxed text-muted">{body}</span></span>
          </Link>
        ))}
      </div>
    </>
  )
}
