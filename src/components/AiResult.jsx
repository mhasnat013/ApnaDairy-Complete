import Icon from './Icon'
import { DECISION, decisionTitle } from '../lib/center'

// the ai's answer, kept short: the decision with one line of reason, then the few numbers a milk center
// cares about (water, shelf life, freshness). which model found what stays behind the scenes.
// ai: the answer from assess_reading / ai_price (supabase/49_final_ai.sql)
const look = {
  green: 'border-mint bg-mint-soft text-forest',
  blue: 'border-[#cadde2] bg-[#e3edf0] text-[#2b5866]',
  amber: 'border-[#efd59a] bg-haldi-soft text-amber',
  red: 'border-[#efc6bb] bg-[#f8e2dc] text-danger',
  grey: 'border-line bg-cream-2 text-ink',
}
const n0 = (v) => Math.round(Number(v))
// the first sentence is enough; the rest is detail
export const firstSentence = (s) => (s ? String(s).split(/(?<=\.)\s+/)[0].replace(/\s*\(.*\)\s*$/, '') : '')

export function DecisionBanner({ ai, compact = false }) {
  const d = DECISION[ai?.final_decision]
  if (!d) return null
  return (
    <div className={`rounded-2xl border px-4 py-3.5 ${look[d.tone]}`}>
      <p className={`flex items-center gap-2 font-semibold ${compact ? 'text-[15px]' : 'display text-[22px] leading-tight'}`}>
        <Icon name={d.icon} size={compact ? 16 : 20} className="shrink-0" />{decisionTitle(ai)}
      </p>
      {ai.final_reason && <p className="mt-1 text-[13.5px] leading-snug text-ink/80">{firstSentence(ai.final_reason)}</p>}
    </div>
  )
}

function Tile({ label, value, bad }) {
  return (
    <div className="rounded-2xl bg-cream px-3 py-3 text-center">
      <p className={`display num text-[24px] leading-none ${bad ? 'text-danger' : 'text-forest-deep'}`}>{value}</p>
      <p className="mt-1.5 text-[12.5px] text-muted">{label}</p>
    </div>
  )
}

// water added, shelf life and freshness (no numbers for a reading the ai asks to take again)
export function ModelFacts({ ai }) {
  if (ai?.score == null || ai.final_decision === 'RETEST') return null
  const water = ai.estimated_water_pct != null ? n0(ai.estimated_water_pct) : null
  return (
    <div className="grid grid-cols-3 gap-2">
      <Tile label="Water added" value={water == null ? '—' : `${Math.max(0, water)}%`} bad={Number(ai.water_chance) >= 50} />
      <Tile label="Shelf life" value={ai.shelf_life_h == null ? '—' : `${n0(ai.shelf_life_h)} h`} bad={Number(ai.shelf_life_h) < 6} />
      <Tile label="Freshness" value={`${ai.score}/100`} bad={ai.model_quality === 'Poor'} />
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
