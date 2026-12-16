import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useLoad } from '../../lib/useLoad'
import { useAuth } from '../../context/AuthContext'
import { useUi } from '../../context/UiContext'
import {
  farmersWithStats, settings, assessReading, recordCollection, recordFarmerAnswer, collectionById, myCenter, myDevice, startDeviceTest, takeDeviceSample, finishDeviceTest, farmerUsual, OFFER_HOURS, currentShift, billingOverview, milkListings,
  wakeModels, milkLabel, gradeLabel, PARAMS,
} from '../../lib/center'
import { rs, litres, plural } from '../../lib/format'
import PageHeader from '../../components/PageHeader'
import Segmented from '../../components/Segmented'
import Icon from '../../components/Icon'
import Alert from '../../components/Alert'
import Receipt from '../../components/Receipt'
import AiResult from '../../components/AiResult'

const STEPS = ['Farmer and quantity', 'Test the milk', 'Price and offer']

// the four values, each with one word: normal, low or high
function Values({ values }) {
  return (
    <div className="mt-4 grid grid-cols-2 gap-2">
      {PARAMS.map((p) => {
        const v = values[p.key] == null ? null : Number(values[p.key])
        const state = v == null || Number.isNaN(v) ? null : v < p.low ? 'Low' : v > p.high ? 'High' : 'Normal'
        return (
          <div key={p.key} className="rounded-2xl bg-cream px-3.5 py-3">
            <p className="text-[12.5px] text-muted">{p.abbr === 'Temp' ? 'Temperature' : p.abbr}</p>
            <p className="num text-[20px] font-bold text-ink">{v == null || Number.isNaN(v) ? '—' : v.toFixed(p.digits)} <span className="text-[12px] font-medium text-muted">{p.unit}</span></p>
            {state && <p className={`text-[12px] font-semibold ${state === 'Normal' ? 'text-forest' : 'text-danger'}`}>{state}</p>}
          </div>
        )
      })}
    </div>
  )
}

// one short line for a failed test: which probe, and what to do
function failReason(reading) {
  const text = (reading?.problems ?? []).join(' ').toLowerCase()
  if (text.includes('ph')) return 'The pH probe is not reading. Put it fully in the milk.'
  if (text.includes('temperature')) return 'The temperature probe is not reading.'
  if (text.includes('tds')) return 'The TDS probe is not reading. Put it fully in the milk.'
  if (text.includes('far from') || text.includes('unstable') || text.includes('steady')) return 'The values kept jumping. Keep the probes still in the milk.'
  return 'The probes did not give good values. Rinse them and try again.'
}

export default function RecordMilk() {
  const [params] = useSearchParams()
  const nav = useNavigate()
  const { toast, confirm } = useUi()
  const { profile } = useAuth()
  const { data } = useLoad(async () => {
    const [farmers, s, billing, listings, center, device] = await Promise.all([farmersWithStats(), settings(), billingOverview().catch(() => null), milkListings().catch(() => []), myCenter(profile.id).catch(() => null), myDevice().catch(() => null)])
    return { farmers: farmers.filter((f) => f.is_active), settings: s, billing, listings, center, device }
  })
  const [step, setStep] = useState(0)
  const [q, setQ] = useState('')
  const [farmerId, setFarmerId] = useState(params.get('farmer') ?? '')
  const [quantity, setQuantity] = useState('')
  const [shift, setShift] = useState(currentShift())
  const [reading, setReading] = useState(null)
  const scanning = false
  const [receipt, setReceipt] = useState(null)
  const [ai, setAi] = useState(null)
  const [price, setPrice] = useState('')
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(null)
  const [err, setErr] = useState('')

  const farmer = data?.farmers.find((f) => f.id === farmerId)
  const deviceOff = data?.billing && !data.billing.device_active
  const overdue = data?.billing && !data.billing.billing_ok
  const list = useMemo(() => (data?.farmers ?? []).filter((f) => `${f.full_name} ${f.village ?? ''}`.toLowerCase().includes(q.toLowerCase())), [data, q])
  const qty = Number(quantity)
  // the farmer's usual drop-offs first, then common amounts
  const { data: usual } = useLoad(() => (farmerId ? farmerUsual(farmerId).catch(() => []) : Promise.resolve([])), [farmerId])
  const picks = [...(usual ?? []).map((n) => [Number(n), true]), ...[10, 20, 40, 60, 100].map((n) => [n, false])]
    .filter(([n], i, a) => a.findIndex(([m]) => m === n) === i).slice(0, 6)

  const device = data?.device
  const badReading = reading?.status === 'check'
  // the real device: a test runs about a minute. the edge function reads the device every few seconds and
  // stores each sample; at the end the server averages them and only that final reading goes to the ai.
  const [test, setTest] = useState(null)
  const [, setTick] = useState(0)
  const cancelTest = useRef(false)
  useEffect(() => () => { cancelTest.current = true }, [])
  // load the ai models now, so they answer as soon as the test finishes
  useEffect(() => { wakeModels().catch(() => {}) }, [])
  useEffect(() => {
    if (!test) return
    const i = setInterval(() => setTick((n) => n + 1), 250)
    return () => clearInterval(i)
  }, [test])
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const scan = async () => {
    setAi(null); setErr(''); setReading(null)
    cancelTest.current = false
    let t
    wakeModels().catch(() => {})
    try { t = await startDeviceTest({ purpose: 'collection', key: farmerId, milkType: farmer?.milk_type }) } catch (e) { return setErr(e.message) }
    const started = Date.now(), end = started + t.seconds * 1000, samples = []
    let fails = 0
    setTest({ seconds: t.seconds, every: t.every, started, samples: [] })
    while (Date.now() < end) {
      if (cancelTest.current) { setTest(null); return }
      const t0 = Date.now()
      try { samples.push(await takeDeviceSample(t.session)); fails = 0 } catch (e) {
        if (++fails >= 3) { setTest(null); return setErr(e.message) }
      }
      setTest({ seconds: t.seconds, every: t.every, started, samples: [...samples] })
      await sleep(Math.max(0, Math.min(t.every * 1000 - (Date.now() - t0), end - Date.now())))
    }
    if (cancelTest.current) { setTest(null); return }
    setTest((x) => x && { ...x, finishing: true })
    try {
      const r = await finishDeviceTest(t.session, { milkType: farmer?.milk_type })
      setReading({ id: r.id, temperature_c: r.temperature_c, ph: r.ph, ec_ms: r.ec_ms, tds_ppm: r.tds_ppm, reading_at: r.reading_at,
        status: r.status, problems: r.problems ?? [], notes: r.notes ?? [], used: r.samples_used, total: r.samples_total, seconds: t.seconds,
        final_decision: r.final_decision, milk_type: r.milk_type })
    } catch (e) { setErr(e.message) }
    setTest(null)
  }
  // a failed test: a short popup that can be closed, with one button to test again
  useEffect(() => {
    if (reading?.status !== 'check') return
    confirm({ title: 'Test failed', body: failReason(reading), confirmLabel: 'Test again', cancelLabel: 'Close' })
      .then((yes) => { if (yes) scan() })
  }, [reading]) // eslint-disable-line react-hooks/exhaustive-deps
  const testing = !!test
  const left = test ? Math.max(0, Math.ceil((test.started + test.seconds * 1000 - Date.now()) / 1000)) : 0
  const lastGood = test ? [...test.samples].reverse().find((x) => x.valid) : null
  const live = lastGood ? { temperature_c: Number(lastGood.temperature_c), ph: Number(lastGood.ph), tds_ppm: Number(lastGood.tds_ppm), ec_ms: Number(lastGood.tds_ppm) / 640 } : null

  // the ai checked the averaged reading on the server; the database adds the grade and the price
  useEffect(() => {
    if (!reading || !farmer || reading.status === 'check') return
    if (!reading.final_decision) { setErr('The AI could not check this test. Take the reading again.'); return }
    let live = true
    assessReading(reading.id, farmer.milk_type).then((r) => { if (live) { setAi(r); setPrice(r.offer_price ?? '') } }).catch((e) => setErr(e.message))
    return () => { live = false }
  }, [reading, farmer])
  const testAgain = () => { setStep(1); setAi(null); setReading(null); setTimeout(scan, 0) }

  const save = async () => {
    setSaving(true); setErr('')
    try {
      const id = await recordCollection({ farmer: farmerId, quantity: qty, shift, reading, source: 'device', price: ai?.accept ? Number(price) : null, readingId: reading.id })
      setDone({ id, accepted: ai?.accept, until: Date.now() + OFFER_HOURS * 36e5 })
    } catch (e) { setErr(e.message) }
    setSaving(false)
  }
  const listing = data?.listings?.find((l) => l.milk_type === farmer?.milk_type)
  // the farmer answers at the counter; the area manager records it
  const farmerSays = async (yes) => {
    try {
      const r = await recordFarmerAnswer(done.id, yes)
      if (r === 'expired') { toast('This offer had expired, so it was closed.', 'error'); return nav('/manager/collection') }
      if (!yes) { toast(`${farmer.full_name} refused the offer.`); return nav('/manager/collection') }
      const row = await collectionById(done.id)
      setDone({ ...done, answered: true, row })
      setReceipt(row)
    } catch (e) { toast(e.message, 'error') }
  }
  const again = () => { setStep(0); setFarmerId(''); setQuantity(''); setReading(null); setAi(null); setPrice(''); setDone(null); setQ('') }

  if (done) {
    return (
      <div className="mx-auto max-w-[560px] pt-6">
        <div className="panel animate-pop p-7 text-center">
          <span className={`mx-auto grid h-16 w-16 place-items-center rounded-full ${done.accepted ? 'bg-mint-soft text-forest' : 'bg-[#f8e2dc] text-danger'}`}>
            <Icon name={done.accepted ? 'check' : 'x'} size={30} />
          </span>
          <h1 className="display mt-4 text-[28px] text-forest-deep">{done.answered ? 'Farmer accepted' : done.accepted ? 'Show the farmer the offer' : 'Recorded as not bought'}</h1>
          <p className="mt-2 text-muted">
            {done.answered
              ? <>{farmer.full_name} accepted {litres(qty)} at {rs(price)} per litre. Receipt {done.row?.receipt_no} was generated.</>
              : done.accepted
              ? <>{litres(qty)} at {rs(price)} per litre = <b className="text-ink">{rs(Math.round(qty * price))}</b></>
              : <>Not added to your stock.</>}
          </p>
          {done.accepted && !done.answered && (
            <div className="mt-5 rounded-2xl bg-cream px-4 py-3 text-left text-[13px] text-muted">
              <p className="flex items-center gap-2 font-semibold text-ink"><Icon name="clock" size={15} />What did {farmer.full_name.split(' ')[0]} say?</p>
              <p className="mt-1">They can also answer in the app until {new Date(done.until).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}.</p>
              <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
                <button className="btn-primary btn-sm" onClick={() => farmerSays(true)}><Icon name="check" size={15} />Farmer accepted</button>
                <button className="btn-secondary btn-sm" onClick={() => farmerSays(false)}>Farmer refused</button>
              </div>
            </div>
          )}
          {done.answered && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-haldi-soft px-4 py-3 text-left">
              <div>
                <p className="text-[12.5px] text-amber">Now due to {farmer.full_name.split(' ')[0]}</p>
                <p className="display num text-[24px] text-forest-deep">{rs(Math.round(Number(done.row?.total_amount ?? qty * price)))}</p>
              </div>
              <Link to={`/manager/farmers/${farmer.id}`} className="btn-secondary btn-sm"><Icon name="wallet" size={15} />Pay the farmer</Link>
            </div>
          )}
          {done.answered && done.row?.receipt_no && (
            <button className="mt-3 text-[13.5px] font-semibold text-forest hover:underline" onClick={() => setReceipt(done.row)}>View receipt {done.row.receipt_no}</button>
          )}
          {done.accepted && (
            <div className="mt-6 rounded-2xl bg-mint-soft px-4 py-4 text-left text-[14px] text-forest">
              <p><b>{done.answered ? `${litres(qty)} is now in your stock.` : `Joins your stock when ${farmer.full_name.split(' ')[0]} accepts.`}</b></p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link to={`/manager/shop?list=${farmer.milk_type}`} className="btn-primary btn-sm"><Icon name="store" size={15} />{listing ? 'Add litres to the app listing' : 'List it on the app'}</Link>
                <Link to="/manager/bulk-requests" className="btn-secondary btn-sm"><Icon name="gavel" size={15} />Offer to bulk buyers</Link>
              </div>
            </div>
          )}
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button className="btn-ghost" onClick={again}>Record next farmer</button>
            <Link to="/manager/collection" className="btn-ghost">Back to collection</Link>
          </div>
        </div>
        <Receipt kind="collection" data={receipt} center={data?.center} onClose={() => setReceipt(null)} />
      </div>
    )
  }

  return (
    <>
      <PageHeader title="Record milk" back={{ to: '/manager/collection', label: 'Milk collection' }} />

      <ol className="mb-6 grid grid-cols-3 gap-2">
        {STEPS.map((s, i) => (
          <li key={s} className={`flex items-center gap-2 rounded-2xl px-3 py-2.5 text-[13px] font-semibold transition-colors sm:text-[14px] ${i === step ? 'bg-forest text-cream' : i < step ? 'bg-mint-soft text-forest' : 'bg-cream-2 text-muted'}`}>
            <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[12px] ${i === step ? 'bg-haldi text-forest-deep' : i < step ? 'bg-forest text-cream' : 'bg-cream text-muted'}`}>{i < step ? '✓' : i + 1}</span>
            <span className="hidden sm:inline">{s}</span>
          </li>
        ))}
      </ol>
      <Alert>{err}</Alert>
      {overdue && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#f8e2dc] px-4 py-3 text-[14px] text-danger">
          <span className="flex items-center gap-2 font-semibold"><Icon name="alert" size={16} />Your ApnaDairy bill is overdue, so recording milk is paused.</span>
          <Link to="/manager/billing" className="btn-danger btn-sm">Pay now</Link>
        </div>
      )}

      {step === 0 && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <section className="panel p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="display text-[19px] text-forest-deep">Who brought the milk?</h2>
              <Link to="/manager/farmers?tab=requests" className="text-[13.5px] font-semibold text-forest hover:underline">Farmer requests</Link>
            </div>
            <label className="relative mt-4 block">
              <Icon name="search" size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
              <input className="input w-full pl-10" placeholder="Search by name or village" value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
            <div className="mt-4 grid max-h-[420px] gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
              {list.map((f) => (
                <button key={f.id} type="button" onClick={() => setFarmerId(f.id)}
                  className={`flex items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition-all ${farmerId === f.id ? 'border-forest bg-mint-soft ring-2 ring-forest/15' : 'border-line bg-white hover:border-forest/40'}`}>
                  <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-[13px] font-bold ${farmerId === f.id ? 'bg-forest text-cream' : 'bg-cream-2 text-forest'}`}>
                    {f.full_name.split(' ').map((w) => w[0]).slice(0, 2).join('')}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{f.full_name}</span>
                    <span className="block truncate text-[12.5px] text-muted">{milkLabel[f.milk_type]} milk · {f.village ?? 'No village'}</span>
                  </span>
                </button>
              ))}
              {data && list.length === 0 && <p className="col-span-full py-6 text-center text-muted">No farmer found. Add them first.</p>}
            </div>
          </section>

          <section className="panel flex flex-col p-5 sm:p-6">
            <h2 className="display text-[19px] text-forest-deep">How much milk?</h2>
            <div className="mt-4 flex items-end gap-2">
              <input className="input num h-16 w-full text-[30px] font-bold" type="number" min="0.5" max="2000" step="0.5" inputMode="decimal" placeholder="0"
                value={quantity} onChange={(e) => setQuantity(e.target.value)} aria-label="Litres" />
              <span className="pb-4 text-[18px] font-semibold text-muted">litres</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {picks.map(([n, usual]) => (
                <button key={n} type="button" onClick={() => setQuantity(String(n))}
                  className={`rounded-full px-3.5 py-2 text-[13.5px] font-semibold transition-colors ${Number(quantity) === n ? 'bg-forest text-cream' : usual ? 'bg-haldi-soft text-forest-deep hover:bg-haldi/40' : 'bg-cream-2 text-ink hover:bg-mint-soft'}`}>
                  {n} L{usual && <span className="ml-1 text-[11px] font-medium opacity-75">usual</span>}
                </button>
              ))}
            </div>
            {quantity !== '' && !(qty > 0 && qty <= 2000) && <p role="alert" className="mt-2 text-[13px] font-semibold text-danger">Enter between 0.5 and 2,000 litres.</p>}
            <p className="mt-6 text-[13px] font-semibold">Shift</p>
            <div className="mt-2"><Segmented value={shift} onChange={setShift} options={[{ value: 'morning', label: 'Morning' }, { value: 'evening', label: 'Evening' }]} /></div>
            <div className="mt-auto pt-6">
              <button className="btn-primary w-full" disabled={!farmer || !(qty > 0) || qty > 2000} onClick={() => setStep(1)}>
                Next: test the milk <Icon name="arrow" size={17} />
              </button>
            </div>
          </section>
        </div>
      )}

      {step === 1 && farmer && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <section className="furrows relative overflow-hidden rounded-[24px] bg-forest-deep p-6 text-cream">
            <div className="flex items-center justify-between">
              <p className="text-[13px] text-cream/70">IoT milk tester</p>
              <span className="flex items-center gap-1.5 rounded-full bg-cream/10 px-3 py-1 text-[12px] font-semibold"><span className={`h-2 w-2 rounded-full ${device ? 'bg-[#7fd39b]' : 'bg-cream/40'}`} />{device ? `${device.serial} · live` : 'No device linked'}</span>
            </div>
            <p className="display mt-6 text-[26px]">{farmer.full_name}</p>
            <p className="text-cream/70">{litres(qty)} of {milkLabel[farmer.milk_type].toLowerCase()} milk · {shift}</p>
            {testing ? (
              <div className="relative mx-auto mt-8 grid h-40 w-40 place-items-center">
                <svg viewBox="0 0 160 160" className="absolute inset-0 -rotate-90">
                  <circle cx="80" cy="80" r="70" fill="none" stroke="rgb(247 241 227 / .12)" strokeWidth="8" />
                  <circle cx="80" cy="80" r="70" fill="none" stroke="#e2a93b" strokeWidth="8" strokeLinecap="round"
                    strokeDasharray={2 * Math.PI * 70} strokeDashoffset={2 * Math.PI * 70 * (left / test.seconds)} style={{ transition: 'stroke-dashoffset .25s linear' }} />
                </svg>
                <div className="text-center"><p className="display num text-[44px] leading-none">{test.finishing ? '…' : left}</p><p className="mt-1 text-[12px] text-cream/70">{test.finishing ? 'averaging' : 'seconds'}</p></div>
              </div>
            ) : (
            <div className="relative mx-auto mt-8 grid h-40 w-40 place-items-center">
              <span className={`absolute inset-0 rounded-full border-2 border-cream/15 ${scanning ? 'animate-ping' : ''}`} />
              <span className={`absolute inset-3 rounded-full border-2 border-haldi/40 ${scanning ? 'animate-spin border-t-haldi' : ''}`} />
              <span className={`grid h-24 w-24 place-items-center rounded-full bg-cream/10 ${badReading && !scanning ? 'text-[#f3a08c]' : 'text-haldi'}`}><Icon name={reading && !scanning ? (badReading ? 'alert' : 'check') : 'chip'} size={40} /></span>
            </div>
            )}
            <p className="mt-6 text-center text-[14px] text-cream/80">{testing ? (test.finishing ? 'Averaging the readings…' : `Keep the probes in the milk · ${plural(test.samples.length, 'readings')} so far`) : scanning ? 'Reading the sample…' : reading ? `Tested on the device, ${new Date(reading.reading_at ?? Date.now()).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : 'Dip the probes in the sample, then take a reading.'}</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {device && (testing
                ? <button className="btn-on-dark" onClick={() => { cancelTest.current = true }} disabled={test.finishing}>Cancel test</button>
                : <button className="btn-haldi" onClick={scan} disabled={scanning || deviceOff}>{reading ? 'Test again' : 'Take reading'}</button>)}
            </div>
            {!device && !deviceOff && (
              <p className="mt-4 rounded-2xl bg-cream/10 px-4 py-3 text-center text-[13px] text-cream/80">No IoT device is linked to your center yet. ApnaDairy links it once its bill is paid, then milk can be tested here.</p>
            )}
            {deviceOff && (
              <p className="mt-4 rounded-2xl bg-cream/10 px-4 py-3 text-center text-[13px] text-cream/80">
                Your IoT device works once its bill is paid. <Link to="/manager/billing" className="font-semibold text-haldi underline">Go to billing</Link>
              </p>
            )}
          </section>

          <section className="panel p-5 sm:p-6">
            <h2 className="display text-[19px] text-forest-deep">Readings</h2>
            {!reading && !scanning && !testing && <p className="mt-3 text-muted">The values show here while the test runs.</p>}
            {testing && (
              <div className="mt-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-cream px-4 py-2.5 text-[13px]">
                  <span className="flex items-center gap-2 font-semibold"><span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-forest opacity-50" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-forest" /></span>Live from the device</span>
                  <span className="text-muted">{test.samples.length} readings</span>
                </div>
                <div className="mt-3 flex h-8 items-end gap-1" aria-hidden="true">
                  {Array.from({ length: Math.max(test.samples.length, Math.ceil(test.seconds / (test.every || 3))) }, (_, i) => {
                    const x = test.samples[i]
                    return <span key={i} className={`flex-1 rounded-sm transition-all ${!x ? 'h-2 bg-cream-2' : x.valid ? 'h-8 bg-forest-2' : 'h-8 bg-danger/70'}`} />
                  })}
                </div>
                {!live && <p className="mt-4 text-[13.5px] text-muted">Waiting for the first good reading…</p>}
                {live && <Values values={live} />}
              </div>
            )}
            {scanning && <div className="mt-4 grid gap-4">{PARAMS.map((p) => <div key={p.key} className="skeleton h-14" />)}</div>}
            {badReading && !scanning && (
              <p className="mt-4 flex items-start gap-2 rounded-2xl bg-[#f8e2dc] px-4 py-3 text-[14px] text-danger">
                <Icon name="alert" size={16} className="mt-0.5 shrink-0" /><span><b>Test failed.</b> {failReason(reading)}</span>
              </p>
            )}
            {reading && !scanning && !badReading && <Values values={reading} />}
            <div className="mt-6 flex justify-between gap-2">
              <button className="btn-ghost" onClick={() => setStep(0)} disabled={testing}>Back</button>
              <button className="btn-primary" disabled={!reading || scanning || testing || !ai || badReading} onClick={() => setStep(2)}>See AI result <Icon name="arrow" size={17} /></button>
            </div>
          </section>
        </div>
      )}

      {step === 2 && ai && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <section className="panel p-5 sm:p-6">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-muted"><Icon name="spark" size={16} />AI result</p>
            <div className="mt-3"><AiResult ai={ai} /></div>
          </section>

          <section className="panel flex flex-col p-5 sm:p-6">
            {ai.accept ? (
              <>
                <h2 className="display text-[19px] text-forest-deep">Offer to {farmer.full_name.split(' ')[0]}</h2>
                <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-cream px-4 py-3">
                  <div><p className="text-[12.5px] text-muted">Market rate</p><p className="display num text-[22px]">{rs(ai.market_price)}<span className="text-[13px] font-medium text-muted"> / L</span></p></div>
                  <span className="rounded-full bg-mint-soft px-3 py-1 text-[12.5px] font-semibold text-forest">{gradeLabel[ai.quality]}</span>
                </div>
                <label className="mt-5 block text-[13px] font-semibold" htmlFor="price">Price you pay per litre</label>
                <div className="mt-2 flex items-center gap-2">
                  <span className="text-[18px] font-semibold text-muted">Rs</span>
                  <input id="price" className={`input num h-14 w-full text-[26px] font-bold ${Number(price) < ai.min_price ? 'border-danger' : ''}`} type="number" inputMode="decimal" min={ai.min_price} value={price} onChange={(e) => setPrice(e.target.value)} />
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {[[Number(ai.farmer_min_pct), ai.min_price], [Number(ai.farmer_default_pct), ai.offer_price], [100, ai.market_price]].map(([pct, v]) => (
                    <button key={pct} type="button" onClick={() => setPrice(v)}
                      className={`rounded-full px-3 py-1 text-[12.5px] font-semibold transition-colors ${Number(price) === Number(v) ? 'bg-forest text-cream' : 'bg-cream-2 text-muted hover:text-ink'}`}>{pct}% · {rs(v)}</button>
                  ))}
                </div>
                {Number(price) < ai.min_price && <p className="mt-2 text-[12.5px] font-semibold text-danger">The lowest you can pay is {rs(ai.min_price)}.</p>}
                <div className="mt-4 rounded-2xl bg-cream px-4 py-3">
                  <p className="text-[14px] text-muted">{litres(qty)} × {rs(price || 0)}</p>
                  <p className="display num mt-1 text-[30px]">{rs(Math.round(qty * (Number(price) || 0)))}</p>
                </div>
                <div className="mt-auto flex justify-between gap-2 pt-6">
                  <button className="btn-ghost" onClick={() => setStep(1)}>Back</button>
                  <button className="btn-primary" disabled={saving || !(Number(price) >= ai.min_price) || overdue} onClick={save}>{saving ? 'Sending…' : 'Send offer'}</button>
                </div>
              </>
            ) : ai.final_decision === 'RETEST' ? (
              <>
                <h2 className="display text-[19px] text-forest-deep">Take a new reading</h2>
                <p className="mt-2 text-muted">Rinse the probes, put them fully in the milk and test again.</p>
                <div className="mt-auto flex justify-between gap-2 pt-6">
                  <button className="btn-ghost" onClick={() => setStep(1)}>Back</button>
                  <button className="btn-primary" onClick={testAgain} disabled={deviceOff}>Test again</button>
                </div>
              </>
            ) : (
              <>
                <h2 className="display text-[19px] text-forest-deep">{ai.final_decision === 'HOLD' ? 'Test again or return the milk' : 'Return the milk'}</h2>
                <p className="mt-2 text-muted">{ai.final_decision === 'HOLD' ? 'The AI is not sure about this milk yet.' : 'The milk failed the AI test.'}</p>
                <div className="mt-auto flex flex-wrap justify-between gap-2 pt-6">
                  <button className={ai.final_decision === 'HOLD' ? 'btn-primary' : 'btn-ghost'} onClick={ai.final_decision === 'HOLD' ? testAgain : () => setStep(1)} disabled={deviceOff}>Test again</button>
                  <button className="btn-danger" disabled={saving || overdue} onClick={save}>{saving ? 'Saving…' : 'Return, not bought'}</button>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </>
  )
}
