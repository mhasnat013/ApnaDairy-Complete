import Icon from './Icon'
import { DECISION, decisionTitle, waterLabel } from '../lib/center'

// the ai's answer, kept simple: the decision and its reason first, then what each model found.
// ai: the answer from assess_reading / ai_price (supabase/49_final_ai.sql)
const look = {
  green: 'border-mint bg-mint-soft text-forest',
  blue: 'border-[#cadde2] bg-[#e3edf0] text-[#2b5866]',
  amber: 'border-[#efd59a] bg-haldi-soft text-amber',
  red: 'border-[#efc6bb] bg-[#f8e2dc] text-danger',
  grey: 'border-line bg-cream-2 text-ink',
}
const n0 = (v) => Math.round(Number(v))

export function DecisionBanner({ ai, compact = false }) {
  const d = DECISION[ai?.final_decision]
  if (!d) return null
  return (
    <div className={`rounded-2xl border px-4 py-3.5 ${look[d.tone]}`}>
      <p className={`flex items-center gap-2 font-semibold ${compact ? 'text-[15px]' : 'display text-[22px] leading-tight'}`}>
        <Icon name={d.icon} size={compact ? 16 : 20} className="shrink-0" />{decisionTitle(ai)}
      </p>
      {ai.final_reason && <p className="mt-1.5 text-[13.5px] leading-snug text-ink/80">{ai.final_reason}</p>}
    </div>
  )
}

function Fact({ label, value, sub, bad }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="text-right">
        <span className={`num text-[16px] font-bold ${bad ? 'text-danger' : 'text-ink'}`}>{value}</span>
        {sub && <span className="block text-[11.5px] text-muted">{sub}</span>}
      </dd>
    </div>
  )
}

export function ModelFacts({ ai, wide = false }) {
  // a reading the ai asks to take again says nothing reliable about the milk
  if (ai?.score == null || ai.final_decision === 'RETEST') return null
  const water = Number(ai.water_chance)
  return (
    <div className={`grid gap-3 ${wide ? 'md:grid-cols-2' : ''}`}>
      <div className="rounded-2xl border border-line bg-cream px-4 pt-3 pb-1">
        <p className="text-[13px] font-semibold text-forest-deep">Model 1 · Freshness and shelf life</p>
        <dl className="divide-y divide-line">
          <Fact label="Freshness score" value={`${ai.score}/100`} sub={ai.model_quality} bad={ai.model_quality === 'Poor'} />
          <Fact label="Shelf life" value={`${n0(ai.shelf_life_h)} h at ${n0(ai.storage_temp_c ?? 4)} °C`}
            sub={ai.shelf_life_low != null && Number(ai.shelf_life_high) > 0 ? `range ${n0(ai.shelf_life_low)} to ${n0(ai.shelf_life_high)} h` : null} />
          <Fact label="Chance of spoiling in 12 h" value={`${n0(ai.spoilage_pct)}%`} bad={Number(ai.spoilage_pct) >= 50} />
        </dl>
      </div>
      <div className="rounded-2xl border border-line bg-cream px-4 pt-3 pb-1">
        <p className="text-[13px] font-semibold text-forest-deep">Model 2 · Added water</p>
        <dl className="divide-y divide-line">
          <Fact label="Chance of 10%+ water" value={`${n0(water)}%`} sub={waterLabel(water)} bad={water >= 50} />
          <Fact label="Estimated water" value={`${n0(ai.estimated_water_pct)}%`}
            sub={ai.water_pct_low != null ? `range ${n0(ai.water_pct_low)} to ${n0(ai.water_pct_high)}%` : null} />
        </dl>
      </div>
    </div>
  )
}

export default function AiResult({ ai }) {
  return (
    <div className="grid gap-3">
      <DecisionBanner ai={ai} />
      <ModelFacts ai={ai} />
    </div>
  )
}
